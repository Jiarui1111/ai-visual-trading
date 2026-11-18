import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {fundedFixture} from './fixtures/funded.ts';import {paperEntryFixture} from './fixtures/paper.ts';import {reviewNow} from './fixtures/ai.ts';
import {FundedTradingStore} from '../src/server/funded/tradingStore.ts';import {StrategyStore} from '../src/server/strategy/store.ts';import {FundingStore} from '../src/server/funding/store.ts';import {inspectFundedMigration} from '../src/server/funded/preflight.ts';

test('a preexisting user sell key cannot collide with the generated stop request',async()=>{
 const {funding,registry,input}=fundedFixture();try{const t=registry.start('owner',input,reviewNow).task,store=new FundedTradingStore(funding,registry,'owner',t.id),{run,quote}=await paperEntryFixture(),p=store.savePreview(run,quote,reviewNow);store.fill(p.id,reviewNow);
  // This is a valid row written by the previous API version.
  funding.db.prepare('INSERT INTO funded_controls VALUES(?,?,?,?,?)').run('owner','stop-'+t.id,t.id,'sell',JSON.stringify({positionId:store.snapshot().position!.id,createdAt:reviewNow}));
  assert.equal(registry.requestControl('owner',t.id,'stop','stop-'+t.id,reviewNow).control,'stop');
 }finally{funding.close();}
});
test('sell target mismatch and idempotency target changes cannot close a replacement position',async()=>{
 const {funding,registry,input}=fundedFixture();try{
  const t=registry.start('owner',input,reviewNow).task,store=new FundedTradingStore(funding,registry,'owner',t.id),{run,quote}=await paperEntryFixture(),p=store.savePreview(run,quote,reviewNow),a=store.fill(p.id,reviewNow);
  assert.throws(()=>registry.requestControl('owner',t.id,'sell','target-mismatch-0001',reviewNow,'paper-buy:old-position'));
  registry.requestControl('owner',t.id,'sell','target-replay-00001',reviewNow,a.id);store.exits.sell(a.id,quote,reviewNow);
  const bRun=structuredClone(run);bRun.id='replacement-run';if(bRun.decision.status!=='proposed')throw Error('fixture');bRun.decision.proposal.id='replacement-proposal';
  const bPlan=store.savePreview(bRun,quote,reviewNow),b=store.fill(bPlan.id,reviewNow);
  assert.throws(()=>registry.requestControl('owner',t.id,'sell','target-replay-00001',reviewNow,b.id));
  assert.throws(()=>registry.requestControl('owner',t.id,'sell','confirm-old-position',reviewNow,a.id));
  assert.equal(registry.get('owner',t.id).control,'run');assert.equal(store.snapshot().position?.id,b.id);
 }finally{funding.close();}
});
test('quantity inconsistent with immutable buy is blocked before valuation or sale',async()=>{
 const {funding,registry,input}=fundedFixture();try{const t=registry.start('owner',input,reviewNow).task,store=new FundedTradingStore(funding,registry,'owner',t.id),{run,quote}=await paperEntryFixture(),p=store.savePreview(run,quote,reviewNow),fill=store.fill(p.id,reviewNow),position=store.snapshot().position!;
  funding.db.prepare('UPDATE funded_positions SET payload=? WHERE task_id=? AND id=?').run(JSON.stringify({...position,quantityAtoms:(BigInt(position.quantityAtoms)*2n).toString()}),t.id,position.id);
  assert.throws(()=>store.exits.assess(quote,reviewNow));assert.throws(()=>store.exits.sell(fill.id,{...quote,pricePicoUsd:'3000000000000'},reviewNow));assert.equal(registry.ledger.balance(t.id).cash,970000000n);
 }finally{funding.close();}
});
test('settled metadata without a matching release event is not treated as settled funds',()=>{
 const {funding,registry,input}=fundedFixture();try{const t=registry.start('owner',input,reviewNow).task;funding.db.prepare('UPDATE funded_tasks SET state=?,payload=? WHERE id=?').run('stopped',JSON.stringify({...t,state:'stopped',control:'stop',settledAt:new Date(reviewNow).toISOString(),finishedAt:new Date(reviewNow).toISOString()}),t.id);assert.throws(()=>registry.settle('owner',t.id,reviewNow));}finally{funding.close();}
});
test('preflight checks journal-only wallet keys and rejects a missing materialized balance',()=>{
 const directory=mkdtempSync(join(tmpdir(),'funded-review-preflight-')),legacy=new StrategyStore(join(directory,'strategies.sqlite')),{funding}=fundedFixture(join(directory,'funding.sqlite'));
 try{funding.db.exec('DELETE FROM funding_cash');assert.throws(()=>inspectFundedMigration(join(directory,'strategies.sqlite'),join(directory,'funding.sqlite')),/ledger_inconsistent/);}finally{legacy.close();funding.close();rmSync(directory,{recursive:true,force:true});}
});
test('funding view validates each wallet only once regardless of historical strategy count',()=>{
 const {funding,registry,input}=fundedFixture();try{
  for(let i=0;i<25;i++){const now=reviewNow+i*3600001,t=registry.start('owner',{...input,idempotencyKey:'historical-'+String(i).padStart(5,'0')},now).task;registry.requestControl('owner',t.id,'stop','stop-'+t.id,now);registry.settle('owner',t.id,now);}
  let checks=0;const original=funding.ledger.balance.bind(funding.ledger);funding.ledger.balance=(...args)=>{checks++;return original(...args);};
  const view=funding.view('owner',['ethereum:USDC']);assert.equal(view.assets.find(a=>a.network==='ethereum'&&a.symbol==='USDC')!.availableUnits,'1000000000');assert.ok(checks<=4,`wallet replay count ${checks} grows with history`);
 }finally{funding.close();}
});
import {WithdrawalStore} from '../src/server/withdrawals/store.ts';
test('an actual pending withdrawal competes atomically with a funded allocation across connections',()=>{
 for(const first of ['allocation','withdrawal']){
  const dir=mkdtempSync(join(tmpdir(),'funded-withdraw-race-')),path=join(dir,'funding.sqlite'),{funding,registry,input}=fundedFixture(path),second=new FundingStore(path),w=new WithdrawalStore(second);
  try{const policy={network:'ethereum' as const,symbol:'USDC' as const,contract:'0x'+'2'.repeat(40),decimals:6 as const,feeUnits:'0',minUnits:'1',maxUnits:'2000000000',senders:['0x'+'4'.repeat(40)]},q=w.quote('owner',{network:'ethereum',symbol:'USDC',units:'1000000000',address:'0x'+'3'.repeat(40)},policy,reviewNow),challenge=w.challenge('owner',q.id,'withdrawal',reviewNow);w.activateChallenge(challenge.id);
   const withdraw=()=>w.create('owner',q.id,'competing-withdrawal',challenge.id,challenge.code,reviewNow);
   if(first==='allocation'){registry.start('owner',input,reviewNow);assert.throws(withdraw);assert.equal(w.list('owner').length,0);}else{withdraw();assert.throws(()=>registry.start('owner',input,reviewNow));assert.equal(registry.list('owner').length,0);}
   assert.equal(funding.balance('owner','ethereum','USDC'),'0');
  }finally{second.close();funding.close();rmSync(dir,{recursive:true,force:true});}
 }
});
import {StrategyService} from '../src/server/strategy/service.ts';
import type {ObservationSnapshot} from '../src/shared/observation.ts';
test('a persisted reconciliation failure marks the runtime blocked with a visible safe reason',async()=>{
 const {funding,registry,input}=fundedFixture();const service=new StrategyService(registry,task=>({start(){},requestStop(){},settled:()=>false,getRun:()=>null,close:async()=>{},snapshot:()=>({mode:'observation',chain:'solana',intervalSeconds:60,nextRunAt:null,running:false,judgeConfigured:false,latestRun:null,runs:[],paperAccount:new FundedTradingStore(funding,registry,'owner',task.id).snapshot()}) as ObservationSnapshot}));
 try{const task=service.start('owner',input.amount,input.idempotencyKey,input),store=new FundedTradingStore(funding,registry,'owner',task.id),{run,quote}=await paperEntryFixture(),plan=store.savePreview(run,quote,reviewNow);store.fill(plan.id,reviewNow);const p=store.snapshot().position!;funding.db.prepare('UPDATE funded_positions SET payload=? WHERE task_id=?').run(JSON.stringify({...p,quantityAtoms:'1'}),task.id);await service.tick();assert.equal(registry.get('owner',task.id).state,'blocked');assert.equal(registry.get('owner',task.id).error,'funded_ledger_inconsistent');}finally{await service.close();funding.close();}
});

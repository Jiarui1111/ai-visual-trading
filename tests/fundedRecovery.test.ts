import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {fundedFixture} from './fixtures/funded.ts';import {FundingStore} from '../src/server/funding/store.ts';import {FundedStrategyStore} from '../src/server/funded/strategyStore.ts';import {FundedTradingStore} from '../src/server/funded/tradingStore.ts';import {paperEntryFixture} from './fixtures/paper.ts';import {reviewNow} from './fixtures/ai.ts';import {PaperRiskMonitor} from '../src/server/trading/riskMonitor.ts';
import {transaction} from '../src/server/funded/schema.ts';
test('committed allocation, fill, sale and final release survive database reopening without duplicates',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'funded-recovery-')),path=join(dir,'funding.sqlite');let {funding,registry,input}=fundedFixture(path);
 try{
  const task=registry.start('owner',input,reviewNow).task;funding.close();funding=new FundingStore(path);registry=new FundedStrategyStore(funding);
  assert.equal(registry.start('owner',input,reviewNow).task.id,task.id);assert.equal(funding.balance('owner','ethereum','USDC'),'0');
  const {run,quote}=await paperEntryFixture();let trades=new FundedTradingStore(funding,registry,'owner',task.id);const plan=trades.savePreview(run,quote,reviewNow),fill=trades.fill(plan.id,reviewNow);
  funding.close();funding=new FundingStore(path);registry=new FundedStrategyStore(funding);trades=new FundedTradingStore(funding,registry,'owner',task.id);
  assert.equal(trades.fill(plan.id,reviewNow).id,fill.id);assert.equal(trades.snapshot().cashMicros,970000000);
  registry.requestControl('owner',task.id,'sell','recovery-sell-0001',reviewNow,fill.id);const sale=trades.exits.sell(fill.id,quote,reviewNow);assert.equal(registry.get('owner',task.id).control,'run');
  funding.close();funding=new FundingStore(path);registry=new FundedStrategyStore(funding);trades=new FundedTradingStore(funding,registry,'owner',task.id);
  assert.equal(trades.exits.sell(fill.id,quote,reviewNow).id,sale.id);assert.equal(registry.requestControl('owner',task.id,'sell','recovery-sell-0001',reviewNow,fill.id).control,'run');
  registry.requestControl('owner',task.id,'stop','recovery-stop-0001',reviewNow);registry.settle('owner',task.id,reviewNow);const balance=funding.balance('owner','ethereum','USDC');
  funding.close();funding=new FundingStore(path);registry=new FundedStrategyStore(funding);registry.settle('owner',task.id,reviewNow);assert.equal(funding.balance('owner','ethereum','USDC'),balance);assert.equal(balance,'999523816');
 }finally{funding.close();rmSync(dir,{recursive:true,force:true});}
});
test('failed buy transaction rolls back both position and cash; frozen funds cannot be reallocated',async()=>{
 const {funding,registry,input}=fundedFixture();try{
  const t=registry.start('owner',input,reviewNow).task,trades=new FundedTradingStore(funding,registry,'owner',t.id),{run,quote}=await paperEntryFixture(),p=trades.savePreview(run,quote,reviewNow);
  funding.db.exec("CREATE TEMP TRIGGER reject_buy BEFORE INSERT ON funded_events WHEN NEW.kind='buy' BEGIN SELECT RAISE(ABORT,'fault injection'); END;");
  assert.throws(()=>trades.fill(p.id,reviewNow));assert.equal(trades.snapshot().cashMicros,1000000000);assert.equal(trades.snapshot().position,null);
  funding.db.exec('DROP TRIGGER reject_buy');trades.fill(p.id,reviewNow);
  registry.requestControl('owner',t.id,'stop','rollback-stop-0001',reviewNow);trades.exits.sell(trades.snapshot().position!.id,quote,reviewNow);registry.settle('owner',t.id,reviewNow);
  const available=BigInt(funding.balance('owner','ethereum','USDC'));transaction(funding.db,()=>funding.ledger.move('withdrawal-freeze','owner','ethereum','USDC',-available,available,0n));
  assert.throws(()=>registry.start('owner',{...input,idempotencyKey:'reallocate-after-freeze'},reviewNow));
 }finally{funding.close();}
});
test('delayed quotes respect a persisted manual sell, and stop supersedes resume',async()=>{
 const {funding,registry,input}=fundedFixture();try{
  const task=registry.start('owner',input,reviewNow).task,trades=new FundedTradingStore(funding,registry,'owner',task.id),{run,quote}=await paperEntryFixture();const plan=trades.savePreview(run,quote,reviewNow);trades.fill(plan.id,reviewNow);
  let resolve!:(value:typeof quote)=>void;const monitor=new PaperRiskMonitor({store:trades,autoExecution:true,now:()=>reviewNow,quotes:{collect:()=>new Promise(r=>{resolve=r;})}});
  const pending=monitor.checkOnce();registry.requestControl('owner',task.id,'sell','delayed-sell-0001',reviewNow,trades.snapshot().position!.id);registry.requestControl('owner',task.id,'stop','delayed-stop-0001',reviewNow);resolve(quote);await pending;await monitor.stop();
  assert.equal(trades.snapshot().position,null);assert.equal(trades.snapshot().sales?.length,1);assert.equal(registry.get('owner',task.id).control,'stop');registry.settle('owner',task.id,reviewNow);assert.equal(registry.get('owner',task.id).state,'stopped');
 }finally{funding.close();}
});
test('18 decimal strategy allocation preserves dust and an independent connection cannot overspend',()=>{
 const dir=mkdtempSync(join(tmpdir(),'funded-native-')),path=join(dir,'funding.sqlite');const {funding,registry}=fundedFixture(path);const other=new FundingStore(path),second=new FundedStrategyStore(other);
 try{
  const receiver='0x'+'3'.repeat(40),contract='0x'+'4'.repeat(40);funding.asset('bsc',{symbol:'USDT',contract,decimals:18});funding.bind('native','bsc',receiver,100);funding.credit('native',{id:'native-deposit',network:'bsc',symbol:'USDT',contract,receiver,transactionHash:'0x'+'c'.repeat(64),units:'1000000000000000000001'});
  const task=registry.start('native',{amount:'1000',network:'bsc',symbol:'USDT',idempotencyKey:'native-allocate-001'},reviewNow).task;assert.equal(other.balance('native','bsc','USDT'),'1');
  assert.throws(()=>second.start('native',{amount:'1',network:'bsc',symbol:'USDT',idempotencyKey:'native-allocate-002'},reviewNow));
  assert.equal(other.balance('native','ethereum','USDC'),'0');registry.requestControl('native',task.id,'stop','native-stop-0001',reviewNow);registry.settle('native',task.id,reviewNow);assert.equal(other.balance('native','bsc','USDT'),'1000000000000000000001');
 }finally{other.close();funding.close();rmSync(dir,{recursive:true,force:true});}
});
test('a missing wallet allocation entry blocks further funded trading instead of accepting detached capital',()=>{
 const {funding,registry,input}=fundedFixture();try{const task=registry.start('owner',input,reviewNow).task;funding.db.prepare('DELETE FROM funding_entries WHERE id=?').run('strategy:allocate:'+task.id);assert.throws(()=>new FundedTradingStore(funding,registry,'owner',task.id).snapshot());}finally{funding.close();}
});
test('manual sell request spam is bounded while stop remains available',async()=>{
 const {funding,registry,input}=fundedFixture();try{const t=registry.start('owner',input,reviewNow).task,trades=new FundedTradingStore(funding,registry,'owner',t.id),{run,quote}=await paperEntryFixture(),p=trades.savePreview(run,quote,reviewNow);trades.fill(p.id,reviewNow);for(let i=0;i<30;i++)registry.requestControl('owner',t.id,'sell','bounded-sell-'+String(i).padStart(4,'0'),reviewNow,trades.snapshot().position!.id);assert.throws(()=>registry.requestControl('owner',t.id,'sell','bounded-sell-overflow',reviewNow,trades.snapshot().position!.id));assert.equal(registry.requestControl('owner',t.id,'stop','bounded-stop-remains',reviewNow).control,'stop');}finally{funding.close();}
});
import {WithdrawalStore} from '../src/server/withdrawals/store.ts';
test('settled internal profit is withdrawable through the existing frozen-cash ledger',async()=>{
 const {funding,registry,input}=fundedFixture();try{
  const task=registry.start('owner',input,reviewNow).task,trades=new FundedTradingStore(funding,registry,'owner',task.id),{run,quote}=await paperEntryFixture(),plan=trades.savePreview(run,quote,reviewNow),fill=trades.fill(plan.id,reviewNow);
  const w=new WithdrawalStore(funding),policy={network:'ethereum' as const,symbol:'USDC' as const,contract:'0x'+'2'.repeat(40),decimals:6 as const,feeUnits:'100000',minUnits:'1',maxUnits:'2000000000',senders:['0x'+'4'.repeat(40)]},request={network:'ethereum' as const,symbol:'USDC' as const,units:'1000000000',address:'0x'+'3'.repeat(40)};
  assert.throws(()=>w.quote('owner',request,policy,reviewNow));
  trades.exits.sell(fill.id,{...quote,pricePicoUsd:'3000000000000'},reviewNow);registry.requestControl('owner',task.id,'stop','withdraw-stop-0001',reviewNow);registry.settle('owner',task.id,reviewNow);
  const q=w.quote('owner',request,policy,reviewNow),c=w.challenge('owner',q.id,'withdrawal',reviewNow);w.activateChallenge(c.id);const row=w.create('owner',q.id,'funded-withdrawal-0001',c.id,c.code,reviewNow);
  assert.equal(w.cash('owner','ethereum','USDC').availableUnits,'14185724');assert.equal(w.cash('owner','ethereum','USDC').frozenUnits,'1000100000');
  w.review('admin',row.id,true,'verified',reviewNow);w.claim('admin',row.id,100,reviewNow);w.register('admin',row.id,'0x'+'d'.repeat(64),0,reviewNow);w.complete(row.id,'verified-payout-event',reviewNow);w.complete(row.id,'verified-payout-event',reviewNow+1);
  assert.equal(w.cash('owner','ethereum','USDC').frozenUnits,'0');assert.equal(w.cash('owner','ethereum','USDC').spentUnits,'1000100000');registry.ledger.reconcile(task.id);
 }finally{funding.close();}
});

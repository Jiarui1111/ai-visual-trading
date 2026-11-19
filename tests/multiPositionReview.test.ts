import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {fundedFixture} from './fixtures/funded.ts';import {orderFor} from './fixtures/multi.ts';import {reviewNow} from './fixtures/ai.ts';import {FundedTradingStore} from '../src/server/funded/tradingStore.ts';import {isObservationRun} from '../src/shared/observationValidation.ts';import {buildBuyPlan} from '../src/server/trading/amounts.ts';import {ObservationStore} from '../src/server/storage/observationStore.ts';import {PaperRiskMonitor} from '../src/server/trading/riskMonitor.ts';import {openPositions} from '../src/shared/tradingAccount.ts';import type {ObservationRun} from '../src/shared/observation.ts';
function batch(orders:Awaited<ReturnType<typeof orderFor>>[]):ObservationRun{return {...orders[0].run,candidates:orders.map(o=>o.run.candidates[0]),decision:{status:'batch',reason:'逐币审查'},candidateResults:orders.map(o=>({tokenId:o.quote.tokenId,status:'proposed',reason:'通过',decision:o.run.decision as import('../src/shared/aiDecision.ts').ObservationDecision}))};}
test('sale delta tampering cannot add even one micro unit to withdrawable funds',async()=>{
 const f=fundedFixture();try{const task=f.registry.start('owner',f.input,reviewNow).task,s=new FundedTradingStore(f.funding,f.registry,'owner',task.id),o=await orderFor('AAA');const fill=s.fill(s.savePreview(o.run,o.quote,reviewNow).id,reviewNow,o.run);s.exits.sell(fill.id,o.quote,reviewNow,true);
 f.funding.db.prepare("UPDATE funded_events SET cash_delta=CAST(CAST(cash_delta AS INTEGER)+1 AS TEXT),pnl_delta=CAST(CAST(pnl_delta AS INTEGER)+1 AS TEXT) WHERE task_id=? AND kind='sell'").run(task.id);
 assert.throws(()=>f.registry.ledger.reconcile(task.id),/funded_ledger_inconsistent/);
 }finally{f.funding.close();}
});
test('rejected skipped and failed results cannot reuse a stale proposed decision as order authority',async()=>{
 const o=await orderFor('AAA');for(const status of ['rejected','skipped','failed'] as const){const run=batch([o]);run.candidateResults![0].status=status;assert.equal(isObservationRun(run),false);assert.throws(()=>buildBuyPlan(run,o.quote,{mode:'paper',policyVersion:'paper-entry-v1',initialCashMicros:1000000000,cashMicros:1000000000,version:0,position:null,fills:[],autoExecution:false,executionBlockedReason:'auto_execution_disabled'},reviewNow),/paper_no_proposal|paper_invalid_proposal/);}
});
test('restart reconciles a committed funded fill into batch history and interrupts the remaining intent',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'batch-crash-')),f=fundedFixture();let office:ObservationStore|undefined;
 try{const task=f.registry.start('owner',f.input,reviewNow).task,s=new FundedTradingStore(f.funding,f.registry,'owner',task.id);const orders=await Promise.all(['AAA','BBB'].map(orderFor));const run=batch(orders);office=new ObservationStore(join(dir,'office.sqlite'),undefined,s);office.save(run);
 const plan=s.savePreview(run,orders[0].quote,reviewNow);run.candidateResults![0].entry={status:'preview',reason:'等待成交',plan};office.save(run);s.fill(plan.id,reviewNow,run);office.close();office=new ObservationStore(join(dir,'office.sqlite'),undefined,s);
 const restored=office.latest()!;assert.equal(restored.candidateResults![0].status,'filled');assert.equal(restored.candidateResults![1].status,'failed');assert.equal(isObservationRun(restored),true);assert.equal(s.snapshot().cashMicros,970000000);assert.equal(openPositions(s.snapshot()).length,1);
 }finally{office?.close();f.funding.close();rmSync(dir,{recursive:true,force:true});}
});
test('one missing saved context does not prevent healthy holdings from exiting',async()=>{
 const f=fundedFixture();let risk:PaperRiskMonitor|undefined;try{const task=f.registry.start('owner',f.input,reviewNow).task,s=new FundedTradingStore(f.funding,f.registry,'owner',task.id);const a=await orderFor('AAA'),b=await orderFor('BBB');const pa=s.savePreview(a.run,a.quote,reviewNow);s.fill(pa.id,reviewNow,a.run);s.fill(s.savePreview(b.run,b.quote,reviewNow).id,reviewNow,b.run);f.funding.db.prepare('DELETE FROM funded_plans WHERE task_id=? AND id=?').run(task.id,pa.id);
 risk=new PaperRiskMonitor({store:s,autoExecution:true,now:()=>reviewNow,logger:{log:()=>{}},quotes:{collect:async token=>({...b.quote,tokenId:token.id,pricePicoUsd:'3000000000000'})}});await risk.checkOnce();assert.deepEqual(openPositions(s.snapshot()).map(p=>p.tokenId),['solana:AAA']);
 }finally{await risk?.stop();f.funding.close();}
});

test('legacy sell migration retains its recorded target instead of selling a replacement',async()=>{
 const {migrateMultiPosition}=await import('../src/server/funded/multiPositionMigration.ts');const f=fundedFixture();try{const task=f.registry.start('owner',f.input,reviewNow).task,s=new FundedTradingStore(f.funding,f.registry,'owner',task.id),a=await orderFor('AAA'),b=await orderFor('BBB');
 const old=s.fill(s.savePreview(a.run,a.quote,reviewNow).id,reviewNow,a.run);s.exits.sell(old.id,a.quote,reviewNow,true);const replacement=s.fill(s.savePreview(b.run,b.quote,reviewNow).id,reviewNow,b.run);
 const legacy=f.registry.get('owner',task.id);legacy.control='sell';f.funding.db.prepare('UPDATE funded_tasks SET payload=? WHERE id=?').run(JSON.stringify(legacy),task.id);
 f.funding.db.prepare('INSERT INTO funded_controls VALUES(?,?,?,?,?)').run('owner','legacy-sell-0001',task.id,'sell',JSON.stringify({positionId:old.id,createdAt:reviewNow}));f.funding.db.exec('DELETE FROM funded_schema_versions');migrateMultiPosition(f.funding.db);
 assert.deepEqual(f.registry.pendingSells('owner',task.id),[]);assert.equal(openPositions(s.snapshot())[0].id,replacement.id);
 }finally{f.funding.close();}
});
test('legacy migration replays wallet entries instead of trusting only its final materialized balance',()=>{
 const {funding,registry,input}=fundedFixture();try{registry.start('owner',input,reviewNow);funding.db.exec('DELETE FROM funded_schema_versions');funding.db.prepare("UPDATE funding_entries SET available_after='2' WHERE id='deposit:initial'").run();
 // The allocation/release links and cached wallet remain unchanged; intermediate history still must verify.
 assert.throws(()=>new (registry.constructor as typeof import('../src/server/funded/strategyStore.ts').FundedStrategyStore)(funding),/funding_ledger_inconsistent/);
 }finally{funding.close();}
});

test('status updates hold the write lock and preserve stop and settlement from a second connection',async()=>{
 const {FundingStore}=await import('../src/server/funding/store.ts');const {FundedStrategyStore}=await import('../src/server/funded/strategyStore.ts');const dir=mkdtempSync(join(tmpdir(),'multi-stop-race-'));const f=fundedFixture(join(dir,'funding.sqlite'));let other:InstanceType<typeof FundingStore>|undefined;
 try{const task=f.registry.start('owner',f.input,reviewNow).task;other=new FundingStore(join(dir,'funding.sqlite'));other.db.exec('PRAGMA busy_timeout=1');const second=new FundedStrategyStore(other);
 const original=f.registry.get.bind(f.registry);let checked=false;
 f.registry.get=(owner,id)=>{const current=original(owner,id);if(!checked){checked=true;assert.throws(()=>second.requestControl('owner',task.id,'stop','concurrent-stop-01',reviewNow),/locked/);}return current;};
 f.registry.update(task,'running',reviewNow);assert.equal(checked,true);second.requestControl('owner',task.id,'stop','concurrent-stop-01',reviewNow);
 f.registry.update(task,'running',reviewNow);assert.equal(original('owner',task.id).control,'stop');second.settle('owner',task.id,reviewNow);f.registry.update(task,'running',reviewNow);assert.equal(original('owner',task.id).state,'stopped');
 }finally{other?.close();f.funding.close();rmSync(dir,{recursive:true,force:true});}
});

test('virtual migration rejects a materialized cash mismatch before touching the old index',async()=>{
 const {DatabaseSync}=await import('node:sqlite');const {PaperAccountStore}=await import('../src/server/storage/paperAccountStore.ts');const {migratePaperMultiPosition}=await import('../src/server/funded/multiPositionMigration.ts');const db=new DatabaseSync(':memory:');
 try{new PaperAccountStore(db);db.exec("DELETE FROM paper_schema_versions;DROP INDEX paper_open_contract;CREATE UNIQUE INDEX paper_one_open_position ON paper_positions((1)) WHERE state='open';UPDATE paper_accounts SET cash_micros=cash_micros+1;");
 assert.throws(()=>migratePaperMultiPosition(db),/paper_ledger_inconsistent/);assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE name='paper_one_open_position'").get());
 }finally{db.close();}
});

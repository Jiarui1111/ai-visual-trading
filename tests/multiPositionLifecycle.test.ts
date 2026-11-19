import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync,mkdirSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {DatabaseSync} from 'node:sqlite';
import {fundedFixture} from './fixtures/funded.ts';import {orderFor} from './fixtures/multi.ts';import {reviewNow} from './fixtures/ai.ts';import {FundedTradingStore} from '../src/server/funded/tradingStore.ts';import {migrateMultiPosition} from '../src/server/funded/multiPositionMigration.ts';import {openPositions} from '../src/shared/tradingAccount.ts';import {isPaperAccount} from '../src/shared/paperTradingValidation.ts';
test('multi-position snapshots reject duplicate contracts and cross-position quote substitution',async()=>{
 const f=fundedFixture();try{const task=f.registry.start('owner',f.input,reviewNow).task;const s=new FundedTradingStore(f.funding,f.registry,'owner',task.id);
 for(const address of ['AAA','BBB']){const o=await orderFor(address);const fill=s.fill(s.savePreview(o.run,o.quote,reviewNow).id,reviewNow,o.run);s.exits.assess(o.quote,reviewNow,false,fill.id);}
 const snapshot=JSON.parse(JSON.stringify(s.snapshot()));assert.equal(isPaperAccount(snapshot),true);
 const dup=structuredClone(snapshot);dup.positions[1].tokenId=dup.positions[0].tokenId;assert.equal(isPaperAccount(dup),false);
 const cross=structuredClone(snapshot);const [a,b]=cross.positions;cross.positionRisks[a.id]=structuredClone(cross.positionRisks[b.id]);cross.positionRisks[a.id].assessment.positionId=a.id;assert.equal(isPaperAccount(cross),false);
 const dual=structuredClone(snapshot);dual.position=null;assert.equal(isPaperAccount(dual),false);
 }finally{f.funding.close();}
});
test('migration refuses a live office lock and leaves single-position indexes intact',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'multi-active-'));const f=fundedFixture(join(dir,'funding.sqlite'));try{
 const task=f.registry.start('owner',f.input,reviewNow).task;
 f.funding.db.exec("DROP INDEX funded_open_contract;CREATE UNIQUE INDEX funded_one_position ON funded_positions(task_id) WHERE state='open';DELETE FROM funded_schema_versions;");
 const officeDir=join(dir,'strategies',task.id);mkdirSync(officeDir,{recursive:true});const office=new DatabaseSync(join(officeDir,'office.sqlite'));office.exec('CREATE TABLE runtime_lock(id INTEGER PRIMARY KEY,pid INTEGER,owner TEXT)');office.prepare('INSERT INTO runtime_lock VALUES(1,?,?)').run(process.pid,'running');office.close();
 assert.throws(()=>migrateMultiPosition(f.funding.db),/database_in_use/);
 assert.ok(f.funding.db.prepare("SELECT name FROM sqlite_master WHERE name='funded_one_position'").get());
 }finally{f.funding.close();rmSync(dir,{recursive:true,force:true});}
});
test('a corrupted legacy ledger prevents migration before replacing its index',()=>{
 const f=fundedFixture();try{const task=f.registry.start('owner',f.input,reviewNow).task;
 f.funding.db.exec("DROP INDEX funded_open_contract;CREATE UNIQUE INDEX funded_one_position ON funded_positions(task_id) WHERE state='open';DELETE FROM funded_schema_versions;");
 f.funding.db.prepare("UPDATE funded_events SET cash_delta='1' WHERE task_id=? AND kind='allocate'").run(task.id);
 assert.throws(()=>migrateMultiPosition(f.funding.db),/funded_ledger_inconsistent/);assert.ok(f.funding.db.prepare("SELECT name FROM sqlite_master WHERE name='funded_one_position'").get());
 }finally{f.funding.close();}
});

test('stop during the next quote preserves the first fill and prevents any later cash debit',async()=>{
 const {PaperEntryWorkflow}=await import('../src/server/trading/entryWorkflow.ts');const {BatchEntryWorkflow}=await import('../src/server/trading/batchEntryWorkflow.ts');const {PaperRiskMonitor}=await import('../src/server/trading/riskMonitor.ts');
 const f=fundedFixture();let monitor:InstanceType<typeof PaperRiskMonitor>|undefined;
 try{const task=f.registry.start('owner',f.input,reviewNow).task,s=new FundedTradingStore(f.funding,f.registry,'owner',task.id);const a=await orderFor('AAA'),b=await orderFor('BBB');
 const run:import('../src/shared/observation.ts').ObservationRun={...a.run,candidates:[a.run.candidates[0],b.run.candidates[0]],decision:{status:'batch',reason:'逐币审查完成'},candidateResults:[a,b].map(o=>({tokenId:o.quote.tokenId,status:'proposed',reason:'通过',decision:o.run.decision as import('../src/shared/aiDecision.ts').ObservationDecision}))};
 const quotes={collect:async(token:import('../src/shared/observation.ts').ObservedToken)=>{if(token.id===b.quote.tokenId)f.registry.requestControl('owner',task.id,'stop','stop-during-price',reviewNow);return {...a.quote,tokenId:token.id};}};
 monitor=new PaperRiskMonitor({store:s,quotes,autoExecution:true,now:()=>reviewNow,logger:{log:()=>{}}});monitor.start();
 let saveFailure=false;const workflow=new BatchEntryWorkflow(s,new PaperEntryWorkflow(s,quotes,()=>reviewNow),monitor,r=>{if(r.candidateResults![0].status==='filled'&&!saveFailure){saveFailure=true;throw Error('temporary_result_write_failure');}});
 await workflow.execute(run,new AbortController().signal,()=>{});
 assert.equal(run.candidateResults![0].status,'filled');assert.equal(run.candidateResults![1].status,'failed');assert.equal(s.snapshot().cashMicros,970000000);assert.equal(openPositions(s.snapshot()).length,1);assert.equal(f.funding.balance('owner','ethereum','USDC'),'0');
 assert.throws(()=>f.registry.settle('owner',task.id,reviewNow),/funded_settlement_blocked/);
 await monitor.checkOnce();assert.equal(openPositions(s.snapshot()).length,0);const cash=s.snapshot().cashMicros;f.registry.settle('owner',task.id,reviewNow);assert.equal(f.funding.balance('owner','ethereum','USDC'),String(cash));
 }finally{await monitor?.stop();f.funding.close();}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ObservationStore} from '../src/server/storage/observationStore.ts';
import {paperEntryFixture} from './fixtures/paper.ts';
import {reviewNow} from './fixtures/ai.ts';
import {isPaperAccount} from '../src/shared/paperTradingValidation.ts';

test('paper sale closes position once, reconciles net profit and allows a second entry',async()=>{
 const store=new ObservationStore(':memory:');
 try{
  const {run,quote}=await paperEntryFixture();const plan=store.paper.savePreview(run,quote,reviewNow),fill=store.paper.fill(plan.id,reviewNow);
  const sale=store.paper.exits.sell(fill.id,{...quote,pricePicoUsd:'3000000000000'},reviewNow);
  assert.equal(sale.reason,'take_profit');assert.equal(store.paper.snapshot().position,null);
  const account=store.paper.snapshot();assert.ok(account.cashMicros>1000000000);assert.equal(account.cashMicros,1000000000+sale.pnlMicros);
  assert.equal(account.realizedPnlMicros,sale.pnlMicros);assert.equal(isPaperAccount(account),true);
  assert.deepEqual(store.paper.exits.sell(fill.id,quote,reviewNow+86400000),sale);
  const next=structuredClone(run);next.id='other-run';next.decision.proposal.id='other-proposal';
  const nextPlan=store.paper.savePreview(next,quote,reviewNow);store.paper.fill(nextPlan.id,reviewNow);
  assert.equal(isPaperAccount(store.paper.snapshot()),true);
  assert.deepEqual(store.paper.exits.sell(fill.id,quote,reviewNow),sale);
  assert.equal(store.paper.snapshot().position?.id,'paper-buy:other-proposal');
 }finally{store.close();}
});
test('sell rollback and file restart preserve every financial record and duplicate identity',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'paper-exit-')),path=join(dir,'office.sqlite');
 try{
  let store=new ObservationStore(path);const {run,quote}=await paperEntryFixture();
  const plan=store.paper.savePreview(run,quote,reviewNow),fill=store.paper.fill(plan.id,reviewNow);
  const db=new DatabaseSync(path);db.exec("CREATE TRIGGER abort_sell BEFORE INSERT ON paper_ledger WHEN NEW.kind='sell' BEGIN SELECT RAISE(ABORT,'late_sale_failure'); END;");
  const before=store.paper.snapshot();
  assert.throws(()=>store.paper.exits.sell(fill.id,{...quote,pricePicoUsd:'1000000000000'},reviewNow),/late_sale_failure/);
  assert.deepEqual(store.paper.snapshot(),before);
  db.exec('DROP TRIGGER abort_sell');db.close();
  const sale=store.paper.exits.sell(fill.id,{...quote,pricePicoUsd:'1000000000000'},reviewNow);store.close();
  store=new ObservationStore(path);try{
   assert.deepEqual(store.paper.exits.sell(fill.id,quote,reviewNow+999999999),sale);
   assert.equal(store.paper.snapshot().sales?.length,1);assert.equal(store.paper.snapshot().position,null);
   assert.equal(isPaperAccount(store.paper.snapshot()),true);
  }finally{store.close();}
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('hold checks persist real valuation, reject stale quotes and never sell without an exit',async()=>{
 const store=new ObservationStore(':memory:');try{
  const {run,quote}=await paperEntryFixture();const plan=store.paper.savePreview(run,quote,reviewNow),fill=store.paper.fill(plan.id,reviewNow);
  const a=store.paper.exits.assess(quote,reviewNow);assert.equal(a.reason,'hold');
  assert.equal(store.paper.snapshot().risk?.status,'holding');
  assert.throws(()=>store.paper.exits.sell(fill.id,quote,reviewNow),/paper_exit_not_triggered/);
  assert.throws(()=>store.paper.exits.assess(quote,reviewNow+60001),/paper_quote_stale/);
  store.paper.exits.fail('timeout',reviewNow+60001);
  assert.equal(store.paper.snapshot().risk?.status,'error');assert.equal(store.paper.snapshot().cashMicros,970000000);
  assert.deepEqual(store.paper.snapshot().risk?.assessment,a);
 }finally{store.close();}
});

test('migrating a legacy entry-only ledger preserves initial cash and permits sell cashflows',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'paper-migration-')),path=join(dir,'office.sqlite');
 try{
  const {run,quote}=await paperEntryFixture();let store=new ObservationStore(path);
  const fill=store.paper.fill(store.paper.savePreview(run,quote,reviewNow).id,reviewNow);
  const before=store.paper.snapshot();store.close();
  const db=new DatabaseSync(path);db.exec("ALTER TABLE paper_ledger RENAME TO paper_ledger_backup; CREATE TABLE paper_ledger(id TEXT PRIMARY KEY,kind TEXT NOT NULL CHECK(kind IN ('deposit','buy')),delta_micros INTEGER NOT NULL,fee_micros INTEGER NOT NULL,balance_after_micros INTEGER NOT NULL,order_id TEXT UNIQUE); INSERT INTO paper_ledger SELECT * FROM paper_ledger_backup; DROP TABLE paper_ledger_backup;");db.close();
  store=new ObservationStore(path);try{
   assert.deepEqual(store.paper.snapshot(),before);
   store.paper.exits.sell(fill.id,{...quote,pricePicoUsd:'3000000000000'},reviewNow);
   const check=new DatabaseSync(path,{readOnly:true});try{assert.equal(check.prepare("SELECT COUNT(*) AS n FROM paper_ledger WHERE kind='deposit'").get()!.n,1);assert.equal(check.prepare("SELECT COUNT(*) AS n FROM paper_ledger WHERE kind='sell'").get()!.n,1);}finally{check.close();}
  }finally{store.close();}
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('realized total includes older sales beyond the last twenty displayed records',async()=>{
 const store=new ObservationStore(':memory:');try{
  const {run,quote}=await paperEntryFixture();
  for(let i=0;i<22;i++){
   const next=structuredClone(run);next.id=`run-${i}`;next.decision.proposal.id=`proposal-${i}`;
   const fill=store.paper.fill(store.paper.savePreview(next,quote,reviewNow).id,reviewNow);
   store.paper.exits.sell(fill.id,{...quote,pricePicoUsd:'3000000000000'},reviewNow);
  }
  const s=store.paper.snapshot();assert.equal(s.sales!.length,20);assert.ok(s.realizedPnlMicros!>s.sales!.reduce((a,b)=>a+b.pnlMicros,0));
  assert.equal(s.cashMicros,1000000000+s.realizedPnlMicros!);assert.equal(isPaperAccount(s),true);
 }finally{store.close();}
});
test('source scan fill status and money roll back together when its update fails',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'paper-source-atomic-')),path=join(dir,'office.sqlite');
 try{
  const store=new ObservationStore(path);try{
   const {run,quote}=await paperEntryFixture();const plan=store.paper.savePreview(run,quote,reviewNow);store.save({...run,paperEntry:{status:'preview',reason:'calculated',plan}});
   const db=new DatabaseSync(path);db.exec("CREATE TRIGGER reject_fill_state BEFORE UPDATE ON observation_runs WHEN json_extract(NEW.payload,'$.paperEntry.status')='filled' BEGIN SELECT RAISE(ABORT,'scan_state_failed'); END;");
   assert.throws(()=>store.paper.fill(plan.id,reviewNow),/scan_state_failed/);
   assert.equal(store.paper.snapshot().cashMicros,1000000000);assert.equal(store.paper.snapshot().position,null);assert.equal(store.get(run.id)?.paperEntry?.status,'preview');
   db.exec('DROP TRIGGER reject_fill_state');db.close();store.paper.fill(plan.id,reviewNow);assert.equal(store.get(run.id)?.paperEntry?.status,'filled');
  }finally{store.close();}
 }finally{await rm(dir,{recursive:true,force:true});}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp,rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PaperAccountStore } from '../src/server/storage/paperAccountStore.ts';
import { ObservationStore } from '../src/server/storage/observationStore.ts';
import { paperEntryFixture } from './fixtures/paper.ts';
import { reviewNow } from './fixtures/ai.ts';

test('paper buy debits all-in cost once and returns original fill even after expiration',async()=>{
 const store=new ObservationStore(':memory:');
 try{
  assert.equal(store.paper.snapshot().cashMicros,1000000000);
  const {run,quote}=await paperEntryFixture();const plan=store.paper.savePreview(run,quote,reviewNow);
  plan.debitMicros=1; // A returned object cannot change the server's saved order amounts.
  const fill=store.paper.fill(plan.id,reviewNow+1000),s=store.paper.snapshot();
  assert.equal(fill.debitMicros,30000000);assert.equal(s.cashMicros,970000000);assert.equal(s.version,1);
  assert.equal(s.position?.quantityAtoms,fill.quantityAtoms);assert.equal(s.fills.length,1);
  assert.deepEqual(store.paper.fill(plan.id,reviewNow+86400000),fill);
  assert.equal(store.paper.snapshot().cashMicros,970000000);
 }finally{store.close();}
});

test('paper entry prevents competing plans, stale snapshots, stale quotes and mismatched saved amounts',async()=>{
 const db=new DatabaseSync(':memory:'),paper=new PaperAccountStore(db);
 try{
  const {run,quote}=await paperEntryFixture();const first=paper.savePreview(run,quote,reviewNow);
  const secondRun=structuredClone(run);secondRun.id='other-run';secondRun.decision.proposal.id='other-proposal';
  const second=paper.savePreview(secondRun,quote,reviewNow);
  paper.fill(first.id,reviewNow);
  assert.throws(()=>paper.fill(second.id,reviewNow),/paper_account_changed|paper_position_exists/);
  assert.equal(paper.snapshot().fills.length,1);
 }finally{db.close();}
 const other=new DatabaseSync(':memory:'),p=new PaperAccountStore(other);
 try{
  const {run,quote}=await paperEntryFixture();const plan=p.savePreview(run,quote,reviewNow);
  assert.throws(()=>p.fill(plan.id,reviewNow+60001),/paper_quote_stale/);
  other.prepare('UPDATE paper_accounts SET version=version+1 WHERE id=1').run();
  assert.throws(()=>p.fill(plan.id,reviewNow),/paper_account_changed/);
  other.prepare('UPDATE paper_accounts SET version=0 WHERE id=1').run();
  const row=other.prepare('SELECT payload FROM paper_plans WHERE id=?').get(plan.id)!;
  const saved=JSON.parse(String(row.payload));saved.plan.debitMicros=1;
  other.prepare('UPDATE paper_plans SET payload=? WHERE id=?').run(JSON.stringify(saved),plan.id);
  assert.throws(()=>p.fill(plan.id,reviewNow),/paper_plan_mismatch/);
  assert.equal(p.snapshot().cashMicros,1000000000);
 }finally{other.close();}
});

test('failed late ledger write rolls back cash, fill and position, then allows a clean retry',async()=>{
 const db=new DatabaseSync(':memory:'),paper=new PaperAccountStore(db);
 try{
  const {run,quote}=await paperEntryFixture();const plan=paper.savePreview(run,quote,reviewNow);
  db.exec("CREATE TRIGGER reject_buy BEFORE INSERT ON paper_ledger WHEN NEW.kind='buy' BEGIN SELECT RAISE(ABORT,'test_ledger_failure'); END;");
  assert.throws(()=>paper.fill(plan.id,reviewNow),/test_ledger_failure/);
  const s=paper.snapshot();assert.equal(s.cashMicros,1000000000);assert.equal(s.position,null);assert.equal(s.fills.length,0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM paper_ledger').get()!.n,1);
  db.exec('DROP TRIGGER reject_buy');paper.fill(plan.id,reviewNow);assert.equal(paper.snapshot().cashMicros,970000000);
 }finally{db.close();}
});

test('file restart preserves original deposit, balance, position and idempotent fill',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'paper-account-')),path=join(dir,'office.sqlite');
 try{
  let store=new ObservationStore(path);const {run,quote}=await paperEntryFixture();const plan=store.paper.savePreview(run,quote,reviewNow);
  const fill=store.paper.fill(plan.id,reviewNow);store.close();
  store=new ObservationStore(path);
  try{assert.equal(store.paper.snapshot().cashMicros,970000000);assert.deepEqual(store.paper.fill(plan.id,reviewNow+86400000),fill);assert.equal(store.paper.snapshot().fills.length,1);}finally{store.close();}
  const db=new DatabaseSync(path,{readOnly:true});try{assert.equal(db.prepare("SELECT COUNT(*) AS n FROM paper_ledger WHERE kind='deposit'").get()!.n,1);}finally{db.close();}
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('interrupted source scans cannot fill saved previews after restart',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'paper-interrupted-')),path=join(dir,'office.sqlite');
 try{
  let store=new ObservationStore(path);const fixture=await paperEntryFixture();const quote=fixture.quote;const run={...fixture.run,status:'running' as const,finishedAt:null};store.save(run);
  const plan=store.paper.savePreview(run,quote,reviewNow);store.save({...run,paperEntry:{status:'preview',reason:'calculated',plan}});store.close();
  store=new ObservationStore(path);try{
   assert.equal(store.get(run.id)?.paperEntry?.status,'blocked');
   assert.equal(store.get(run.id)?.status,'interrupted');
   assert.throws(()=>store.paper.fill(plan.id,reviewNow+1000),/paper_invalid_proposal/);
   assert.equal(store.paper.snapshot().cashMicros,1000000000);assert.equal(store.paper.snapshot().fills.length,0);
  }finally{store.close();}
 }finally{await rm(dir,{recursive:true,force:true});}
});

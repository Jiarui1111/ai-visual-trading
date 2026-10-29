import test from 'node:test';
import assert from 'node:assert/strict';
import { PaperEntryWorkflow } from '../src/server/trading/entryWorkflow.ts';
import { ObservationStore } from '../src/server/storage/observationStore.ts';
import { ObservationRunner } from '../src/server/observation/runner.ts';
import { UpstreamError } from '../src/server/sources/http.ts';
import { paperEntryFixture } from './fixtures/paper.ts';
import { reviewNow } from './fixtures/ai.ts';
import { readyBatch } from './fixtures/observation.ts';
import { isObservationRun,isObservationSnapshot } from '../src/shared/observationValidation.ts';
import { createLogger } from '../src/server/logging/logger.ts';
const silent=createLogger(()=>{});

test('proposed candidates produce fresh SIZE previews and runtime never debits cash or fills',async()=>{
 const {run,quote}=await paperEntryFixture(),store=new ObservationStore(':memory:');let calls=0;
 const entry=new PaperEntryWorkflow(store.paper,{collect:async()=>{calls++;return quote;}},()=>reviewNow);
 const c=run.candidates[0];
 const runner=new ObservationRunner({store,logger:silent,now:()=>reviewNow,source:{collect:async()=>readyBatch([c.token])},
  evidence:{collect:async()=>c.evidence!},judge:{configured:true,evaluate:async()=>c.judgment!},
  chainJudge:{configured:true,evaluate:async()=>c.chainJudgment!},picker:{configured:true,pick:async()=>run.decision.judgment},paperEntry:entry});
 try{
  await runner.runOnce();const s=runner.snapshot(),saved=s.latestRun!;
  assert.equal(calls,1);assert.equal(saved.paperEntry?.status,'preview');assert.doesNotMatch(saved.paperEntry!.reason,/退出监控完成前/);assert.equal(s.paperAccount?.cashMicros,1000000000);
  assert.equal(s.paperAccount?.fills.length,0);assert.equal(s.paperAccount?.position,null);
  assert.ok(saved.events.some(e=>e.role==='SIZE'&&e.status==='completed'));
  assert.ok(saved.events.some(e=>e.role==='FILLS'&&e.status==='blocked'));
  assert.equal(isObservationRun(saved),true);assert.equal(isObservationSnapshot(s),true);
 }finally{await runner.stop();store.close();}
});
test('non-proposals do not request quotes and quote failures retain the CHIEF decision',async()=>{
 const {run}=await paperEntryFixture(),store=new ObservationStore(':memory:');let calls=0;
 const entry=new PaperEntryWorkflow(store.paper,{collect:async()=>{calls++;throw new UpstreamError('timeout');}},()=>reviewNow);
 try{
  const none=await entry.prepare({...run,decision:{status:'no_trade',reason:'no edge'}},new AbortController().signal);
  assert.equal(none.status,'blocked');assert.equal(calls,0);
  const failed=await entry.prepare(run,new AbortController().signal);
  assert.equal(failed.status,'blocked');if(failed.status==='blocked')assert.equal(failed.code,'timeout');
  assert.equal(run.decision.status,'proposed');assert.equal(store.paper.snapshot().fills.length,0);
 }finally{store.close();}
});
test('cancellation after quote retrieval does not persist a preview or debit the account',async()=>{
 const {run,quote}=await paperEntryFixture(),store=new ObservationStore(':memory:'),controller=new AbortController();
 const entry=new PaperEntryWorkflow(store.paper,{collect:async()=>{controller.abort();return quote;}},()=>reviewNow);
 try{
  await assert.rejects(entry.prepare(run,controller.signal),/cancelled/);
  assert.equal(store.paper.getPreview('paper-plan:'+run.decision.proposal.id),null);
  assert.equal(store.paper.snapshot().cashMicros,1000000000);
 }finally{store.close();}
});

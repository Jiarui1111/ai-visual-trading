import test from 'node:test';
import assert from 'node:assert/strict';
import {PaperRiskMonitor} from '../src/server/trading/riskMonitor.ts';
import {ObservationStore} from '../src/server/storage/observationStore.ts';
import {paperEntryFixture} from './fixtures/paper.ts';
import {reviewNow} from './fixtures/ai.ts';
import {isObservationSnapshot,isObservationRun} from '../src/shared/observationValidation.ts';
import {ObservationRunner} from '../src/server/observation/runner.ts';
import {PaperEntryWorkflow} from '../src/server/trading/entryWorkflow.ts';
import {readyBatch} from './fixtures/observation.ts';
import {createLogger} from '../src/server/logging/logger.ts';
const logger=createLogger(()=>{});

test('enabled completed scan atomically buys, then independent monitor sells and keeps wire contracts valid',async()=>{
 const store=new ObservationStore(':memory:');const {run,quote}=await paperEntryFixture();let time=reviewNow;
 const monitor=new PaperRiskMonitor({store:store.paper,quotes:{collect:async()=>({...quote,fetchedAt:new Date(time).toISOString(),pricePicoUsd:'3000000000000'})},autoExecution:true,now:()=>time,logger});
 const c=run.candidates[0];const runner=new ObservationRunner({store,logger,now:()=>time,source:{collect:async()=>readyBatch([c.token])},evidence:{collect:async()=>c.evidence!},judge:{configured:true,evaluate:async()=>c.judgment!},chainJudge:{configured:true,evaluate:async()=>c.chainJudgment!},picker:{configured:true,pick:async()=>run.decision.judgment},paperEntry:new PaperEntryWorkflow(store.paper,{collect:async()=>quote},()=>time),riskMonitor:monitor});
 try{
  assert.equal(monitor.enter(run,new AbortController().signal),null);
  monitor.start();await monitor.checkOnce();await runner.runOnce();
  assert.equal(store.paper.snapshot().fills.length,1);assert.equal(store.latest()?.paperEntry?.status,'filled');
  assert.equal(isObservationRun(store.latest()),true);assert.equal(isObservationSnapshot(runner.snapshot()),true);
  time+=30000;await monitor.checkOnce();
  assert.equal(store.paper.snapshot().position,null);assert.equal(store.paper.snapshot().sales?.length,1);
  assert.equal(store.paper.snapshot().risk?.status,'sold');assert.ok(store.paper.snapshot().cashMicros>1000000000);
  assert.equal(isObservationSnapshot(runner.snapshot()),true);
 }finally{await runner.stop();await monitor.stop();store.close();}
});
test('disabled automation monitors signals without orders and shutdown cancels in-flight checks',async()=>{
 const store=new ObservationStore(':memory:');const {run,quote}=await paperEntryFixture();const plan=store.paper.savePreview(run,quote,reviewNow);store.paper.fill(plan.id,reviewNow);
 let release:()=>void=()=>{};let called:()=>void=()=>{};const entered=new Promise<void>(r=>{called=r;});
 const monitor=new PaperRiskMonitor({store:store.paper,quotes:{collect:async()=>{called();await new Promise<void>(r=>{release=r;});return {...quote,pricePicoUsd:'3000000000000'};}},autoExecution:false,now:()=>reviewNow,logger});
 try{
  monitor.start();await entered;
  assert.equal(await monitor.checkOnce(),false);
  const stopped=monitor.stop();release();await stopped;
  assert.equal(store.paper.snapshot().sales?.length,0);assert.notEqual(store.paper.snapshot().position,null);
  assert.equal(monitor.accountSnapshot().autoExecution,false);
  const second=new PaperRiskMonitor({store:store.paper,quotes:{collect:async()=>({...quote,pricePicoUsd:'3000000000000'})},autoExecution:false,now:()=>reviewNow,logger});
  second.start();await new Promise(r=>setImmediate(r));await second.checkOnce();
  assert.equal(store.paper.snapshot().risk?.status,'signal');assert.equal(store.paper.snapshot().sales?.length,0);await second.stop();
 }finally{await monitor.stop();store.close();}
});
test('quote failures persist a safe error and later independent checks recover',async()=>{
 const store=new ObservationStore(':memory:');const {run,quote}=await paperEntryFixture();store.paper.fill(store.paper.savePreview(run,quote,reviewNow).id,reviewNow);let fail=true;
 const monitor=new PaperRiskMonitor({store:store.paper,quotes:{collect:async()=>{if(fail)throw Error('secret upstream text');return quote;}},autoExecution:true,now:()=>reviewNow,logger});
 try{monitor.start();await new Promise(r=>setImmediate(r));assert.equal(store.paper.snapshot().risk?.status,'error');assert.equal(store.paper.snapshot().risk?.code,'paper_risk_failed');fail=false;await monitor.checkOnce();assert.equal(store.paper.snapshot().risk?.status,'holding');}finally{await monitor.stop();store.close();}
});

test('automation configuration is strict and defaults to off',async()=>{
 const {readRuntimeConfig}=await import('../src/server/config.ts');
 assert.equal(readRuntimeConfig({},'/project').paperAutoExecution,false);
 assert.equal(readRuntimeConfig({PAPER_AUTO_EXECUTION:'true'},'/project').paperAutoExecution,true);
 assert.throws(()=>readRuntimeConfig({PAPER_AUTO_EXECUTION:'1'},'/project'),/PAPER_AUTO_EXECUTION/);
});


test('restart resumes an open position directly without requiring it on a new trending list',async()=>{
 const {mkdtemp,rm}=await import('node:fs/promises');const {join}=await import('node:path');const {tmpdir}=await import('node:os');
 const directory=await mkdtemp(join(tmpdir(),'risk-resume-'));let store:ObservationStore|undefined;
 try {
  const path=join(directory,'office.sqlite'),{run,quote}=await paperEntryFixture();store=new ObservationStore(path);
  store.paper.fill(store.paper.savePreview(run,quote,reviewNow).id,reviewNow);store.close();store=new ObservationStore(path);
  const monitor=new PaperRiskMonitor({store:store.paper,quotes:{collect:async()=>({...quote,pricePicoUsd:'3000000000000'})},autoExecution:true,now:()=>reviewNow,logger});
  try{monitor.start();await new Promise(r=>setImmediate(r));assert.equal(store.paper.snapshot().sales?.length,1);assert.equal(store.paper.snapshot().position,null);}finally{await monitor.stop();}
 }finally{store?.close();await rm(directory,{recursive:true,force:true});}
});

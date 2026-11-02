import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createStrategyRuntimeFactory} from '../src/server/strategy/runtime.ts';
import {StrategyStore} from '../src/server/strategy/store.ts';
import {StrategyService} from '../src/server/strategy/service.ts';

test('real task runtimes isolate ledgers, start only explicitly and restore stopped history',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'private-runtime-'));let scans=0;
 const factory=createStrategyRuntimeFactory(dir,{source:{collect:async()=>{scans++;return {tokens:[],reports:[{source:'GMGN',timeframe:'1h',state:'ready',candidateCount:0,completedAt:new Date().toISOString(),errorCode:null}]};}},judge:{configured:false,evaluate:async()=>{throw Error('unused');}},quotes:{collect:async()=>{throw Error('unused');}},intervalMs:60000});
 const store=new StrategyStore(join(dir,'strategies.sqlite'));const service=new StrategyService(store,factory);
 try{
  assert.equal(scans,0);const a=service.start('user-a','250','task-a-key-1234'),b=service.start('user-b','700','task-b-key-1234');
  await new Promise(r=>setImmediate(r));assert.equal(scans,2);assert.equal(service.detail('user-a',a.id).snapshot.paperAccount?.cashMicros,250000000);assert.equal(service.detail('user-b',b.id).snapshot.paperAccount?.cashMicros,700000000);
  service.stop('user-a',a.id);await new Promise(r=>setImmediate(r));await service.tick();assert.equal(service.list('user-a')[0].state,'stopped');assert.equal(service.detail('user-a',a.id).snapshot.paperAccount?.cashMicros,250000000);
 }finally{await service.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('disk recovery resumes stopping risk before scanning and preserves the original allocation',async()=>{
 const {ObservationStore}=await import('../src/server/storage/observationStore.ts');
 const {paperEntryFixture}=await import('./fixtures/paper.ts');const {reviewNow}=await import('./fixtures/ai.ts');
 const dir=mkdtempSync(join(tmpdir(),'strategy-disk-recovery-'));const path=join(dir,'strategies.sqlite');
 let registry=new StrategyStore(path);const created=registry.create('owner',1000000000,'disk-recovery-123',reviewNow).task;
 const data=new ObservationStore(join(dir,'strategies',created.id,'office.sqlite'),1000000000);const {run,quote}=await paperEntryFixture();data.paper.fill(data.paper.savePreview(run,quote,reviewNow).id,reviewNow);data.close();
 registry.update(created,'stopping',reviewNow);registry.close();registry=new StrategyStore(path);let scans=0;
 const factory=createStrategyRuntimeFactory(dir,{source:{collect:async()=>{scans++;throw Error('must not scan during restored stopping');}},judge:{configured:false,evaluate:async()=>{throw Error('unused');}},quotes:{collect:async()=>({...quote,fetchedAt:new Date().toISOString()})},intervalMs:60000});
 const service=new StrategyService(registry,factory);
 try{service.restore();await new Promise(r=>setImmediate(r));await service.tick();assert.equal(scans,0);assert.equal(service.list('owner')[0].state,'stopped');const snapshot=service.detail('owner',created.id).snapshot.paperAccount!;assert.equal(snapshot.initialCashMicros,1000000000);assert.equal(snapshot.position,null);assert.equal(snapshot.sales?.[0].reason,'manual_stop');}
 finally{await service.close();registry.close();rmSync(dir,{recursive:true,force:true});}
});

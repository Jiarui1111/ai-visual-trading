import test from 'node:test';
import assert from 'node:assert/strict';
import {StrategyStore} from '../src/server/strategy/store.ts';
import {StrategyService,type StrategyRuntime} from '../src/server/strategy/service.ts';
import {parseStrategyAmount} from '../src/shared/strategy.ts';
import type {ObservationSnapshot} from '../src/shared/observation.ts';
import {paperAccount} from './fixtures/paper.ts';
const now=Date.parse('2026-11-02T00:00:00Z');
function fixture(){
 const store=new StrategyStore(':memory:');const engines=new Map<string,{snapshot:ObservationSnapshot;started:number;stopping:boolean;settled:boolean;closed:boolean}>();
 const factory=(task:any):StrategyRuntime=>{
  const state={snapshot:{mode:'observation',chain:'solana',intervalSeconds:60,nextRunAt:null,running:false,judgeConfigured:true,latestRun:null,runs:[],paperAccount:{...paperAccount,initialCashMicros:task.amountMicros,cashMicros:task.amountMicros}} as ObservationSnapshot,started:0,stopping:false,settled:true,closed:false};engines.set(task.id,state);
  return {start(){state.started++;},requestStop(){state.stopping=true;},snapshot:()=>state.snapshot,getRun:()=>null,settled:()=>state.settled,close:async()=>{state.closed=true;}};
 };
 const service=new StrategyService(store,factory,()=>now);return {store,service,engines,factory};
}
test('strategy amounts are exact bounded decimal strings',()=>{
 assert.equal(parseStrategyAmount('123.45'),123450000);assert.equal(parseStrategyAmount('1000000'),1000000000000);
 for(const value of ['0','-1','1.001','1e3','1000001','NaN',' 10','01',10,null])assert.throws(()=>parseStrategyAmount(value),/invalid_strategy_amount/);
});
test('no automatic task, per-owner budget, persisted idempotency and cross-owner privacy',async()=>{
 const {store,service,engines}=fixture();
 try{
  assert.equal(engines.size,0);assert.deepEqual(service.list('a'),[]);
  const a=service.start('a','250','key-first-123456');assert.equal(engines.get(a.id)?.started,1);
  assert.equal(service.start('a','250','key-first-123456').id,a.id);assert.equal(engines.size,1);
  assert.throws(()=>service.start('a','251','key-first-123456'),/idempotency_conflict/);
  assert.throws(()=>service.start('a','250','other-key-123456'),/strategy_already_running/);
  const b=service.start('b','500','key-second-12345');assert.equal(service.detail('b',b.id).snapshot.paperAccount?.initialCashMicros,500000000);
  assert.equal(service.detail('a',a.id).snapshot.paperAccount?.initialCashMicros,250000000);
  assert.throws(()=>service.detail('b',a.id),/strategy_not_found/);assert.throws(()=>service.stop('b',a.id),/strategy_not_found/);
  service.stop('a',a.id);assert.equal(engines.get(a.id)?.stopping,true);await service.tick();assert.equal(service.list('a')[0].state,'stopped');
  assert.equal(service.start('a','250','key-first-123456').id,a.id);assert.equal(engines.size,2);
 }finally{await service.close();store.close();}
});
test('stopping survives restart and cannot finish while scan unsettled or position open',async()=>{
 const {store,service,engines,factory}=fixture();
 const task=service.start('a','1000','restart-key-1234');const state=engines.get(task.id)!;
 state.settled=false;service.stop('a',task.id);await service.tick();assert.equal(service.list('a')[0].state,'stopping');
 await service.close();const restored=new StrategyService(store,factory,()=>now);
 try{
  restored.restore();const runtime=engines.get(task.id)!;assert.equal(runtime.stopping,true);
  runtime.snapshot.paperAccount!.position={id:'p',tokenId:'t',symbol:'T',openedAt:new Date(now).toISOString(),quantityAtoms:'1',executionPricePicoUsd:'1',costMicros:1};
  await restored.tick();assert.equal(restored.list('a')[0].state,'stopping');
  runtime.snapshot.paperAccount!.position=null;await restored.tick();assert.equal(restored.list('a')[0].state,'stopped');
 }finally{await restored.close();store.close();}
});

test('failed engine creation recovers the same allocation on retry and stopping recovers without new scans',async()=>{
 const base=fixture();let fail=true,attempts=0;
 const factory=(task:any)=>{attempts++;if(fail)throw Error('temporarily unavailable');return base.factory(task);};
 const service=new StrategyService(base.store,factory,()=>now);
 try{
  assert.throws(()=>service.start('retry-owner','250','same-allocation-key'),/strategy_unavailable/);
  const original=service.list('retry-owner')[0];assert.equal(original.state,'blocked');fail=false;
  const recovered=service.start('retry-owner','250','same-allocation-key');assert.equal(attempts,2);assert.equal(recovered.id,original.id);assert.equal(recovered.state,'running');assert.equal(base.engines.get(original.id)?.snapshot.paperAccount?.initialCashMicros,250000000);
  fail=true;assert.throws(()=>service.start('stop-owner','500','stop-recovery-key'),/strategy_unavailable/);const stopping=service.list('stop-owner')[0];service.stop('stop-owner',stopping.id);await service.tick();assert.equal(service.list('stop-owner')[0].state,'stopping');
  fail=false;await service.tick();assert.equal(service.list('stop-owner')[0].state,'stopped');assert.equal(base.engines.get(stopping.id)?.stopping,true);
 }finally{await service.close();base.store.close();}
});

test('a failed close does not retain a dead engine and can recover the stopping task',async()=>{
 const base=fixture();let made=0,failClose=true;
 const service=new StrategyService(base.store,task=>{
  made++;const engine=base.factory(task);const state=base.engines.get(task.id)!;
  return {...engine,snapshot(){if(state.closed)throw Error('closed engine');return engine.snapshot();},async close(){await engine.close();if(failClose){failClose=false;throw Error('close failed after release');}}};
 },()=>now);
 try{const task=service.start('owner','500','close-recovery-key');service.stop('owner',task.id);await service.tick();await service.tick();assert.equal(made,2);assert.equal(service.list('owner')[0].state,'stopped');}
 finally{await service.close();base.store.close();}
});

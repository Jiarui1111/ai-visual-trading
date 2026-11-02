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

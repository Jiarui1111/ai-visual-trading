import test from 'node:test';import assert from 'node:assert/strict';
import {fundedFixture} from './fixtures/funded.ts';
import {StrategyService} from '../src/server/strategy/service.ts';
import {createFundedRuntimeFactory} from '../src/server/funded/runtime.ts';
import {mkdtempSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';
test('funded runtime has no default capital and releases flat tasks once after stop',async()=>{
 const {funding,registry,input}=fundedFixture(),directory=mkdtempSync(join(tmpdir(),'funded-runtime-'));
 const dependencies={source:{collect:async()=>({tokens:[],reports:[]})},judge:{configured:false,evaluate:async()=>{throw Error('unused');}},quotes:{collect:async()=>{throw Error('unused');}},intervalMs:60000};
 const service=new StrategyService(registry,createFundedRuntimeFactory(directory,funding,registry,dependencies));
 try{
  const task=service.start('owner',input.amount,input.idempotencyKey,input);
  assert.equal(service.detail('owner',task.id).fundedAccount?.account.initialCashMicros,1000000000);
  assert.equal(funding.balance('owner','ethereum','USDC'),'0');service.stop('owner',task.id);
  await new Promise(r=>setTimeout(r,10));await service.tick();await service.tick();
  assert.equal(service.detail('owner',task.id).task.state,'stopped');assert.equal(funding.balance('owner','ethereum','USDC'),'1000000000');
 }finally{await service.close();funding.close();rmSync(directory,{recursive:true,force:true});}
});
import {StrategyStore} from '../src/server/strategy/store.ts';
import {createStrategyRuntimeFactory} from '../src/server/strategy/runtime.ts';
test('funded mode retains old virtual runs as read-only history without importing their balance',async()=>{
 const {funding,registry}=fundedFixture(),directory=mkdtempSync(join(tmpdir(),'funded-history-')),old=new StrategyStore(':memory:');
 const dependencies={source:{collect:async()=>({tokens:[],reports:[]})},judge:{configured:false,evaluate:async()=>{throw Error('unused');}},quotes:{collect:async()=>{throw Error('unused');}},intervalMs:60000};
 const task=old.create('owner',999000000000,'legacy-history-key',1000).task;old.update(task,'stopped',2000);
 const history=new StrategyService(old,createStrategyRuntimeFactory(directory,dependencies));
 const service=new StrategyService(registry,createFundedRuntimeFactory(directory,funding,registry,dependencies),Date.now,history);
 try{assert.equal(service.list('owner').length,1);assert.equal(service.list('owner')[0].id,task.id);assert.equal(service.detail('owner',task.id).fundedAccount,undefined);assert.equal(funding.balance('owner','ethereum','USDC'),'1000000000');}finally{await service.close();await history.close();old.close();funding.close();rmSync(directory,{recursive:true,force:true});}
});
test('a failed flat runtime initialization can stop and release its reserved capital without recreating the runtime',async()=>{
 const {funding,registry,input}=fundedFixture(),service=new StrategyService(registry,()=>{throw Error('cannot open observation storage');});
 try{assert.throws(()=>service.start('owner',input.amount,input.idempotencyKey,input));const task=registry.unfinished()[0];assert.equal(funding.balance('owner','ethereum','USDC'),'0');assert.equal(service.stop('owner',task.id).state,'stopped');assert.equal(funding.balance('owner','ethereum','USDC'),'1000000000');}finally{await service.close();funding.close();}
});

import test from 'node:test';import assert from 'node:assert/strict';
import {fundedFixture} from './fundedStrategyStore.test.ts';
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

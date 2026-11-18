import test from 'node:test';import assert from 'node:assert/strict';
import {fundedFixture} from './fundedStrategyStore.test.ts';
import {paperEntryFixture} from './fixtures/paper.ts';import {reviewNow} from './fixtures/ai.ts';
import {FundedTradingStore} from '../src/server/funded/tradingStore.ts';
import {isPaperAccount} from '../src/shared/paperTradingValidation.ts';
test('funded buy and sale apply exact costs once and release the realized result',async()=>{
 const {funding,registry,input}=fundedFixture();try{
  const task=registry.start('owner',input,reviewNow).task,store=new FundedTradingStore(funding,registry,'owner',task.id);
  const {run,quote}=await paperEntryFixture(),plan=store.savePreview(run,quote,reviewNow),fill=store.fill(plan.id,reviewNow);
  assert.equal(fill.executionPricePicoUsd,'2010000000000');assert.equal(fill.debitMicros,30000000);
  assert.equal(fill.feeMicros,89731);assert.equal(store.snapshot().cashMicros,970000000);
  assert.equal(store.fill(plan.id,reviewNow).id,fill.id);
  assert.throws(()=>registry.settle('owner',task.id,reviewNow));
  const sale=store.exits.sell(fill.id,{...quote,pricePicoUsd:'3000000000000'},reviewNow);
  assert.equal(sale.executionPricePicoUsd,'2985000000000');assert.equal(sale.creditMicros,44285724);
  assert.equal(store.exits.sell(fill.id,quote,reviewNow).id,sale.id);assert.equal(isPaperAccount(store.snapshot()),true);
  registry.requestControl('owner',task.id,'stop','stop-funded-0001',reviewNow);registry.settle('owner',task.id,reviewNow);
  assert.equal(funding.balance('owner','ethereum','USDC'),'1014285724');assert.equal(registry.ledger.balance(task.id).cash,0n);
 }finally{funding.close();}
});
test('control changes and expired quotes cannot debit funded capital',async()=>{
 const {funding,registry,input}=fundedFixture();try{
  const task=registry.start('owner',input,reviewNow).task,store=new FundedTradingStore(funding,registry,'owner',task.id);
  const {run,quote}=await paperEntryFixture(),plan=store.savePreview(run,quote,reviewNow);
  assert.throws(()=>store.fill(plan.id,reviewNow+60001));
  registry.requestControl('owner',task.id,'stop','stop-funded-0002',reviewNow);assert.throws(()=>store.fill(plan.id,reviewNow));
  assert.equal(store.snapshot().cashMicros,1000000000);assert.equal(store.snapshot().position,null);
 }finally{funding.close();}
});

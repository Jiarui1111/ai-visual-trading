import {fundedFixture} from './fixtures/funded.ts';
import test from 'node:test';import assert from 'node:assert/strict';
import {FundingStore} from '../src/server/funding/store.ts';
import {FundedStrategyStore} from '../src/server/funded/strategyStore.ts';
import {transaction} from '../src/server/funded/schema.ts';
const network='ethereum' as const,symbol='USDC' as const;
test('funded capital allocation and release are atomic, owner-bound and idempotent',()=>{
 const {funding,registry,input}=fundedFixture();try{
  const first=registry.start('owner',input,1000),task=first.task;
  assert.equal(funding.balance('owner',network,symbol),'0');assert.equal(registry.ledger.balance(task.id).cash,1000000000n);
  assert.equal(registry.start('owner',input,1001).task.id,task.id);
  assert.throws(()=>registry.start('owner',{...input,amount:'999'},1002));
  assert.throws(()=>registry.start('other',input,1002));assert.throws(()=>registry.get('other',task.id));
  assert.throws(()=>transaction(funding.db,()=>funding.ledger.move('freeze:competing','owner',network,symbol,-1n,1n,0n)));
  registry.requestControl('owner',task.id,'stop','stop-request-0001',2000);
  registry.settle('owner',task.id,2001);registry.settle('owner',task.id,2002);
  assert.equal(funding.balance('owner',network,symbol),'1000000000');assert.equal(registry.ledger.balance(task.id).cash,0n);
 }finally{funding.close();}
});
test('withdrawal freeze and unsupported assets block strategy allocation',()=>{
 const {funding,registry,input}=fundedFixture();try{
  transaction(funding.db,()=>funding.ledger.move('freeze:test','owner',network,symbol,-1000000000n,1000000000n,0n));
  assert.throws(()=>registry.start('owner',input,1000));assert.equal(registry.list('owner').length,0);
  assert.throws(()=>registry.start('owner',{...input,symbol:'USDT'},1000));
 }finally{funding.close();}
});
test('funded strategy can start with an available balance without a deposit address binding',()=>{
 const {funding,registry,input}=fundedFixture();try{
  funding.db.prepare('DELETE FROM funding_bindings WHERE owner=? AND network=?').run('owner',network);
  const task=registry.start('owner',input,1000).task;
  assert.equal(task.state,'starting');assert.equal(funding.balance('owner',network,symbol),'0');
 }finally{funding.close();}
});

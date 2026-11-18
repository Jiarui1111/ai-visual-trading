import test from 'node:test';import assert from 'node:assert/strict';
import {FundingStore} from '../src/server/funding/store.ts';
import {FundedStrategyStore} from '../src/server/funded/strategyStore.ts';
import {transaction} from '../src/server/funded/schema.ts';
const network='ethereum' as const,symbol='USDC' as const;
export function fundedFixture(path=':memory:'){
 const funding=new FundingStore(path),address='0x'+'1'.repeat(40),contract='0x'+'2'.repeat(40);
 funding.asset(network,{symbol,contract,decimals:6});funding.bind('owner',network,address,100);
 funding.credit('owner',{id:'initial',network,symbol,contract,receiver:address,transactionHash:'0x'+'a'.repeat(64),units:'1000000000'});
 const registry=new FundedStrategyStore(funding);
 return {funding,registry,input:{amount:'1000',network,symbol,idempotencyKey:'initial-start-0001'}};
}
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

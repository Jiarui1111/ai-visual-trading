import test from 'node:test';import assert from 'node:assert/strict';
import {FundingStore} from '../src/server/funding/store.ts';import {AddressPool} from '../src/server/funding/addressPool.ts';
test('public address allocation is immutable, per-user and pool exhaustion never shares addresses',()=>{
 const funding=new FundingStore(':memory:');try{
  const pool=new AddressPool(funding),addresses=['0x'+'1'.repeat(40),'0x'+'2'.repeat(40)];
  assert.equal(pool.import('ethereum',addresses,'operator',1000).added,2);
  assert.equal(pool.import('ethereum',addresses,'operator',1001).added,0);
  assert.equal(pool.allocate('alice','ethereum',100,1000).address,addresses[0]);
  assert.equal(pool.allocate('alice','ethereum',200,1001).after,100);
  assert.equal(pool.allocate('bob','ethereum',100,1001).address,addresses[1]);
  assert.throws(()=>pool.allocate('carol','ethereum',100,1002));assert.equal(funding.binding('carol','ethereum'),null);
  assert.throws(()=>pool.import('bsc',[addresses[0],'private-key'],'operator',1000));assert.throws(()=>pool.allocate('alice','bsc',100,1000));
 }finally{funding.close();}
});

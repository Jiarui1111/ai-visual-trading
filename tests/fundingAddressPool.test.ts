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
import {FundingService} from '../src/server/funding/service.ts';
const fixed='0x'+'5'.repeat(40),free='0x'+'6'.repeat(40),contract='0x'+'7'.repeat(40);
const config={networks:[{id:'ethereum' as const,rpcUrl:'https://rpc.example',confirmations:12,assets:[{symbol:'USDC' as const,contract,decimals:6 as const}],receivers:[{userId:'fixed-owner',address:fixed}]}]};
test('configured fixed addresses and owners are reserved before the first asynchronous scan',async()=>{
 const store=new FundingStore(':memory:');const service=new FundingService(store,config,async method=>method==='eth_chainId'?'0x1':'0x64');
 try{service.addressPool.import('ethereum',[fixed,free],'operator',1000);assert.equal((await service.allocate('dynamic-owner','ethereum')).address,free);assert.equal((await service.allocate('fixed-owner','ethereum')).address,fixed);assert.equal(store.binding('dynamic-owner','ethereum')!.after,100);}finally{await service.stop();store.close();}
});
test('dynamic address assignment credits its first post-assignment deposit once',async()=>{
 const store=new FundingStore(':memory:');let head=100;
 const hash='0x'+'a'.repeat(64),blockHash='0x'+'b'.repeat(64),log={transactionHash:hash,blockHash,blockNumber:'0x65',logIndex:'0x0',address:contract,topics:['0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef','0x'+'0'.repeat(64),'0x'+free.slice(2).padStart(64,'0')],data:'0x'+(1000000000n).toString(16).padStart(64,'0')};
 const service=new FundingService(store,config,async(method,params)=>{
  switch(method){case 'eth_chainId':return '0x1';case 'eth_blockNumber':return '0x'+head.toString(16);case 'eth_getCode':return '0x1234';case 'eth_call':return '0x6';case 'eth_getLogs':return [log];case 'eth_getTransactionReceipt':return {...log,status:'0x1',logs:[log]};case 'eth_getBlockByNumber':return {hash:blockHash};default:throw Error('unexpected RPC');}
 });
 try{service.addressPool.import('ethereum',[fixed,free],'operator',1000);const binding=await service.allocate('dynamic-owner','ethereum');assert.equal(binding.address,free);assert.equal(binding.after,100);head=120;await service.tick();await service.tick();assert.equal(store.balance('dynamic-owner','ethereum','USDC'),'1000000000');assert.equal(service.view('dynamic-owner').records.length,1);assert.equal(store.balance('fixed-owner','ethereum','USDC'),'0');}finally{await service.stop();store.close();}
});

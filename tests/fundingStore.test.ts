import test from 'node:test';import assert from 'node:assert/strict';import {FundingStore} from '../src/server/funding/store.ts';
const receiver='0x'+'1'.repeat(40),asset={symbol:'USDC' as const,contract:'0x'+'2'.repeat(40),decimals:6 as const};
const event={id:'ethereum:hash:0',network:'ethereum' as const,symbol:'USDC' as const,contract:asset.contract,receiver,transactionHash:'0x'+'a'.repeat(64),units:'900719925474099300000'};
test('real funding credits once, exact large units, and immutable receiver ownership is mandatory',()=>{
 const store=new FundingStore(':memory:');try{
  store.asset('ethereum',asset);store.bind('user-a','ethereum',receiver,100);assert.throws(()=>store.bind('user-b','ethereum',receiver,100));
  assert.throws(()=>store.asset('ethereum',{...asset,decimals:18}));
  store.credit('user-a',event);store.credit('user-a',event);assert.equal(store.view('user-a',[]).records.length,1);assert.equal(store.balance('user-a','ethereum','USDC'),event.units);
  assert.throws(()=>store.credit('user-b',event));assert.equal(store.balance('user-b','ethereum','USDC'),'0');
  assert.throws(()=>store.credit('user-a',{...event,units:'1'}));assert.equal(store.balance('user-a','ethereum','USDC'),event.units);
 }finally{store.close();}
});

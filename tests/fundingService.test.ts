import test from 'node:test';import assert from 'node:assert/strict';import {FundingStore} from '../src/server/funding/store.ts';import {FundingService} from '../src/server/funding/service.ts';
import {parseFundingConfig} from '../src/shared/funding/types.ts';
const address='0x'+'1'.repeat(40),contract='0x'+'2'.repeat(40),hash='0x'+'a'.repeat(64),blockHash='0x'+'b'.repeat(64),topic='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const config=parseFundingConfig({networks:[{id:'ethereum',rpcUrl:'https://rpc.example',confirmations:12,assets:[{symbol:'USDC',contract,decimals:6}],receivers:[{userId:'user-a',address}]}]});
test('background detection credits only post-assignment confirmed deposits and restores without duplicates',async()=>{
 const store=new FundingStore(':memory:');let height=100;
 const log={transactionHash:hash,blockNumber:'0x65',blockHash,logIndex:'0x0',address:contract,topics:[topic,'0x'+'0'.repeat(64),'0x'+address.slice(2).padStart(64,'0')],data:'0x'+(1234567n).toString(16).padStart(64,'0')};
 const rpc=async(method:string)=>{switch(method){case 'eth_chainId':return '0x1';case 'eth_getCode':return '0x1234';case 'eth_call':return '0x6';case 'eth_blockNumber':return '0x'+height.toString(16);case 'eth_getLogs':return [log];case 'eth_getTransactionReceipt':return {...log,status:'0x1',logs:[log]};case 'eth_getBlockByNumber':return {hash:blockHash};default:throw Error(method);}};
 const service=new FundingService(store,config,rpc);try{
  await service.tick();assert.equal(service.view('user-a').assets.find(a=>a.symbol==='USDC'&&a.network==='ethereum')!.ready,true);assert.equal(store.balance('user-a','ethereum','USDC'),'0');
  height=120;await service.tick();assert.equal(store.balance('user-a','ethereum','USDC'),'1234567');await service.tick();assert.equal(service.view('user-a').records.length,1);
  assert.equal(service.view('user-b').records.length,0);assert.equal(service.view('user-b').assets.every(a=>a.address===null),true);
  const recovered=new FundingService(store,config,rpc);await recovered.tick();assert.equal(recovered.view('user-a').records.length,1);
 }finally{await service.stop();store.close();}
});
test('wrong RPC chain never opens an address or credits funds',async()=>{
 const store=new FundingStore(':memory:');const service=new FundingService(store,config,async()=> '0x38');try{await service.tick();assert.equal(service.view('user-a').assets.every(a=>!a.ready),true);assert.equal(store.binding('user-a','ethereum'),null);}finally{await service.stop();store.close();}
});

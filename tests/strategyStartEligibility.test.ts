import test from 'node:test';import assert from 'node:assert/strict';
import {FundingStore} from '../src/server/funding/store.ts';import {FundingService} from '../src/server/funding/service.ts';import {transaction} from '../src/server/funded/schema.ts';
import {strategyStartReason} from '../src/client/workspace/startState.ts';
import type {FundingBalance} from '../src/shared/funding/types.ts';
const asset:FundingBalance={network:'ethereum',symbol:'USDC',decimals:6,contract:'0x'+'2'.repeat(40),address:null,availableUnits:'1000000000',ready:false,canAllocate:true};
test('internal strategy can start with booked funds while deposit RPC is not ready',()=>{
 assert.equal(strategyStartReason(asset,'1000'),null);assert.equal(strategyStartReason({...asset,availableUnits:'0'},'1000'),'funded.insufficient');
 assert.equal(strategyStartReason({...asset,canAllocate:false,ready:true},'1000'),'funded.assetUnavailable');assert.equal(strategyStartReason(undefined,'1000'),'funded.choose');assert.equal(strategyStartReason(asset,'bad'),'funded.amount');
});
test('configured asset with credited balance can be allocated without a deposit address or RPC response',async()=>{
 const store=new FundingStore(':memory:'),receiver='0x'+'1'.repeat(40),contract=asset.contract;
 const config={networks:[{id:'ethereum' as const,rpcUrl:'https://rpc.example',confirmations:12,assets:[{symbol:'USDC' as const,contract,decimals:6 as const}],receivers:[{userId:'owner',address:receiver}]}]};
 store.asset('ethereum',{symbol:'USDC',contract,decimals:6});transaction(store.db,()=>store.ledger.move('admin-grant:test','unbound','ethereum','USDC',1000000000n,0n,0n));const service=new FundingService(store,config,async()=>{throw Error('offline');});
 try{const view=service.view('unbound').assets.find(a=>a.network==='ethereum'&&a.symbol==='USDC')!;assert.equal(view.ready,false);assert.equal(view.canAllocate,true);assert.equal(view.address,null);assert.equal(service.view('owner').assets.find(a=>a.network==='ethereum'&&a.symbol==='USDC')!.canAllocate,false);}finally{await service.stop();store.close();}
});

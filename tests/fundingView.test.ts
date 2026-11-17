import test from 'node:test';import assert from 'node:assert/strict';import {depositView} from '../src/client/funding/view.ts';import {isFundingView} from '../src/shared/funding/validation.ts';
const asset={network:'ethereum' as const,symbol:'USDC' as const,contract:'0x'+'2'.repeat(40),decimals:6 as const,address:'0x'+'1'.repeat(40),availableUnits:'1234567',ready:true};
test('deposit UI uses the configured address for QR and copy, and unavailable states expose no fake address',()=>{
 const html=depositView({assets:[asset],records:[]},'ethereum','USDC','');assert.match(html,/data:image\/svg\+xml/);assert.ok(html.includes(asset.address));assert.match(html,/data-copy-funding/);assert.doesNotMatch(html,/wallet_connect|签名/);
 const unavailable=depositView(null,'bsc','USDT','');assert.doesNotMatch(unavailable,/data:image\/svg|data-copy-funding/);assert.match(unavailable,/BSC/);
});
test('funding wire rejects unknown networks, unsafe units, arbitrary addresses and duplicate asset rows',()=>{
 const view={assets:[asset],records:[]};assert.equal(isFundingView(view),true);
 for(const patch of [{availableUnits:1234567},{availableUnits:'-1'},{address:'javascript:bad'},{network:'evil'},{decimals:0},{ready:false}])assert.equal(isFundingView({...view,assets:[{...asset,...patch}]}),false);
 assert.equal(isFundingView({...view,assets:[asset,asset]}),false);
});
test('funding offers only Ethereum and BSC and rejects Solana configuration and responses',async()=>{
 const {FUNDING_NETWORKS,parseFundingConfig}=await import('../src/shared/funding/types.ts');assert.deepEqual(FUNDING_NETWORKS,['ethereum','bsc']);
 assert.doesNotMatch(depositView(null,'ethereum','USDT',''),/Solana|data-funding-network="solana"/);
 assert.equal(isFundingView({assets:[{...asset,network:'solana'}],records:[]}),false);
 assert.throws(()=>parseFundingConfig({networks:[{id:'solana',rpcUrl:'https://rpc.example',confirmations:1,assets:[asset],receivers:[]}]}));
});

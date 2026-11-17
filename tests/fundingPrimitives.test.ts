import test from 'node:test';import assert from 'node:assert/strict';
import {parseFundingConfig,formatUnits,parseUnits} from '../src/shared/funding/types.ts';
import {evmDeposits} from '../src/server/funding/receipts.ts';
const address='0x'+'1'.repeat(40),contract='0x'+'2'.repeat(40),hash='0x'+'a'.repeat(64);
export const transfer='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
test('funding precision and config keep chain/asset/owner identities explicit',()=>{
 assert.equal(parseUnits('123456789.123456789123456789',18),'123456789123456789123456789');assert.equal(formatUnits('123456789123456789123456789',18),'123456789.123456789123456789');
 for(const value of ['1e3','-1','0.0000001','1,5'])assert.throws(()=>parseUnits(value,6));
 const input={networks:[{id:'ethereum',rpcUrl:'https://rpc.example',confirmations:12,assets:[{symbol:'USDC',contract,decimals:6 as const}],receivers:[{userId:'user-a',address}]}]};
 assert.equal(parseFundingConfig(input).networks[0].receivers[0].address,address);
 assert.throws(()=>parseFundingConfig({networks:[{...input.networks[0],receivers:[...input.networks[0].receivers,{userId:'user-b',address}]}]}));
 assert.throws(()=>parseFundingConfig({networks:[{...input.networks[0],assets:[{symbol:'USDC',contract,decimals:0}]}]}));
});
test('EVM credits only successful finalized canonical allowed-asset transfers to the bound receiver',()=>{
 const receipt={transactionHash:hash,status:'0x1',blockNumber:'0x65',blockHash:'0x'+'b'.repeat(64),logs:[{transactionHash:hash,blockNumber:'0x65',blockHash:'0x'+'b'.repeat(64),logIndex:'0x0',address:contract,removed:false,topics:[transfer,'0x'+'0'.repeat(64),'0x'+address.slice(2).padStart(64,'0')],data:'0x'+(1234567n).toString(16).padStart(64,'0')}]};
 const context={network:'ethereum' as const,hash,receiver:address,asset:{symbol:'USDC' as const,contract,decimals:6 as const},after:100,finalized:110,canonicalHash:receipt.blockHash};
 assert.equal(evmDeposits(receipt,context)[0].units,'1234567');
 assert.equal(evmDeposits({...receipt,status:'0x0'},context).length,0);
 for(const patch of [{receiver:'0x'+'3'.repeat(40)},{after:101},{finalized:100},{canonicalHash:'0x'+'c'.repeat(64)}])assert.equal(evmDeposits(receipt,{...context,...patch}).length,0);
 assert.equal(evmDeposits({...receipt,logs:[{...receipt.logs[0],removed:true}]},context).length,0);
});

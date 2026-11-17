import test from 'node:test';import assert from 'node:assert/strict';import {verifyPayout} from '../src/server/withdrawals/payoutVerifier.ts';import type {Withdrawal} from '../src/shared/withdrawals/types.ts';
const sender='0x'+'4'.repeat(40),recipient='0x'+'3'.repeat(40),contract='0x'+'2'.repeat(40),hash='0x'+'a'.repeat(64),block='0x'+'b'.repeat(64);
const row={quote:{network:'ethereum',contract,address:recipient,units:'1000000',policy:{senders:[sender]}},transactionHash:hash,logIndex:0,baseline:100} as Withdrawal;
const log={transactionHash:hash,blockNumber:'0x65',blockHash:block,logIndex:'0x0',address:contract,topics:['0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef','0x'+sender.slice(2).padStart(64,'0'),'0x'+recipient.slice(2).padStart(64,'0')],data:'0x'+(1000000n).toString(16).padStart(64,'0')};
test('payout must match canonical confirmed transfer, exact source target asset value and post-claim height',()=>{
 const receipt={transactionHash:hash,blockNumber:'0x65',blockHash:block,status:'0x1',logs:[log]};
 assert.equal(verifyPayout(row,receipt,block,110).status,'confirmed');
 assert.equal(verifyPayout(row,receipt,block,100).status,'pending');
 assert.equal(verifyPayout(row,receipt,'0x'+'c'.repeat(64),110).status,'pending');
 for(const patch of [{address:sender},{data:'0x'+(2000000n).toString(16).padStart(64,'0')},{topics:[...log.topics.slice(0,1),'0x'+'0'.repeat(64),log.topics[2]]}])assert.equal(verifyPayout(row,{...receipt,logs:[{...log,...patch}]},block,110).status,'mismatch');
 assert.equal(verifyPayout({...row,baseline:101},receipt,block,110).status,'mismatch');assert.equal(verifyPayout(row,{...receipt,status:'0x0'},block,110).status,'mismatch');
});

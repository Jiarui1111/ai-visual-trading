import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateExit } from '../src/server/trading/exits.ts';
import type { PaperPosition,PaperQuote } from '../src/shared/paperTrading.ts';
const now=Date.parse('2026-10-29T00:30:00Z');
const position:PaperPosition={id:'paper-buy:one',tokenId:'solana:TokenA',symbol:'A',openedAt:new Date(now-60000).toISOString(),quantityAtoms:'10000000000000000000',executionPricePicoUsd:'2000000000000',costMicros:20000000};
const quote:PaperQuote={source:'GMGN',tokenId:position.tokenId,poolAddress:'PoolA',fetchedAt:new Date(now).toISOString(),pricePicoUsd:'2000000000000',liquidityMicros:100000000000};
test('exit values include adverse sell slippage and fee before evaluating net profit',()=>{
 const a=evaluateExit(position,quote,'PoolA',now);
 assert.equal(a.reason,'hold');assert.equal(a.notionalMicros,19900000);assert.equal(a.feeMicros,59700);assert.equal(a.creditMicros,19840300);assert.equal(a.pnlMicros,-159700);
});
test('stop loss, take profit and max hold use net proceeds with deterministic precedence',()=>{
 assert.equal(evaluateExit(position,{...quote,pricePicoUsd:'1800000000000'},'PoolA',now).reason,'stop_loss');
 assert.equal(evaluateExit(position,{...quote,pricePicoUsd:'2500000000000'},'PoolA',now).reason,'take_profit');
 const old={...position,openedAt:new Date(now-3600000).toISOString()};
 assert.equal(evaluateExit(old,quote,'PoolA',now).reason,'max_hold');
 assert.equal(evaluateExit(old,{...quote,pricePicoUsd:'1800000000000'},'PoolA',now).reason,'stop_loss');
});
test('exits allow GMGN pool rotation for the same token, reject mismatched tokens, and do not require entry liquidity threshold',()=>{
 assert.equal(evaluateExit(position,{...quote,liquidityMicros:10000000000},'PoolA',now).reason,'hold');
 assert.equal(evaluateExit(position,{...quote,poolAddress:'Other'},'PoolA',now).reason,'hold');
 for(const patch of [{tokenId:'solana:Other'},{fetchedAt:new Date(now-60001).toISOString()},{fetchedAt:new Date(now+1).toISOString()},{pricePicoUsd:'0'},{pricePicoUsd:'1'},{liquidityMicros:0},{liquidityMicros:1000000}]){
  assert.throws(()=>evaluateExit(position,{...quote,...patch},'PoolA',now),/paper_/);
 }
 assert.throws(()=>evaluateExit(position,quote,'TokenA',now),/paper_quote_identity/);
 assert.throws(()=>evaluateExit({...position,openedAt:new Date(now+1).toISOString()},quote,'PoolA',now),/paper_/);
});

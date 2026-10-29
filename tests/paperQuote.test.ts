import test from 'node:test';
import assert from 'node:assert/strict';
import { GmgnQuoteSource } from '../src/server/sources/gmgn/quote.ts';
import { GmgnClient } from '../src/server/sources/gmgn/client.ts';
import { createLogger } from '../src/server/logging/logger.ts';
import { gmgnToken } from './fixtures/gmgn.ts';
import { reviewNow } from './fixtures/ai.ts';
const silent=createLogger(()=>{});
function source(payload:unknown){return new GmgnQuoteSource(new GmgnClient('fixture',{logger:silent,sleep:async()=>{},fetcher:async(url)=>{
 const u=new URL(String(url));assert.equal(u.pathname,'/v1/token/info');assert.equal(u.searchParams.get('address'),'TokenA');
 return Response.json({code:0,data:payload});
}}),()=>reviewNow);}
test('GMGN quote reads a fresh identity-checked price and pool with integer precision',async()=>{
 const q=await source({address:'TokenA',chain:'sol',biggest_pool_address:'PoolA',price:{price:'0.0000000031415926'},liquidity:'12000.1234569'}).collect(gmgnToken,new AbortController().signal);
 assert.equal(q.pricePicoUsd,'3142');assert.equal(q.liquidityMicros,12000123456);assert.equal(q.poolAddress,'PoolA');assert.equal(q.fetchedAt,new Date(reviewNow).toISOString());
});
test('invalid, absent, subprecision and wrong-token quote data never become tradable prices',async()=>{
 for(const value of [null,'',false,'NaN','0','-1','0.0000000000001']){
  await assert.rejects(source({address:'TokenA',biggest_pool_address:'PoolA',price:{price:value},liquidity:12000}).collect(gmgnToken,new AbortController().signal),/paper_invalid_quote/);
 }
 await assert.rejects(source({address:'Other',price:{price:1},liquidity:12000}).collect(gmgnToken,new AbortController().signal),/paper_token_mismatch/);
 await assert.rejects(source({address:'TokenA',chain:'bsc',price:{price:1},liquidity:12000}).collect(gmgnToken,new AbortController().signal),/paper_token_mismatch/);
});

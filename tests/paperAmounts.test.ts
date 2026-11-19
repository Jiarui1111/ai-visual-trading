import test from 'node:test';
import assert from 'node:assert/strict';
import {isPaperBuyPlan} from '../src/shared/paperTradingValidation.ts';
import { buildBuyPlan } from '../src/server/trading/amounts.ts';
import { reviewNow } from './fixtures/ai.ts';
import { paperAccount as account, paperEntryFixture as entryFixture } from './fixtures/paper.ts';

test('paper sizing includes fees within the $30 reduced budget and rounds against the buyer', async()=>{
 const {run,quote}=await entryFixture();const p=buildBuyPlan(run,quote,account,reviewNow);
 assert.equal(p.budgetMicros,30000000);assert.equal(p.notionalMicros,29910269);assert.equal(p.feeMicros,89731);
 assert.equal(p.debitMicros,30000000);assert.equal(p.executionPricePicoUsd,'2010000000000');
 assert.ok(BigInt(p.quantityAtoms)>0n);
 assert.ok(BigInt(p.quantityAtoms)*BigInt(p.executionPricePicoUsd)<=BigInt(p.notionalMicros)*10n**24n);
 assert.equal(p.policyVersion,'paper-entry-v1');assert.equal(p.accountVersion,0);
});
test('paper budget respects missing-data reduction, liquidity and minimum order limits',async()=>{
 const {run,quote}=await entryFixture();run.candidates[0].evidence!.normalized.devHolderRate=null;run.decision.proposal.sizeFactor=.24;
 assert.equal(buildBuyPlan(run,quote,account,reviewNow).budgetMicros,12000000);
 quote.liquidityMicros=12000000000;
 assert.equal(buildBuyPlan(run,quote,account,reviewNow).budgetMicros,12000000);
 assert.throws(()=>buildBuyPlan(run,{...quote,liquidityMicros:1000000},account,reviewNow),/paper_liquidity_insufficient/);
 assert.throws(()=>buildBuyPlan(run,quote,{...account,cashMicros:1000000},reviewNow),/paper_budget_too_small/);
});
test('paper entry rejects stale or future quotes, expired proposals and conflicting identities',async()=>{
 const {run,quote}=await entryFixture();
 for(const [patch,code] of [[{fetchedAt:new Date(reviewNow-60001).toISOString()},'paper_quote_stale'],[{fetchedAt:new Date(reviewNow+1).toISOString()},'paper_quote_stale'],[{tokenId:'solana:Other'},'paper_token_mismatch'],[{poolAddress:'OtherPool'},'paper_pool_mismatch'],[{pricePicoUsd:'0'},'paper_invalid_quote'],[{pricePicoUsd:'9999999999999999999999999'},'paper_invalid_quote'],[{liquidityMicros:NaN},'paper_invalid_quote']] as const){
  assert.throws(()=>buildBuyPlan(run,{...quote,...patch},account,reviewNow),new RegExp(code));
 }
 assert.throws(()=>buildBuyPlan(run,{...quote,fetchedAt:new Date(reviewNow+1200001).toISOString()},account,reviewNow+1200001),/paper_proposal_expired/);
 const noTrade={...run,decision:{status:'no_trade' as const,reason:'not selected'}};
 assert.throws(()=>buildBuyPlan(noTrade,quote,account,reviewNow),/paper_no_proposal/);
 const invalid=structuredClone(run);invalid.candidates[0].judgment!.passed=false;
 assert.throws(()=>buildBuyPlan(invalid,quote,account,reviewNow),/paper_invalid_proposal/);
});

test('largest accepted quote remains valid after adverse slippage',async()=>{
 const {run,quote}=await entryFixture();quote.pricePicoUsd=String(10n**24n);
 const plan=buildBuyPlan(run,quote,account,reviewNow);
 assert.equal(isPaperBuyPlan(plan),true);
});

test('execution requires liquidity strictly above 5000 and accepts the reduced threshold', async()=>{
 const {run,quote}=await entryFixture();
 assert.throws(()=>buildBuyPlan(run,{...quote,liquidityMicros:5000000000},account,reviewNow),/paper_liquidity_insufficient/);
 const plan=buildBuyPlan(run,{...quote,liquidityMicros:5000000001},account,reviewNow);
 assert.equal(isPaperBuyPlan(plan),true);
 assert.equal(isPaperBuyPlan({...plan,quote:{...plan.quote,liquidityMicros:5000000000}}),false);
});

test('canonical GMGN pool identity remains consistent through evidence, quote and buy plan',async()=>{
 const {GmgnClient}=await import('../src/server/sources/gmgn/client.ts');
 const {GmgnQuoteSource}=await import('../src/server/sources/gmgn/quote.ts');
 const {run}=await entryFixture();
 const c=run.candidates[0];
 assert.equal(c.evidence!.pool.raw!.address,c.token.address);
 assert.equal(c.evidence!.pool.raw!.pool_address,'PoolA');
 assert.equal(c.token.poolAddress,'PoolA');
 const source=new GmgnQuoteSource(new GmgnClient('fixture',{sleep:async()=>{},fetcher:async()=>Response.json({code:0,data:{
   address:c.token.address,chain:'sol',biggest_pool_address:'PoolA',price:{price:'2'},liquidity:'20000'
 }})}),()=>reviewNow);
 const q=await source.collect(c.token,new AbortController().signal);
 const plan=buildBuyPlan(run,q,account,reviewNow);
 assert.equal(isPaperBuyPlan(plan),true);
 assert.equal(plan.quote.poolAddress,'PoolA');
 assert.throws(()=>buildBuyPlan(run,{...q,poolAddress:'OtherPool'},account,reviewNow),/paper_pool_mismatch/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { paperAccountMarkup,paperEntryMarkup } from '../src/client/observation/paper.ts';
import { buildBuyPlan } from '../src/server/trading/amounts.ts';
import { paperAccount,paperEntryFixture } from './fixtures/paper.ts';
import { reviewNow } from './fixtures/ai.ts';
import { isObservationRun,isObservationSnapshot } from '../src/shared/observationValidation.ts';

test('paper display separates current cash and saved preview from execution and historical balances',async()=>{
 const {run,quote}=await paperEntryFixture();const plan=buildBuyPlan(run,quote,paperAccount,reviewNow);plan.symbol='<script>bad()</script>';
 const markup=paperEntryMarkup({status:'preview',reason:'calculated',plan});
 assert.match(markup,/30/);assert.match(markup,/0.3%/);assert.match(markup,/0.5%/);assert.match(markup,/未成交/);
 assert.match(markup,/&lt;script&gt;/);assert.doesNotMatch(markup,/<script>/);
 assert.match(paperAccountMarkup(paperAccount,false),/1,000/);
 assert.match(paperAccountMarkup(paperAccount,true),/历史/);assert.doesNotMatch(paperAccountMarkup(paperAccount,true),/1,000/);
 assert.equal(paperEntryMarkup(undefined),'');
});
test('nested paper responses reject forged cost, quantity, pool identity and execution flags',async()=>{
 const {run,quote}=await paperEntryFixture();const plan=buildBuyPlan(run,quote,paperAccount,reviewNow);
 const saved={...run,paperEntry:{status:'preview' as const,reason:'calculated',plan}};
 assert.equal(isObservationRun(saved),true);
 for (const decision of [null, {}, {status:'proposed'}, {status:'proposed',reason:'reason',proposal:null}, {status:'proposed',reason:'reason'}]) {
  assert.equal(isObservationRun({...saved,decision}),false);
 }
 for(const patch of [{debitMicros:1},{quantityAtoms:'999999999999999999999999999'},{feeMicros:-1},{quote:{...quote,tokenId:'solana:Other'}},{accountVersion:NaN}]) {
  assert.equal(isObservationRun({...saved,paperEntry:{...saved.paperEntry,plan:{...plan,...patch}}}),false);
 }
 const snapshot={mode:'observation',chain:'solana',intervalSeconds:900,nextRunAt:null,running:false,judgeConfigured:true,latestRun:saved,runs:[],paperAccount};
 assert.equal(isObservationSnapshot(snapshot),true);
 assert.equal(isObservationSnapshot({...snapshot,paperAccount:{...paperAccount,autoExecution:true}}),false);
 assert.equal(isObservationSnapshot({...snapshot,paperAccount:{...paperAccount,cashMicros:-1}}),false);
 assert.equal(isObservationSnapshot({...snapshot,paperAccount:{...paperAccount,position:{tokenId:'solana:Other'}}}),false);
});

test('paper account displays net valuation, realized profit and filled intent without stale profit claims',async()=>{
 const {ObservationStore}=await import('../src/server/storage/observationStore.ts');
 const store=new ObservationStore(':memory:');try{
  const {run,quote}=await paperEntryFixture();const plan=store.paper.savePreview(run,quote,reviewNow),fill=store.paper.fill(plan.id,reviewNow);
  store.paper.exits.assess(quote,reviewNow);
  const current=paperAccountMarkup(store.paper.snapshot(),false,reviewNow);
  assert.match(current,/未实现净盈亏/);assert.match(current,/预计净退出价值/);assert.doesNotMatch(current,/估值不可用/);
  store.paper.exits.fail('timeout',reviewNow+30000);
  assert.match(paperAccountMarkup(store.paper.snapshot(),false,reviewNow+30000),/上次净退出估值（历史）/);
  const stale=paperAccountMarkup(store.paper.snapshot(),false,reviewNow+60001);assert.match(stale,/估值不可用/);assert.doesNotMatch(stale,/预计净退出价值/);
  const filled=paperEntryMarkup({status:'filled',reason:'已模拟成交',plan,fill});assert.match(filled,/已模拟成交/);assert.doesNotMatch(filled,/未成交/);
  const {decisionMarkup}=await import('../src/client/observation/decision.ts');
  assert.doesNotMatch(decisionMarkup({...run,paperEntry:{status:'filled',reason:'filled',plan,fill}}),/未计算金额、未提交订单、未产生收益/);
  store.paper.exits.sell(fill.id,{...quote,pricePicoUsd:'3000000000000'},reviewNow);
  const sold=paperAccountMarkup(store.paper.snapshot(),false,reviewNow);assert.match(sold,/已实现净盈亏/);assert.match(sold,/止盈/);
  const {paperOrdersMarkup}=await import('../src/client/observation/paper.ts');assert.match(paperOrdersMarkup(store.paper.snapshot(),false),/模拟卖出/);assert.match(paperOrdersMarkup(store.paper.snapshot(),false),/止盈/);
  assert.doesNotMatch(paperOrdersMarkup(store.paper.snapshot(),true),/模拟卖出/);
 }finally{store.close();}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import * as views from '../src/client/workspace/view.ts';
import {ObservationStore} from '../src/server/storage/observationStore.ts';
import {paperEntryFixture} from './fixtures/paper.ts';
import {reviewNow} from './fixtures/ai.ts';
import type {StrategyDetail} from '../src/shared/strategy.ts';

test('office portfolio shows net marked profit, exact quantity and safe intervention for the current position',async()=>{
 assert.equal(typeof views.officePortfolio,'function','office needs a prominent holdings panel');
 const store=new ObservationStore(':memory:');try{
  const {run,quote}=await paperEntryFixture();const plan=store.paper.savePreview(run,quote,reviewNow);store.paper.fill(plan.id,reviewNow);
  store.paper.exits.assess({...quote,pricePicoUsd:'2200000000000'},reviewNow);
  const detail={task:{id:'task-id',state:'running'},snapshot:{paperAccount:store.paper.snapshot()}} as StrategyDetail;
  const html=views.officePortfolio(detail,reviewNow);
  assert.match(html,/当前持仓/);assert.match(html,/持仓盈亏/);assert.match(html,/停止策略并退出/);
  assert.match(html,/data-stop-task="task-id"/);assert.match(html,/positive/);assert.match(html,/\+\$2\.48/);assert.match(html,/8\.25%/);assert.match(html,/报价时间/);
  const stale=views.officePortfolio(detail,reviewNow+60001);
  assert.match(stale,/报价已过期/);assert.doesNotMatch(stale,/class="position-profit positive"/);
  detail.task.state='stopping';assert.doesNotMatch(views.officePortfolio(detail,reviewNow),/data-stop-task/);
  detail.snapshot.paperAccount!.position!.symbol='<img src=x onerror=alert(1)>';
  assert.doesNotMatch(views.officePortfolio(detail,reviewNow),/<img/);
 }finally{store.close();}
});

test('office portfolio distinguishes flat cash, a losing position and unavailable valuation',async()=>{
 const store=new ObservationStore(':memory:');try{
  const detail={task:{id:'task-id',state:'running'},snapshot:{paperAccount:store.paper.snapshot()}} as StrategyDetail;
  assert.match(views.officePortfolio(detail,reviewNow),/正在寻找交易机会/);
  assert.doesNotMatch(views.officePortfolio(detail,reviewNow),/data-stop-task/);
  const {run,quote}=await paperEntryFixture();const plan=store.paper.savePreview(run,quote,reviewNow);store.paper.fill(plan.id,reviewNow);
  store.paper.exits.assess({...quote,pricePicoUsd:'1900000000000'},reviewNow);
  detail.snapshot.paperAccount=store.paper.snapshot();
  assert.match(views.officePortfolio(detail,reviewNow),/class="position-profit negative"/);
  store.paper.exits.fail('timeout',reviewNow);detail.snapshot.paperAccount=store.paper.snapshot();
  assert.match(views.officePortfolio(detail,reviewNow),/class="position-profit unpriced"/);
  assert.doesNotMatch(views.officePortfolio(detail,reviewNow),/class="position-profit negative"/);
  detail.task.state='stopped';assert.doesNotMatch(views.officePortfolio(detail,reviewNow),/data-stop-task/);
 }finally{store.close();}
});

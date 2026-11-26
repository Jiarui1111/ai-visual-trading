import test from 'node:test';
import assert from 'node:assert/strict';
import {landingView} from '../src/client/landing/view.ts';
import {workspaceView,historyView} from '../src/client/workspace/view.ts';
import {accountEquity} from '../src/shared/strategy.ts';
import {DEFAULT_EXIT_POLICY} from '../src/shared/exitPolicy.ts';
import {paperAccount} from './fixtures/paper.ts';
const task={id:'task',ownerId:'owner',amountMicros:250000000,exitPolicy:{...DEFAULT_EXIT_POLICY},state:'running' as const,createdAt:new Date().toISOString(),finishedAt:null,error:null};
test('landing describes product with preview and registration without fake live returns',()=>{
 const html=landingView(false);assert.match(html,/注册并开始/);assert.match(html,/界面预览/);assert.doesNotMatch(html,/已盈利|胜率|data-task=/);
});
test('ready workspace shows amount and explicit start; running task prevents another capital form',()=>{
 const ready=workspaceView([],null);assert.match(ready,/strategyAmount/);assert.match(ready,/开始运行/);assert.match(ready,/USD · 虚拟资金/);assert.match(ready,/待命/);
 const running=workspaceView([task],null);assert.match(running,/进入办公室/);assert.doesNotMatch(running,/id="strategyAmount"/);
 assert.match(historyView([]),/暂无运行记录/);assert.doesNotMatch(historyView([{...task,error:'<script>bad</script>'}]),/<script>/);
});
test('equity is exact cash when flat and unavailable for unpriced open positions',()=>{
 assert.equal(accountEquity(paperAccount),paperAccount.cashMicros);
 assert.equal(accountEquity({...paperAccount,position:{id:'x',tokenId:'t',symbol:'T',openedAt:new Date().toISOString(),quantityAtoms:'1',executionPricePicoUsd:'1',costMicros:10}}),null);
});

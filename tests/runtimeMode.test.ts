import test from 'node:test';import assert from 'node:assert/strict';
import {readRuntimeConfig} from '../src/server/config.ts';
test('normal startup defaults to funded settlement and legacy mode requires an explicit override',()=>{
 assert.equal(readRuntimeConfig({},'/project').fundedStrategiesEnabled,true);
 assert.equal(readRuntimeConfig({FUNDED_STRATEGIES_ENABLED:'true'},'/project').fundedStrategiesEnabled,true);
 assert.equal(readRuntimeConfig({FUNDED_STRATEGIES_ENABLED:'false'},'/project').fundedStrategiesEnabled,false);
 assert.throws(()=>readRuntimeConfig({FUNDED_STRATEGIES_ENABLED:'1'},'/project'),/FUNDED_STRATEGIES_ENABLED/);
});
import {landingView} from '../src/client/landing/view.ts';
test('public product copy describes internal settlement without claiming the active product uses virtual funds',()=>{
 const html=landingView(false);assert.match(html,/内部账本结算/);assert.doesNotMatch(html,/虚拟资金|不使用真实资产/);
});

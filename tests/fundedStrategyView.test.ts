import test from 'node:test';import assert from 'node:assert/strict';
import {workspaceView} from '../src/client/workspace/view.ts';
const assets=[{network:'ethereum' as const,symbol:'USDC' as const,decimals:6 as const,contract:'0x'+'2'.repeat(40),address:'0x'+'1'.repeat(40),availableUnits:'1000000000',ready:true}];
test('funded setup selects real funding source and discloses internal settlement',()=>{
 const html=workspaceView([],null,{assets,selected:'ethereum:USDC'});
 assert.match(html,/strategyAsset/);assert.match(html,/USDC/);assert.match(html,/内部记账/);assert.match(html,/停止/);
 assert.doesNotMatch(html,/虚拟资金|虚拟资金及其收益不能提现/);
});

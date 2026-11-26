import test from 'node:test';import assert from 'node:assert/strict';
import {workspaceView} from '../src/client/workspace/view.ts';
import {DEFAULT_EXIT_POLICY} from '../src/shared/exitPolicy.ts';
const assets=[{network:'ethereum' as const,symbol:'USDC' as const,decimals:6 as const,contract:'0x'+'2'.repeat(40),address:'0x'+'1'.repeat(40),availableUnits:'1000000000',ready:true}];
test('funded setup selects real funding source and discloses internal settlement',()=>{
 const html=workspaceView([],null,{assets,selected:'ethereum:USDC'});
 assert.match(html,/funded-asset-options/);assert.match(html,/data-funding-asset="ethereum:USDC"[^>]*aria-pressed="true"/);assert.doesNotMatch(html,/<select[^>]*strategyAsset/);assert.match(html,/USDC/);assert.match(html,/内部记账/);assert.match(html,/停止/);
 assert.doesNotMatch(html,/虚拟资金|虚拟资金及其收益不能提现/);
});
test('funded source cards keep empty balances visible but disabled',()=>{
 const html=workspaceView([],null,{assets:[...assets,{...assets[0],network:'bsc',symbol:'USDT',availableUnits:'0',ready:false,canAllocate:false}],selected:'ethereum:USDC'});
 assert.match(html,/data-funding-asset="bsc:USDT"[^>]*disabled/);assert.match(html,/0 USDT/);
});
test('funded setup lists each available balance instead of a dash before source selection',()=>{
 const html=workspaceView([],null,{assets:[...assets,{...assets[0],network:'bsc',symbol:'USDT',availableUnits:'2500000'}],selected:''});
 assert.match(html,/ETHEREUM \/ USDC/);assert.match(html,/1000 USDC/);
 assert.match(html,/BSC \/ USDT/);assert.match(html,/2\.5 USDT/);
 assert.doesNotMatch(html,/可用余额: —/);
});
test('funded setup explains when the account has no available funding assets',()=>{
 const html=workspaceView([],null,{assets:[],selected:''});
 assert.match(html,/请先充值，再开始运行/);assert.doesNotMatch(html,/可用余额: —/);
});
import {officeMetrics} from '../src/client/workspace/portfolio.ts';
import {paperAccount} from './fixtures/paper.ts';
import type {StrategyDetail} from '../src/shared/strategy.ts';
test('settled funded overview separates historical closing value from current strategy funds',()=>{
 const detail={task:{id:'task',state:'stopped',exitPolicy:{...DEFAULT_EXIT_POLICY}},snapshot:{paperAccount},fundedAccount:{kind:'funded',control:'stop',taskId:'task',funding:{network:'ethereum',symbol:'USDC',decimals:6},account:paperAccount,allocatedUnits:'1000000000',settledAt:new Date().toISOString()}} as StrategyDetail;
 const html=officeMetrics(detail);assert.match(html,/结束净值/);assert.match(html,/当前策略资金/);assert.doesNotMatch(html,/当前可用现金|虚拟资金/);
});
import {setLocale} from '../src/client/i18n/index.ts';
test('active funded workspace summary labels the original asset in every display language',()=>{
 const task={id:'task',ownerId:'owner',amountMicros:1000000000,exitPolicy:{...DEFAULT_EXIT_POLICY},state:'running' as const,createdAt:new Date().toISOString(),finishedAt:null,error:null};
 const detail={task,snapshot:{paperAccount},fundedAccount:{kind:'funded',control:'run',taskId:task.id,funding:{network:'ethereum',symbol:'USDC',decimals:6},account:paperAccount,allocatedUnits:'1000000000',settledAt:null}} as StrategyDetail;
 try{for(const locale of ['zh-Hans','zh-Hant','en']){setLocale(locale);const html=workspaceView([task],detail);assert.match(html,/USDC/);assert.doesNotMatch(html,/虚拟资金|虛擬資金|Virtual funds|virtual funds/);}}finally{setLocale('zh-Hans');}
});

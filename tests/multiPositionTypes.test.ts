import test from 'node:test';import assert from 'node:assert/strict';
import {openPositions,positionRisk} from '../src/shared/tradingAccount.ts';
import {accountEquity} from '../src/shared/strategy.ts';
import {paperAccount} from './fixtures/paper.ts';
import type {PaperPosition,PaperRiskState} from '../src/shared/paperTrading.ts';
const p:PaperPosition={id:'a',tokenId:'solana:A',symbol:'SAME',openedAt:new Date(0).toISOString(),quantityAtoms:'1',executionPricePicoUsd:'1',costMicros:50};
const risk=(id:string,credit:number,time:number)=>({status:'holding',code:null,checkedAt:new Date(time).toISOString(),assessment:{positionId:id,tokenId:id==='a'?'solana:A':'solana:B',costMicros:50,quantityAtoms:'1',quote:{fetchedAt:new Date(time).toISOString()},creditMicros:credit}} as PaperRiskState);
test('canonical arrays and legacy snapshots adapt without losing any holdings',()=>{
 assert.deepEqual(openPositions({...paperAccount,position:p}),[p]);
 const a={...paperAccount,position:undefined,positions:[p,{...p,id:'b',tokenId:'solana:B'}]};
 assert.equal(openPositions(a).length,2);
 assert.equal(positionRisk({...a,positionRisks:{a:risk('a',60,1000)}},'a')?.assessment?.creditMicros,60);
});
test('equity requires a fresh correctly matched quote for every position',()=>{
 const a={...paperAccount,position:undefined,cashMicros:900,positions:[p,{...p,id:'b',tokenId:'solana:B'}],positionRisks:{a:risk('a',60,1000),b:risk('b',55,1000)}};
 assert.equal(accountEquity(a,1000),1015);
 assert.equal(accountEquity({...a,positionRisks:{a:a.positionRisks.a}},1000),null);
 assert.equal(accountEquity(a,62000),null);
 assert.equal(accountEquity({...a,positionRisks:{...a.positionRisks,b:risk('a',55,1000)}},1000),null);
});

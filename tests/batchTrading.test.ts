import test from 'node:test';import assert from 'node:assert/strict';import {fundedFixture} from './fixtures/funded.ts';import {orderFor} from './fixtures/multi.ts';import {reviewNow} from './fixtures/ai.ts';import {FundedTradingStore} from '../src/server/funded/tradingStore.ts';import {ObservationStore} from '../src/server/storage/observationStore.ts';import {ObservationRunner} from '../src/server/observation/runner.ts';import {PaperEntryWorkflow} from '../src/server/trading/entryWorkflow.ts';import {PaperRiskMonitor} from '../src/server/trading/riskMonitor.ts';import {openPositions} from '../src/shared/tradingAccount.ts';import {readyBatch} from './fixtures/observation.ts';import {isObservationRun} from '../src/shared/observationValidation.ts';
test('every eligible new contract buys once and repeated rounds skip existing positions',async()=>{
 const f=fundedFixture();const task=f.registry.start('owner',f.input,reviewNow).task;const repo=new FundedTradingStore(f.funding,f.registry,'owner',task.id);const store=new ObservationStore(':memory:',undefined,repo);
 const orders=await Promise.all(['AAA','BBB','CCC'].map(orderFor));let round=0,chiefCalls=0;
 const quote={collect:async(token:any)=>({...orders[0].quote,tokenId:token.id})};
 const risk=new PaperRiskMonitor({store:repo,quotes:quote,autoExecution:true,now:()=>reviewNow,logger:{log:()=>{}}});
 const runner=new ObservationRunner({store,batchTrading:true,now:()=>reviewNow,logger:{log:()=>{}},source:{collect:async()=>readyBatch(orders.slice(0,++round===1?2:3).map(o=>o.run.candidates[0].token))},
 judge:{configured:true,evaluate:async token=>orders.find(o=>o.quote.tokenId===token.id)!.run.candidates[0].judgment!},chainJudge:{configured:true,evaluate:async c=>orders.find(o=>o.quote.tokenId===c.token.id)!.run.candidates[0].chainJudgment!},
 evidence:{collect:async token=>orders.find(o=>o.quote.tokenId===token.id)!.run.candidates[0].evidence!},
 picker:{configured:true,pick:async candidates=>{chiefCalls++;assert.equal(candidates.length,1);const o=orders.find(o=>o.quote.tokenId===candidates[0].token.id)!;if(o.run.decision.status!=='proposed')throw Error();return o.run.decision.judgment;}},
 paperEntry:new PaperEntryWorkflow(repo,quote,()=>reviewNow),riskMonitor:risk});
 try{risk.start();await runner.runOnce();assert.equal(openPositions(repo.snapshot()).length,2,JSON.stringify({results:store.latest()?.candidateResults,error:store.latest()?.error}));assert.equal(repo.snapshot().cashMicros,940900000);assert.equal(isObservationRun(store.latest()),true);
 await runner.runOnce();assert.equal(openPositions(repo.snapshot()).length,3);assert.equal(chiefCalls,3);assert.equal(store.latest()!.candidateResults!.filter(r=>r.status==='skipped').length,2);assert.ok(store.latest()!.candidateResults!.filter(r=>r.status==='skipped').every(r=>!!r.positionId));assert.equal(isObservationRun(store.latest()),true);
 }finally{await runner.stop();await risk.stop();store.close();f.funding.close();}
});

test('one candidate-local evidence failure does not suppress another healthy buy',async()=>{
 const f=fundedFixture();const task=f.registry.start('owner',f.input,reviewNow).task,repo=new FundedTradingStore(f.funding,f.registry,'owner',task.id),store=new ObservationStore(':memory:',undefined,repo);const orders=await Promise.all(['AAA','BBB'].map(orderFor));
 const quotes={collect:async(token:import('../src/shared/observation.ts').ObservedToken)=>({...orders[0].quote,tokenId:token.id})};
 const risk=new PaperRiskMonitor({store:repo,quotes,autoExecution:true,now:()=>reviewNow,logger:{log:()=>{}}});
 const runner=new ObservationRunner({store,batchTrading:true,now:()=>reviewNow,logger:{log:()=>{}},source:{collect:async()=>readyBatch(orders.map(o=>o.run.candidates[0].token))},
 evidence:{collect:async token=>{const e=structuredClone(orders.find(o=>o.quote.tokenId===token.id)!.run.candidates[0].evidence!);if(token.address==='AAA')e.info={...e.info,state:'failed',raw:null,errorCode:'invalid_payload'};return e;}},
 judge:{configured:true,evaluate:async token=>orders.find(o=>o.quote.tokenId===token.id)!.run.candidates[0].judgment!},chainJudge:{configured:true,evaluate:async c=>orders.find(o=>o.quote.tokenId===c.token.id)!.run.candidates[0].chainJudgment!},picker:{configured:true,pick:async c=>{const d=orders.find(o=>o.quote.tokenId===c[0].token.id)!.run.decision;if(d.status!=='proposed')throw Error();return d.judgment;}},
 paperEntry:new PaperEntryWorkflow(repo,quotes,()=>reviewNow),riskMonitor:risk});
 try{risk.start();await runner.runOnce();assert.deepEqual(openPositions(repo.snapshot()).map(p=>p.tokenId),['solana:BBB']);assert.equal(store.latest()!.candidateResults![0].status,'failed');assert.equal(store.latest()!.candidateResults![1].status,'filled');assert.equal(isObservationRun(store.latest()),true);}
 finally{await runner.stop();await risk.stop();store.close();f.funding.close();}
});

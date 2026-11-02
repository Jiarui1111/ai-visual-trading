import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ObservationStore} from '../src/server/storage/observationStore.ts';
import {PaperRiskMonitor} from '../src/server/trading/riskMonitor.ts';
import {paperEntryFixture} from './fixtures/paper.ts';
import {reviewNow} from './fixtures/ai.ts';
import {isPaperSale} from '../src/shared/paperExitValidation.ts';
const logger={log(){}};
test('task capital initializes once and survives restart independently of defaults',()=>{
 const dir=mkdtempSync(join(tmpdir(),'strategy-capital-'));const path=join(dir,'office.sqlite');
 let store=new ObservationStore(path,250000000);
 try{assert.equal(store.paper.snapshot().cashMicros,250000000);store.close();store=new ObservationStore(path,999000000);assert.equal(store.paper.snapshot().initialCashMicros,250000000);}finally{store.close();rmSync(dir,{recursive:true,force:true});}
});
test('manual stop rejects new entry and liquidates only using a validated quote with fees',async()=>{
 const store=new ObservationStore(':memory:');const {run,quote}=await paperEntryFixture();
 store.paper.fill(store.paper.savePreview(run,quote,reviewNow).id,reviewNow);
 let broken=true;
 const monitor=new PaperRiskMonitor({store:store.paper,quotes:{collect:async()=>broken?{...quote,fetchedAt:new Date(reviewNow-70000).toISOString()}:quote},autoExecution:true,now:()=>reviewNow,logger});
 try{
  monitor.start();await new Promise(r=>setImmediate(r));monitor.requestExit();
  assert.equal(monitor.enter(run,new AbortController().signal),null);
  await monitor.checkOnce();assert.ok(store.paper.snapshot().position);
  broken=false;await monitor.checkOnce();const account=store.paper.snapshot();assert.equal(account.position,null);assert.equal(account.sales?.[0].reason,'manual_stop');assert.equal(isPaperSale(account.sales?.[0]),true);assert.ok(account.sales![0].feeMicros>0);
 }finally{await monitor.stop();store.close();}
});

test('account response validation accepts task capital and still rejects inconsistent ledger totals',async()=>{
 const {isPaperAccount}=await import('../src/shared/paperTradingValidation.ts');const store=new ObservationStore(':memory:',500000000);
 try{const snapshot=store.paper.snapshot();assert.equal(isPaperAccount(snapshot),true);assert.equal(isPaperAccount({...snapshot,cashMicros:1000000000}),false);assert.equal(isPaperAccount({...snapshot,initialCashMicros:0,cashMicros:0}),false);}finally{store.close();}
});

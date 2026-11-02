import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {ObservationStore} from '../src/server/storage/observationStore.ts';
import {paperEntryFixture} from './fixtures/paper.ts';
import {reviewNow} from './fixtures/ai.ts';
import {isPaperAccount} from '../src/shared/paperTradingValidation.ts';

test('database cash ledger exposes one debit and one credit, survives restart and stays task-local',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'cash-ledger-')),path=join(dir,'office.sqlite');
 let store=new ObservationStore(path);
 try{
  const initial=store.paper.snapshot();assert.equal(initial.ledger?.length,1);assert.equal(initial.ledger![0].deltaMicros,1000000000);
  const {run,quote}=await paperEntryFixture();const plan=store.paper.savePreview(run,quote,reviewNow);
  const buy=store.paper.fill(plan.id,reviewNow);assert.equal(store.paper.snapshot().cashMicros,initial.cashMicros-buy.debitMicros);
  const sellQuote={...quote,pricePicoUsd:'3000000000000'};const sale=store.paper.exits.sell(buy.id,sellQuote,reviewNow);
  store.paper.fill(plan.id,reviewNow+999999);store.paper.exits.sell(buy.id,sellQuote,reviewNow+999999);
  const snapshot=store.paper.snapshot();assert.equal(snapshot.ledger!.length,3);assert.equal(snapshot.cashMicros,initial.cashMicros-buy.debitMicros+sale.creditMicros);
  assert.deepEqual(snapshot.ledger!.map(e=>[e.kind,e.deltaMicros,e.balanceAfterMicros]),[['sell',sale.creditMicros,sale.cashAfterMicros],['buy',-buy.debitMicros,buy.cashAfterMicros],['deposit',initial.cashMicros,initial.cashMicros]]);
  assert.equal(snapshot.ledger![0].createdAt,sale.createdAt);assert.equal(snapshot.ledger![1].feeMicros,buy.feeMicros);assert.equal(isPaperAccount(snapshot),true);
  store.close();store=new ObservationStore(path);assert.deepEqual(store.paper.snapshot(),snapshot);
  const separate=new ObservationStore(':memory:',250000000);try{assert.equal(separate.paper.snapshot().cashMicros,250000000);assert.equal(separate.paper.snapshot().ledger!.length,1);}finally{separate.close();}
 }finally{store.close();await rm(dir,{recursive:true,force:true});}
});

test('client rejects altered ledger amounts, duplicate rows and a mismatched closing balance',()=>{
 const store=new ObservationStore(':memory:');try{
  const s=store.paper.snapshot();assert.equal(isPaperAccount(s),true);assert.ok(s.ledger);
  for(const ledger of [[{...s.ledger![0],deltaMicros:-1}], [...s.ledger!,...s.ledger!], [{...s.ledger![0],balanceAfterMicros:1}], [{...s.ledger![0],feeMicros:1}], [{...s.ledger![0],kind:'transfer'}]])assert.equal(isPaperAccount({...s,ledger}),false);
 }finally{store.close();}
});

test('historical balance corruption blocks snapshots even when current cash still equals total deltas',()=>{
 const db=new DatabaseSync(':memory:');
 // Use the same store primitive as the runtime while retaining DB access for fault injection.
 return import('../src/server/storage/paperAccountStore.ts').then(({PaperAccountStore})=>{
  try{const paper=new PaperAccountStore(db);db.exec("UPDATE paper_ledger SET balance_after_micros=1 WHERE id='initial-deposit'");assert.throws(()=>paper.snapshot(),/paper_ledger_inconsistent/);}finally{db.close();}
 });
});

test('a bounded ledger window never substitutes for the complete cash balance',async()=>{
 const store=new ObservationStore(':memory:');try{
  const {run,quote}=await paperEntryFixture();
  for(let i=0;i<27;i++){
   const next=structuredClone(run);next.id=`cash-run-${i}`;next.decision.proposal.id=`cash-proposal-${i}`;
   const buy=store.paper.fill(store.paper.savePreview(next,quote,reviewNow).id,reviewNow);
   store.paper.exits.sell(buy.id,{...quote,pricePicoUsd:'2100000000000'},reviewNow,true);
  }
  const s=store.paper.snapshot();assert.equal(s.ledger!.length,50);assert.equal(s.ledger!.some(e=>e.kind==='deposit'),false);assert.equal(isPaperAccount(s),true);
  assert.equal(s.cashMicros,s.initialCashMicros+s.realizedPnlMicros!);
  assert.notEqual(s.ledger!.reduce((sum,e)=>sum+e.deltaMicros,0),s.cashMicros);
 }finally{store.close();}
});

import assert from 'node:assert/strict';
import {ObservationStore} from '../../src/server/storage/observationStore.ts';
import {paperEntryFixture} from '../fixtures/paper.ts';
import {reviewNow} from '../fixtures/ai.ts';
import type {PaperAccountSnapshot} from '../../src/shared/paperTrading.ts';

/** Fixtures replace only isolated HTTP responses; no user's database is modified. */
export async function verifyPortfolio(
 send:(method:string,params?:Record<string,unknown>)=>Promise<any>,
 evaluate:(script:string)=>Promise<any>,wait:(script:string)=>Promise<void>,shot:(name:string)=>Promise<void>,
 setAccount:(account:PaperAccountSnapshot|null)=>void,failReads:(failed:boolean)=>void,
){
 const store=new ObservationStore(':memory:');
 try{
  const {run,quote}=await paperEntryFixture();const plan=store.paper.savePreview(run,quote,reviewNow);const fill=store.paper.fill(plan.id,reviewNow);
  store.paper.exits.assess({...quote,pricePicoUsd:'2200000000000'},reviewNow);
  const snapshot=()=>{const a=store.paper.snapshot();if(a.risk?.assessment){const time=new Date().toISOString();a.risk.checkedAt=time;a.risk.assessment.checkedAt=time;a.risk.assessment.quote.fetchedAt=time;}return a;};
  setAccount(snapshot());await evaluate('document.getElementById("refreshObservation").click()');await wait('document.querySelector(".position-profit.positive")');
  for(const width of [1440,390,320]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:width<500?844:1100,deviceScaleFactor:1,mobile:width<500});
   await evaluate('window.scrollTo(0,0)');assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'position overflow '+width);
   assert.ok(await evaluate('Boolean(document.querySelector(".position-exit[data-stop-task]"))'));
   await shot('office-position-'+width);
  }
  await evaluate('document.querySelector(".position-exit").click()');await wait('document.getElementById("strategyStopDialog").open');
  await evaluate('document.getElementById("cancelStrategyStop").click()');await wait('!document.getElementById("strategyStopDialog").open');
  // Selecting an earlier scan must not replace current holdings with historical data.
  await evaluate('document.getElementById("runSelect").value=document.getElementById("runSelect").options[1].value;document.getElementById("runSelect").dispatchEvent(new Event("change",{bubbles:true}))');
  await wait('!document.querySelector(".paper-ledger")');assert.ok(await evaluate('Boolean(document.querySelector(".position-profit.positive"))'));
  await evaluate('document.getElementById("runSelect").value="";document.getElementById("runSelect").dispatchEvent(new Event("change",{bubbles:true}))');await wait('document.querySelector(".paper-ledger")');
  store.paper.exits.assess({...quote,pricePicoUsd:'1900000000000'},reviewNow);setAccount(snapshot());
  await evaluate('document.getElementById("refreshObservation").click()');await wait('document.querySelector(".position-profit.negative")');
  await shot('office-position-loss-mobile');
  // If polling fails, an expired last-successful quote must stop showing live P&L.
  await evaluate('window.__portfolioClock=Date.now;Date.now=()=>window.__portfolioClock()+120000');failReads(true);
  await evaluate('document.getElementById("refreshObservation").click()');await wait('document.querySelector(".ws-error")');
  assert.equal(await evaluate('document.querySelector(".position-profit strong").textContent'),'—','failed poll kept expired profit visible');
  await evaluate('Date.now=window.__portfolioClock;delete window.__portfolioClock');failReads(false);
  const stale=snapshot();stale.risk!.assessment!.quote.fetchedAt=new Date(Date.now()-120000).toISOString();stale.risk!.assessment!.checkedAt=stale.risk!.assessment!.quote.fetchedAt;setAccount(stale);
  await evaluate('document.getElementById("refreshObservation").click()');await wait('document.querySelector(".position-quote-warning")?.textContent.includes("报价已过期")');
  assert.equal(await evaluate('document.querySelector(".position-profit strong").textContent'),'—');
  store.paper.exits.sell(fill.id,{...quote,pricePicoUsd:'3000000000000'},reviewNow);setAccount(snapshot());
  await evaluate('document.getElementById("refreshObservation").click()');await wait('document.querySelector(".live-trades-list .sell")');
  assert.equal(await evaluate('document.querySelectorAll(".live-trades-list .order-row").length'),2);
  assert.equal(await evaluate('Boolean(document.querySelector(".position-exit"))'),false);
  await shot('office-position-closed-mobile');
 }finally{failReads(false);await evaluate('if(window.__portfolioClock){Date.now=window.__portfolioClock;delete window.__portfolioClock}');setAccount(null);store.close();}
 await evaluate('document.getElementById("refreshObservation").click()');await wait('!document.querySelector(".live-trades-list .order-row")');
 console.log('PASS portfolio: fresh profit/loss, stale quote, current holdings across scan history, exit confirmation, buy/sell records and 320/390/1440px layout.');
}

import {openPositions} from '../../src/shared/tradingAccount.ts';
import {orderFor} from '../fixtures/multi.ts';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';import {join,resolve} from 'node:path';import {tmpdir} from 'node:os';
import {createApplicationServer} from '../../src/server/index.ts';
import {FundingStore} from '../../src/server/funding/store.ts';import {FundingService} from '../../src/server/funding/service.ts';
import {IdentityStore} from '../../src/server/identity/store.ts';import {AccountApplication} from '../../src/server/identity/application.ts';import {readIdentityConfig} from '../../src/server/identity/config.ts';
import {FundedStrategyStore} from '../../src/server/funded/strategyStore.ts';import {FundedTradingStore} from '../../src/server/funded/tradingStore.ts';import {StrategyService} from '../../src/server/strategy/service.ts';import {createFundedRuntimeFactory} from '../../src/server/funded/runtime.ts';import {PaperRiskMonitor} from '../../src/server/trading/riskMonitor.ts';
import {paperEntryFixture} from '../fixtures/paper.ts';import {reviewNow} from '../fixtures/ai.ts';
type Send=(method:string,params?:Record<string,unknown>)=>Promise<any>;
export async function verifyFundedStrategy(send:Send,evaluate:(script:string)=>Promise<any>,wait:(script:string)=>Promise<void>,shot:(name:string)=>Promise<void>){
 const directory=mkdtempSync(join(tmpdir(),'funded-browser-')),funding=new FundingStore(':memory:');let code='';
 const account=new AccountApplication(new IdentityStore(':memory:','f'.repeat(64)),readIdentityConfig({},8000),async c=>{code=c.code;});
 const receiver='0x'+'7'.repeat(40),contract='0x'+'8'.repeat(40);funding.asset('ethereum',{symbol:'USDC',contract,decimals:6});
 let depositReady=true;
 class ReadyFunding extends FundingService {override view(owner:string){const v=funding.view(owner,['ethereum:USDC']);return {...v,strategyMode:'funded' as const,assets:v.assets.map(a=>({...a,canAllocate:Boolean(a.contract&&funding.binding(owner,a.network)),ready:a.ready&&depositReady,address:depositReady?a.address:null}))};}}
 const deposits=new ReadyFunding(funding,{networks:[{id:'ethereum',rpcUrl:'https://rpc.example',confirmations:12,assets:[{symbol:'USDC',contract,decimals:6}],receivers:[]}]},async method=>method==='eth_chainId'?'0x1':method==='eth_blockNumber'?'0x64':[]);
 deposits.addressPool.import('ethereum',[receiver],'browser-fixture',Date.now());
 const registry=new FundedStrategyStore(funding);
 const fixture=await paperEntryFixture(),offset=Date.now()-reviewNow;
 const rebase=<T>(v:T):T=>JSON.parse(JSON.stringify(v,(_key,value)=>typeof value==='string'&&/^\d{4}-\d\d-\d\dT/.test(value)?new Date(Date.parse(value)+offset).toISOString():value));
 const run=rebase(fixture.run),quote=rebase(fixture.quote);
 const runtime=createFundedRuntimeFactory(directory,funding,registry,{source:{collect:async()=>({tokens:[],reports:[{source:'GMGN',timeframe:'1h',state:'ready',candidateCount:0,completedAt:new Date().toISOString(),errorCode:null}]})},judge:{configured:false,evaluate:async()=>{throw Error('unused');}},quotes:{collect:async token=>({...quote,tokenId:token.id,fetchedAt:new Date().toISOString()})},intervalMs:60000});
 const service=new StrategyService(registry,task=>{try{return runtime(task);}catch(error){console.log('Funded runtime fixture failure',error);throw error;}});
 const server=createApplicationServer(resolve('dist/public'),undefined,account,service,deposits);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const address=server.address();assert.ok(address&&typeof address!=='string');const origin=`http://127.0.0.1:${address.port}`;account.config.origin=origin;service.run();
 try{
  await send('Fetch.disable');await send('Page.navigate',{url:origin+'/workspace'});await wait('document.querySelector("[data-auth=register]")');await evaluate('document.querySelector("[data-auth=register]").click()');await wait('document.getElementById("accountEmail") && !document.getElementById("accountEmail").disabled');
  await evaluate('document.getElementById("accountEmail").value="funded-browser@example.com";document.getElementById("accountEmail").dispatchEvent(new Event("input",{bubbles:true}));document.querySelector("[data-form=email]").requestSubmit()');await wait('document.getElementById("accountCode") && !document.getElementById("accountCode").disabled');
  await evaluate(`document.getElementById('accountCode').value=${JSON.stringify(code)};document.getElementById('accountCode').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-form=verify]').requestSubmit()`);await wait('document.querySelector("[data-funding-asset=\\\"ethereum:USDC\\\"]")');
  assert.equal(await evaluate('document.querySelector("#strategyForm button[type=submit]").disabled'),true);
  await evaluate('document.getElementById("accountOpen").click()');await wait('document.querySelector("#accountContent [data-view=deposit]")');await evaluate('document.querySelector("#accountContent [data-view=deposit]").click();document.querySelector("[data-funding-symbol=USDC]").click()');await wait('document.querySelector("[data-allocate-funding]")');await evaluate('document.querySelector("[data-allocate-funding]").click()');await wait('document.querySelector(".funding-address")');assert.equal(await evaluate('document.querySelector(".funding-address").textContent'),receiver);
  const owner=await evaluate('(async()=> (await (await fetch("/api/account/session")).json()).user.id)()');funding.credit(owner,{id:'funded-browser-credit',network:'ethereum',symbol:'USDC',contract,receiver,transactionHash:'0x'+'9'.repeat(64),units:'1000000000'});
  depositReady=false;await evaluate('document.getElementById("accountClose").click()');await send('Page.navigate',{url:origin+'/workspace'});await wait('document.querySelector("[data-funding-asset=\\\"ethereum:USDC\\\"]")?.getAttribute("aria-pressed")==="true"');
  for(const width of [320,390,1440]){await send('Emulation.setDeviceMetricsOverride',{width,height:width<500?844:1100,deviceScaleFactor:1,mobile:width<500});assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));await shot('funded-setup-'+width);}
  await evaluate('document.getElementById("strategyAmount").value="1500";document.getElementById("strategyAmount").dispatchEvent(new Event("input",{bubbles:true}))');assert.equal(await evaluate('document.querySelector("#strategyForm button[type=submit]").disabled'),true);assert.ok(await evaluate('document.getElementById("fundedStartReason").textContent.includes("余额不足")'));
  await evaluate('document.getElementById("strategyAmount").value="1000";document.getElementById("strategyAmount").dispatchEvent(new Event("input",{bubbles:true}));document.getElementById("strategyForm").requestSubmit()');await wait('document.getElementById("taskPortfolio")');
  const task=registry.unfinished()[0];assert.ok(task);assert.equal(funding.balance(owner,'ethereum','USDC'),'0');
  const trades=new FundedTradingStore(funding,registry,owner,task.id);const plan=trades.savePreview(run,{...quote,fetchedAt:new Date().toISOString()},Date.now());trades.fill(plan.id,Date.now());
  const secondFixture=await orderFor('BrowserSecondToken');const secondRun=rebase(secondFixture.run),secondQuote=rebase(secondFixture.quote);
  const secondPlan=trades.savePreview(secondRun,{...secondQuote,fetchedAt:new Date().toISOString()},Date.now());trades.fill(secondPlan.id,Date.now(),secondRun);

  await evaluate('document.getElementById("refreshObservation").click()');await wait('document.querySelectorAll(".position-card").length===2');
  for(const width of [320,390,1440]){await send('Emulation.setDeviceMetricsOverride',{width,height:width<500?844:1100,deviceScaleFactor:1,mobile:width<500});assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));await shot('funded-position-'+width);}
  for(const locale of ['ar','en','zh-Hant','zh-Hans']){
   await evaluate('document.getElementById("languageOpen").click()');await wait('document.getElementById("languageDialog").open');await evaluate(`document.querySelector('[data-locale="${locale}"]').click()`);await wait(`document.documentElement.lang===${JSON.stringify(locale)}`);
   await send('Emulation.setDeviceMetricsOverride',{width:320,height:844,deviceScaleFactor:1,mobile:true});assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),locale+' funded overflow');
  }
  assert.equal(await evaluate('document.getElementById("taskPortfolio").innerText.includes("虚拟资金")'),false);
  await evaluate('document.querySelector("#desktopNavigation a").click()');await wait('document.querySelector(".strategy-summary")?.innerText.includes("USDC")');
  assert.equal(await evaluate('document.getElementById("productApp").innerText.includes("虚拟资金")'),false);assert.ok(await evaluate('document.getElementById("productApp").innerText.includes("USDC")'));
  await evaluate('document.querySelector("[data-open-task]").click()');await wait('document.querySelector(".position-sell")');

  await evaluate('document.querySelector(".position-sell").click()');await wait('document.getElementById("strategySellDialog").open');
  const previous=openPositions(trades.snapshot()).find(p=>p.tokenId===quote.tokenId)!;trades.exits.sell(previous.id,{...quote,pricePicoUsd:'3000000000000',fetchedAt:new Date().toISOString()},Date.now());
  const replacementRun=structuredClone(run);replacementRun.id='browser-replacement-run';if(replacementRun.decision.status!=='proposed')throw Error('fixture');replacementRun.decision.proposal.id='browser-replacement-proposal';
  const replacementPlan=trades.savePreview(replacementRun,{...quote,fetchedAt:new Date().toISOString()},Date.now()),replacement=trades.fill(replacementPlan.id,Date.now());
  await evaluate('document.getElementById("refreshObservation").click()');await wait(`Boolean(document.querySelector('[data-sell-position="'+${JSON.stringify(replacement.id)}+'"]'))`);
  await evaluate('document.getElementById("confirmStrategySell").click()');await wait('document.querySelector(".ws-error")?.textContent.includes("持仓已变化")');
  assert.ok(openPositions(trades.snapshot()).some(p=>p.id===replacement.id));assert.equal(registry.get(owner,task.id).control,'run');
  await evaluate(`document.querySelector('[data-sell-position="${replacement.id}"]').click();document.getElementById("confirmStrategySell").click()`);await wait(`document.querySelector('[data-sell-position="${replacement.id}"]')?.disabled`);
  assert.equal(registry.get(owner,task.id).control,'run');assert.deepEqual(registry.pendingSells(owner,task.id),[replacement.id]);
  const risk=new PaperRiskMonitor({store:trades,autoExecution:true,quotes:{collect:async token=>({...quote,tokenId:token.id,fetchedAt:new Date().toISOString()})}});await risk.checkOnce();await risk.stop();
  await evaluate('document.getElementById("refreshObservation").click()');await wait('document.querySelector(".live-trades-list .sell")');assert.equal(registry.get(owner,task.id).control,'run');
  assert.equal(openPositions(trades.snapshot()).length,1);
  await evaluate('document.querySelector("#taskOfficeActions [data-stop-task]").click();document.getElementById("confirmStrategyStop").click()');await wait('document.getElementById("taskOfficeStatus")?.textContent.includes("已停止")');assert.equal(funding.balance(owner,'ethereum','USDC'),String(trades.snapshot().cashMicros));
  await shot('funded-settlement');console.log('PASS funded browser: address assignment, real wallet allocation, exact internal buy/sell, two concurrent contracts, targeted exit without selling the other, full settlement, insufficient balance and mobile layouts.');
 }catch(error){await shot('funded-failure');console.log('Funded browser DOM:',await evaluate('document.getElementById("productApp").innerText'));throw error;}finally{await new Promise<void>(r=>server.close(()=>r()));await service.close();await deposits.stop();funding.close();account.close();rmSync(directory,{recursive:true,force:true});}
}

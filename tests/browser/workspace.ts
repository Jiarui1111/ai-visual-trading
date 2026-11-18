import {verifyFundedStrategy} from './fundedStrategy.ts';
import {verifyPortfolio} from './portfolio.ts';
import type {PaperAccountSnapshot} from '../../src/shared/paperTrading.ts';
import {verifyWithdrawals} from './withdrawals.ts';
import {WithdrawalService} from '../../src/server/withdrawals/service.ts';
import type {WithdrawalConfig} from '../../src/server/withdrawals/config.ts';
import {verifyFunding} from './funding.ts';
import {FundingStore} from '../../src/server/funding/store.ts';
import {FundingService} from '../../src/server/funding/service.ts';
import type {FundingConfig} from '../../src/shared/funding/types.ts';
/** Isolated browser regression suite. No .env, user databases or live market requests. */
import assert from 'node:assert/strict';
import {verifyLanguages,verifyPublicLanguages,verifyOfficeLanguages} from './languages.ts';
import {spawn} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync,existsSync,rmSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createApplicationServer} from '../../src/server/index.ts';
import {AccountApplication} from '../../src/server/identity/application.ts';
import {IdentityStore} from '../../src/server/identity/store.ts';
import {readIdentityConfig} from '../../src/server/identity/config.ts';
import {StrategyStore} from '../../src/server/strategy/store.ts';
import {StrategyService} from '../../src/server/strategy/service.ts';
import {createStrategyRuntimeFactory} from '../../src/server/strategy/runtime.ts';
import {GoogleProvider} from '../../src/server/identity/googleProvider.ts';
const directory=mkdtempSync(join(tmpdir(),'workspace-browser-suite-'));
const artifacts=resolve(process.env.WORKSPACE_ARTIFACT_DIRECTORY??join(tmpdir(),'ai-workspace-verification'));mkdirSync(artifacts,{recursive:true});
let scans=0;let code='';
const config=readIdentityConfig({GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'test-only'},18000);
const provider=new GoogleProvider(config.google!);
const account=new AccountApplication(new IdentityStore(':memory:','a'.repeat(64)),config,async c=>{code=c.code;},Date.now,{authorizationUrl:(...args)=>provider.authorizationUrl(...args),exchange:async()=>({subject:'browser-google-identity',email:'google-browser@gmail.com'})});
const store=new StrategyStore(join(directory,'strategies.sqlite'));
const strategies=new StrategyService(store,createStrategyRuntimeFactory(directory,{source:{collect:async()=>{scans++;return {tokens:[],reports:[{source:'GMGN',timeframe:'1h',state:'ready',candidateCount:0,completedAt:new Date().toISOString(),errorCode:null}]};}},judge:{configured:false,evaluate:async()=>{throw Error('unused');}},quotes:{collect:async()=>{throw Error('unused');}},intervalMs:60000}));
const fundingConfig:FundingConfig={networks:[]};const fundingStore=new FundingStore(':memory:');let fundingHeight=100;
const receive='0x'+'1'.repeat(40),assetContract='0x'+'2'.repeat(40),fundingHash='0x'+'a'.repeat(64),fundingBlock='0x'+'b'.repeat(64);
const fundingLog={transactionHash:fundingHash,blockNumber:'0x65',blockHash:fundingBlock,logIndex:'0x0',address:assetContract,topics:['0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef','0x'+'0'.repeat(64),'0x'+receive.slice(2).padStart(64,'0')],data:'0x'+(1234567n).toString(16).padStart(64,'0')};
const funding=new FundingService(fundingStore,fundingConfig,async method=>{switch(method){case 'eth_chainId':return '0x1';case 'eth_call':return '0x6';case 'eth_getCode':return '0x1234';case 'eth_blockNumber':return '0x'+fundingHeight.toString(16);case 'eth_getLogs':return [fundingLog];case 'eth_getTransactionReceipt':return {...fundingLog,status:'0x1',logs:[fundingLog]};case 'eth_getBlockByNumber':return {hash:fundingBlock};default:throw Error(method);}});
let payoutReady=false;let withdrawalCode='';const withdrawalConfig:WithdrawalConfig={enabled:true,admins:[],policies:[{network:'ethereum',symbol:'USDC',contract:assetContract,decimals:6,feeUnits:'10000',minUnits:'1',maxUnits:'1000000',senders:['0x'+'4'.repeat(40)]}]};
const withdrawals=new WithdrawalService(fundingStore,funding,fundingConfig,withdrawalConfig,async(_email,m)=>{withdrawalCode=m.code;},async(method)=>{
 const hash='0x'+'c'.repeat(64),blockHash='0x'+'d'.repeat(64);const log={transactionHash:hash,blockHash,blockNumber:'0x79',logIndex:'0x0',address:assetContract,topics:[fundingLog.topics[0],'0x'+('4'.repeat(40)).padStart(64,'0'),'0x'+('3'.repeat(40)).padStart(64,'0')],data:'0x'+(100000n).toString(16).padStart(64,'0')};
 switch(method){case 'eth_chainId':return '0x1';case 'eth_blockNumber':return payoutReady?'0xc8':'0x78';case 'eth_getTransactionReceipt':return {...log,status:'0x1',logs:[log]};case 'eth_getBlockByNumber':return {hash:blockHash};default:throw Error(method);}});
const server=createApplicationServer(resolve('dist/public'),undefined,account,strategies,funding,withdrawals);
const chromePath=process.env.CHROME_PATH??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if(!existsSync(chromePath))throw Error('Set CHROME_PATH to a Chrome/Chromium executable.');
await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const address=server.address();assert.ok(address&&typeof address!=='string');const origin=`http://127.0.0.1:${address.port}`;config.origin=origin;strategies.run();
const profile=join(directory,'chrome');const chrome=spawn(chromePath,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
let ws:WebSocket|undefined;
try{
 for(let i=0;i<100&&!existsSync(join(profile,'DevToolsActivePort'));i++)await delay(100);
 const port=readFileSync(join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];
 const target=await(await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'})).json();
 ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise<void>(r=>ws!.addEventListener('open',()=>r(),{once:true}));
 let portfolioAccount:PaperAccountSnapshot|null=null;let portfolioOwner='';let failPortfolioReads=false;
 let next=0,reads=0,held:string|null=null,failStart=false,failDetail=false,holdStart=false,heldStart:string|null=null,heldPayload:any=null;const startKeys:string[]=[],pending=new Map<number,{resolve:(v:any)=>void;reject:(e:unknown)=>void}>(),errors:unknown[]=[];
 const send=(method:string,params:Record<string,unknown>={})=>new Promise<any>((resolve,reject)=>{const id=++next;pending.set(id,{resolve,reject});ws!.send(JSON.stringify({id,method,params}));});
 ws.addEventListener('message',event=>{
  const m=JSON.parse(String(event.data));if(m.id){const p=pending.get(m.id);pending.delete(m.id);if(m.error)p?.reject(m.error);else p?.resolve(m.result);}
  else if(m.method==='Runtime.exceptionThrown')errors.push(m.params);
  else if(m.method==='Fetch.requestPaused'){
   const request=m.params.request,id=m.params.requestId,url=new URL(request.url);
   if(url.pathname==='/api/account/session'&&++reads===2){held=id;return;}
   if(failPortfolioReads&&request.method==='GET'&&url.pathname.startsWith('/api/strategy/')){
    void send('Fetch.fulfillRequest',{requestId:id,responseCode:503,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify({error:'strategy_unavailable'})).toString('base64')});return;
   }
   if(url.pathname==='/api/strategy/tasks'&&request.method==='POST'){
    startKeys.push(JSON.parse(request.postData).idempotencyKey);
    if(holdStart){holdStart=false;heldStart=id;heldPayload=JSON.parse(request.postData);return;}
    if(failStart){failStart=false;void send('Fetch.fulfillRequest',{requestId:id,responseCode:503,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify({error:'strategy_unavailable'})).toString('base64')});return;}
   }
   if(failDetail&&request.method==='GET'&&/^\/api\/strategy\/tasks\/[a-f0-9-]{36}$/.test(url.pathname)){void send('Fetch.fulfillRequest',{requestId:id,responseCode:503,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify({error:'strategy_unavailable'})).toString('base64')});return;}
   if(portfolioAccount&&request.method==='GET'&&/^\/api\/strategy\/tasks\/[a-f0-9-]{36}$/.test(url.pathname)){
    const payload=strategies.detail(portfolioOwner,url.pathname.split('/').at(-1)!);payload.snapshot.paperAccount=portfolioAccount;
    void send('Fetch.fulfillRequest',{requestId:id,responseCode:200,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify(payload)).toString('base64')});return;
   }
   if(url.origin==='https://accounts.google.com'){
    void send('Fetch.fulfillRequest',{requestId:id,responseCode:302,responseHeaders:[{name:'Location',value:origin+'/api/account/google/callback?state='+url.searchParams.get('state')+'&code=isolated-code'}]});return;
   }
   void send('Fetch.continueRequest',{requestId:id});
  }
 });
 async function evaluate(expression:string){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;}
 async function wait(expression:string){for(let i=0;i<120;i++){try{if(await evaluate(expression))return;}catch{}await delay(75);}throw Error('Timeout: '+expression);}
 async function shot(name:string){await delay(250);const r=await send('Page.captureScreenshot',{format:'png'});writeFileSync(join(artifacts,name+'.png'),Buffer.from(r.data,'base64'));}
 async function viewport(width:number){await send('Emulation.setDeviceMetricsOverride',{width,height:width<500?844:1100,deviceScaleFactor:1,mobile:width<500});}
 await send('Runtime.enable');await send('Page.enable');await send('Page.addScriptToEvaluateOnNewDocument',{source:"if(!localStorage.getItem('ai-trading.locale'))localStorage.setItem('ai-trading.locale','zh-Hans');"});await viewport(1440);
 await send('Fetch.enable',{patterns:[{urlPattern:origin+'/api/account/session'},{urlPattern:origin+'/api/strategy/tasks'},{urlPattern:origin+'/api/strategy/tasks/*'},{urlPattern:'https://accounts.google.com/*'}]});
 await send('Page.navigate',{url:origin+'/'});for(let i=0;i<100&&!held;i++)await delay(50);assert.ok(held);
 // Register while the workspace's original anonymous session response remains in flight.
 await evaluate('document.getElementById("accountRegister").click()');await wait('document.getElementById("accountEmail") && !document.getElementById("accountEmail").disabled');
 await evaluate(`document.getElementById('accountEmail').value='browser@example.com';document.getElementById('accountEmail').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-form=email]').requestSubmit()`);
 await wait('document.getElementById("accountCode") && !document.getElementById("accountCode").disabled');assert.ok(code);
 await evaluate(`document.getElementById('accountCode').value=${JSON.stringify(code)};document.getElementById('accountCode').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-form=verify]').requestSubmit()`);
 await wait('location.pathname==="/workspace" && document.getElementById("strategyAmount")');
 const guest={authenticated:false,user:null,delivery:'local',googleConfigured:true,funding:{enabled:false,reason:'network_not_configured',asset:null,network:null,availableUnits:'0',frozenUnits:'0',totalUnits:'0',records:[]}};
 await send('Fetch.fulfillRequest',{requestId:held,responseCode:200,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify(guest)).toString('base64')});await delay(200);
 assert.ok(await evaluate('Boolean(document.getElementById("strategyAmount"))'),'late guest response replaced authenticated workspace');assert.equal(scans,0);
 const fundingOwner=await evaluate('(async()=> (await (await fetch("/api/account/session")).json()).user.id)()');
 portfolioOwner=fundingOwner;
 fundingConfig.networks.push({id:'ethereum',rpcUrl:'https://rpc.example',confirmations:12,assets:[{symbol:'USDC',contract:assetContract,decimals:6}],receivers:[{userId:fundingOwner,address:receive}]});await funding.tick();fundingHeight=120;await funding.tick();
 await verifyFunding(send,evaluate,wait,shot,receive);
 withdrawalConfig.admins.push(fundingOwner);await verifyWithdrawals(send,evaluate,wait,shot,origin,()=>withdrawalCode,async()=>{payoutReady=true;await withdrawals.tick();});
 await verifyLanguages(send,evaluate,wait,port,origin,shot);assert.equal(scans,0);
 await shot('workspace-ready-desktop');await viewport(390);await shot('workspace-ready-mobile');assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));
 // A failed start must keep the amount and reuse the key on retry.
 await evaluate(`document.getElementById('strategyAmount').value='250.25';document.getElementById('strategyAmount').dispatchEvent(new Event('input',{bubbles:true}))`);failStart=true;
 await evaluate('document.getElementById("strategyForm").requestSubmit()');await wait('document.querySelector(".ws-error") && document.getElementById("strategyForm")');
 assert.equal(await evaluate('document.getElementById("strategyAmount").value'),'250.25','failed start discarded entered capital');
 await evaluate('document.getElementById("strategyForm").requestSubmit()');await wait('document.getElementById("taskMetrics")?.textContent.includes("250.25")');assert.equal(startKeys.length,2);assert.equal(startKeys[0],startKeys[1]);assert.equal(scans,1);
 await wait('document.querySelector(".paper-ledger .ledger-entry")');assert.equal(await evaluate('document.querySelectorAll(".ledger-entry").length'),1);assert.ok(await evaluate('document.querySelector(".paper-ledger").textContent.includes("250.25")'));
 await evaluate('document.getElementById("accountOpen").click()');await wait(`document.querySelector('#accountContent [data-navigate="/office"]')`);await shot('paper-account-drawer');
 await evaluate(`document.querySelector('#accountContent [data-navigate="/office"]').click()`);await wait('!document.getElementById("accountDialog").open && document.querySelector(".paper-ledger")');assert.equal(scans,1);
 await evaluate('document.querySelector(".paper-ledger").scrollIntoView({block:"center"})');await shot('paper-cash-ledger-mobile');await evaluate('window.scrollTo(0,0)');
 await evaluate('document.getElementById("runSelect").value=document.getElementById("runSelect").options[1].value;document.getElementById("runSelect").dispatchEvent(new Event("change",{bubbles:true}))');await wait('!document.querySelector(".paper-ledger")');
 await evaluate('document.getElementById("runSelect").value="";document.getElementById("runSelect").dispatchEvent(new Event("change",{bubbles:true}))');await wait('document.querySelector(".paper-ledger")');
 await verifyOfficeLanguages(send,evaluate,wait);assert.equal(scans,1);
 await shot('workspace-office-mobile');assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));await viewport(1440);await shot('workspace-office-desktop');
 await verifyPortfolio(send,evaluate,wait,shot,value=>{portfolioAccount=value;},value=>{failPortfolioReads=value;});
 // Losing detail data must not erase a successfully loaded current task or stop controls.
 failDetail=true;await send('Page.navigate',{url:origin+'/workspace'});await wait('document.querySelector(".ws-error")');
 assert.equal(await evaluate('Boolean(document.getElementById("strategyForm"))'),false,'detail failure hid existing task and offered a second start');
 assert.ok(await evaluate('Boolean(document.querySelector("[data-stop-task]"))'),'detail failure hid stop control');
 failDetail=false;await evaluate('document.querySelector("[data-open-task]").click()');await wait('document.getElementById("taskOfficeActions")');
 await evaluate('document.querySelector("#taskOfficeActions [data-stop-task]").click();document.getElementById("confirmStrategyStop").click()');await wait('document.getElementById("taskOfficeStatus")?.textContent.includes("已停止")');
 await viewport(320);await evaluate('document.querySelectorAll("#mobileNavigation a")[2].click()');await wait('document.querySelector(".history-task")');assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));
 await evaluate('document.querySelector("[data-account]").click()');await wait('document.querySelector("[data-view=profile]")');await evaluate('document.querySelector("[data-view=profile]").click();document.querySelector("[data-action=logout]").click()');await wait('document.querySelector(".workspace-gate")');assert.equal(await evaluate('document.querySelectorAll(".history-task").length'),0);
 assert.equal(await evaluate('(async()=> (await fetch("/api/strategy/tasks")).status)()'),401);
 await evaluate('document.getElementById("accountClose").click()');await send('Page.navigate',{url:origin+'/'});await wait('document.querySelector(".landing-hero")');await viewport(1440);await shot('workspace-landing-desktop');await viewport(390);await shot('workspace-landing-mobile');assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));
 await verifyPublicLanguages(send,evaluate,wait,shot);
 // Independent Google identity registers into a fresh, empty workspace.
 await evaluate('document.getElementById("accountRegister").click()');await wait('document.querySelector("[data-action=google]") && !document.querySelector("[data-action=google]").disabled');await evaluate('document.querySelector("[data-action=google]").click()');await wait('location.pathname==="/workspace" && document.getElementById("strategyAmount")');assert.equal(await evaluate('document.querySelectorAll(".history-task").length'),0);
 // Old POST success and 401 responses must not mutate another signed-in account.
 for(const result of [201,401]){
  const owner=await evaluate('(async()=> (await (await fetch("/api/account/session")).json()).user.id)()');
  await evaluate(`document.getElementById('strategyAmount').value='333.33';document.getElementById('strategyAmount').dispatchEvent(new Event('input',{bubbles:true}))`);
  holdStart=true;heldStart=null;await evaluate('document.getElementById("strategyForm").requestSubmit()');for(let i=0;i<100&&!heldStart;i++)await delay(30);assert.ok(heldStart);
  await evaluate('document.getElementById("accountOpen").click()');await wait('document.querySelector("[data-view=profile]")');await evaluate('document.querySelector("[data-view=profile]").click();document.querySelector("[data-action=logout]").click()');await wait('document.getElementById("accountEmail")');
  await evaluate('document.querySelector("[data-auth-mode=register]").click()');
  await evaluate(`document.getElementById('accountEmail').value='switched-${result}@example.com';document.getElementById('accountEmail').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-form=email]').requestSubmit()`);await wait('document.getElementById("accountCode") && !document.getElementById("accountCode").disabled');
  await evaluate(`document.getElementById('accountCode').value=${JSON.stringify(code)};document.getElementById('accountCode').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-form=verify]').requestSubmit()`);await wait('location.pathname==="/workspace" && !document.getElementById("accountDialog").open');
  const priorTask=result===201?strategies.start(owner,heldPayload.amount,heldPayload.idempotencyKey):null;
  await send('Fetch.fulfillRequest',{requestId:heldStart,responseCode:result,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify(result===201?{task:priorTask}:{error:'login_required'})).toString('base64')});await delay(200);
  assert.equal(await evaluate('location.pathname'),'/workspace','old start changed the new account route');assert.equal(await evaluate('document.getElementById("accountDialog").open'),false,'old 401 changed new account authentication');
  await evaluate('document.querySelectorAll("#mobileNavigation a")[2].click()');assert.equal(await evaluate('document.getElementById("productApp").textContent.includes("333.33")'),false,'old owner amount leaked into new history');
  await evaluate('document.querySelectorAll("#mobileNavigation a")[0].click()');await wait('document.getElementById("strategyAmount")');if(priorTask)strategies.stop(owner,priorTask.id);
 }
 await verifyFundedStrategy(send,evaluate,wait,shot);
 assert.equal(errors.length,0);console.log('PASS browser: registration/session race/start retry/private office/stop/history/logout/Google identity/320px/390px/desktop. Artifacts: '+artifacts);
}finally{
 ws?.close();chrome.kill('SIGTERM');await new Promise<void>(r=>{if(chrome.exitCode!==null)r();else chrome.once('exit',()=>r());});
 await new Promise<void>(r=>server.close(()=>r()));await strategies.close();await funding.stop();await withdrawals.stop();fundingStore.close();store.close();account.close();rmSync(directory,{recursive:true,force:true});
}

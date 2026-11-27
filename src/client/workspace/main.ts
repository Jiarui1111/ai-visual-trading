import {strategyStartReason} from './startState.ts';
import {canAllocateAsset} from '../../shared/funding/types.ts';
import type {WorkspaceConfig} from './api.ts';
import {normalizeAmountInput} from '../i18n/numberInput.ts';
import {tr,th,trText,getLocale,formatNumber,formatDate} from '../i18n/index.ts';
import type {AccountSession,AuthenticationPurpose} from '../../shared/account.ts';
import {activeStrategy,parseStrategyAmount,type StrategyTask,type StrategyDetail} from '../../shared/strategy.ts';
import {DEFAULT_EXIT_POLICY,isExitPolicySnapshot,type ExitPolicySnapshot} from '../../shared/exitPolicy.ts';
import type {ObservationRun} from '../../shared/observation.ts';
import type {RoleId} from '../../shared/types.ts';
import {roles} from '../../shared/roles.ts';
import {getAccountSession} from '../account/api.ts';
import {landingView} from '../landing/view.ts';
import {mountLandingEffects} from '../landing/effects.ts';
import {setWorkspaceAtmosphereEnabled} from './atmosphere.ts';
import {renderObservation} from '../observation/render.ts';
import {escapeHtml as e} from '../render/html.ts';
import {workspaceView,historyView,metrics,status,taskActions,equityChart,officePortfolio,officeMetrics,fundedAvailability,strategyPolicySummary} from './view.ts';
import {getWorkspace,getTask,getScan,startTask,stopTask,sellTask,AuthenticationRequired} from './api.ts';
const root=document.getElementById('productApp')!;
document.addEventListener('error',event=>{
 const image=event.target;
 if(image instanceof HTMLImageElement&&image.hasAttribute('data-token-image'))image.remove();
},true);
const stopDialog=document.getElementById('strategyStopDialog') as HTMLDialogElement;
const sellDialog=document.getElementById('strategySellDialog') as HTMLDialogElement;
let sellId='',sellPosition='',pendingSell:{task:string;position:string;key:string}|null=null;
let workspaceConfig:WorkspaceConfig|null=null,assetDraft='';
const accountDialog=document.getElementById('accountDialog') as HTMLDialogElement;
let session:AccountSession|null=null,tasks:StrategyTask[]=[],detail:StrategyDetail|null=null,scan:ObservationRun|null=null;
let detailLoading=false;
let timer:ReturnType<typeof setTimeout>|null=null,request:AbortController|null=null,version=0,busy=false,disposed=false;
let identityEpoch=0;
let actionFailure=false,amountDraft='1000';
let policyDraft={stopLoss:String(DEFAULT_EXIT_POLICY.stopLossBps/100),takeProfit:String(DEFAULT_EXIT_POLICY.takeProfitBps/100),maximumHold:String(DEFAULT_EXIT_POLICY.maximumHoldMs/60000)};
let notice='',failure='',stopId='',viewKey='',pendingStart:{amount:string;key:string;asset:string;exitPolicy:ExitPolicySnapshot}|null=null;
let disposeLanding:(()=>void)|null=null;
const selection:{role:RoleId|null;candidate:string|null;runId:string}={role:null,candidate:null,runId:''};
const page=()=>location.pathname;
const authorized=()=>Boolean(session?.authenticated);
function auth(mode:AuthenticationPurpose){window.dispatchEvent(new CustomEvent('account:open',{detail:mode}));}
function invalidate(){version++;request?.abort();request=null;if(timer)clearTimeout(timer);timer=null;}
function acceptIdentity(next:AccountSession|null):boolean {
 const changed=session?.user?.id!==next?.user?.id;session=next;
 if(changed){identityEpoch++;invalidate();tasks=[];detail=null;scan=null;detailLoading=false;viewKey='';selection.runId='';selection.candidate=null;selection.role=null;pendingStart=null;amountDraft='1000';policyDraft={stopLoss:String(DEFAULT_EXIT_POLICY.stopLossBps/100),takeProfit:String(DEFAULT_EXIT_POLICY.takeProfitBps/100),maximumHold:String(DEFAULT_EXIT_POLICY.maximumHoldMs/60000)};failure='';notice='';actionFailure=false;if(stopDialog.open)stopDialog.close();stopId='';if(sellDialog.open)sellDialog.close();sellId='';sellPosition='';pendingSell=null;workspaceConfig=null;assetDraft='';}
 return changed;
}
function navigate(path:string){invalidate();history.pushState(null,'',path);viewKey='';detail=null;scan=null;detailLoading=path.split('?')[0]==='/office';selection.runId='';selection.candidate=null;selection.role=null;failure='';actionFailure=false;notice='';render();void refresh();window.scrollTo({top:0});}
function nav(){
 const paths=[['/workspace',tr("mf9e02d3c13"),'▦'],['/office',tr("me8bfbc191c"),'◇'],['/history',tr("m6e55e0f207"),'≡']];
 const links=paths.map(([path,label])=>`<a href="${path}" data-navigate="${path}"${page()===path?' aria-current="page"':''}>${label}</a>`).join('');
 document.getElementById('desktopNavigation')!.innerHTML=authorized()?links:`<a href="/#how-it-works">${(th("m0272d1a03f"))}</a><span class="nav-preview-label">SOLANA · AI OFFICE</span>`;
 const mobile=document.getElementById('mobileNavigation')!;mobile.hidden=!authorized();
 mobile.innerHTML=paths.map(([path,label,icon])=>`<a href="${path}" data-navigate="${path}"${page()===path?' aria-current="page"':''}><span>${icon}</span>${label}</a>`).join('')+`<button type="button" data-account><span>◎</span>${(th("m061246bd31"))}</button>`;
 document.body.classList.toggle('signed-in',authorized());
 setWorkspaceAtmosphereEnabled(authorized()&&page()!=='/');
}
function message(){const box=document.getElementById('workspaceMessage');if(box){box.innerHTML=`${failure?`<p class="ws-error" role="alert">${e(trText(failure))}</p>`:''}${notice?`<p class="ws-notice" role="status">${e(trText(notice))}</p>`:''}`;}}
function organizeOffice(){
 const office=document.querySelector('#privateOffice .private-office')!;
 for(const [selector,key] of [['#paperAccountPanel','office.details'],['.detail-panel','office.analysis']] as const){
  const panel=office.querySelector(selector);if(!panel)continue;
  const disclosure=document.createElement('details');disclosure.className='office-disclosure';
  const summary=document.createElement('summary');summary.textContent=tr(key);disclosure.append(summary,panel);office.append(disclosure);
 }
}
function fundingInput(){return workspaceConfig?.mode==='funded'?workspaceConfig.assets.find(a=>a.network+':'+a.symbol===assetDraft):undefined;}
function readExitPolicy():ExitPolicySnapshot{
 const stopLossBps=Number((document.getElementById('exitStopLoss') as HTMLInputElement|null)?.value)*100;
 const takeProfitBps=Number((document.getElementById('exitTakeProfit') as HTMLInputElement|null)?.value)*100;
 const maximumHoldMs=Number((document.getElementById('exitMaximumHold') as HTMLInputElement|null)?.value)*60000;
 const policy={version:'paper-exit-v1' as const,stopLossBps,takeProfitBps,maximumHoldMs};
 if(!isExitPolicySnapshot(policy))throw new Error('strategy.invalidPolicy');
 return policy;
}
function updateFundingForm(){
 const input=document.getElementById('strategyAmount') as HTMLInputElement|null,button=document.querySelector<HTMLButtonElement>('#strategyForm button[type=submit]');
 if(!input||!button)return;
 let valid=true;const policyError=document.getElementById('strategyPolicyError');
 try{readExitPolicy();if(policyError){policyError.textContent='';policyError.hidden=true;}}
 catch{valid=false;if(policyError){policyError.textContent=tr('strategy.invalidPolicy');policyError.hidden=false;}}
 let reason:string|null=null;
 if(workspaceConfig?.mode==='funded'){
  reason=strategyStartReason(fundingInput(),input.value);valid=valid&&reason===null;
  const reasonBox=document.getElementById('fundedStartReason');if(reasonBox){reasonBox.textContent=reason?tr(reason):'';reasonBox.hidden=reason===null;}
  const available=document.getElementById('fundedAvailable');if(available)available.innerHTML=fundedAvailability(workspaceConfig.assets,assetDraft);
 }
 button.disabled=busy||!valid;
}
function render(){
 disposeLanding?.();disposeLanding=null;
 nav();const footer=document.querySelector('.product-footer>span:nth-child(2)');if(footer)footer.textContent=tr(workspaceConfig?.mode==='funded'?'funded.mode':workspaceConfig?.mode==='paper'?'m8ca4ee4753':'product.tagline');root.classList.toggle('office-terminal',page()==='/office'&&authorized());
 if(page()==='/'){viewKey='landing';root.innerHTML=landingView(authorized());disposeLanding=mountLandingEffects(root);return;}
 if(!authorized()){
  viewKey='guest';root.innerHTML=`<section class="workspace-gate"><span class="strategy-symbol">✦</span><h1>${(th("m97e0d75da0"))}</h1><p>${(th("m745affee3c"))}</p><div><button class="ws-primary" data-auth="register">${(th("m3505fbbdaa"))}</button><button class="ws-secondary" data-auth="login">${(th("m2b0abae625"))}</button></div></section>`;return;
 }
 if(!workspaceConfig){root.innerHTML=`<div id="workspaceMessage"></div><div class="app-loading" role="status">${th('m1301ac26a1')}</div>`;message();return;}
 if(page()==='/office'&&detail){
  const key='office:'+detail.task.id;
  if(viewKey!==key){root.innerHTML=`<div id="workspaceMessage"></div><section class="workspace-heading"><div><span class="ws-eyebrow">YOUR LIVE OFFICE</span><h1>${(th("m27201543de"))}<span>${(th("m490f2aa4b7"))}</span></h1></div><div id="taskOfficeActions"></div></section><div id="taskOfficeStatus"></div><div class="office-overview-label"><span>${th("office.live")}</span><small>${th(detail.fundedAccount?"funded.mode":"office.virtual")}</small></div><div id="taskMetrics"></div><div id="taskPortfolio"></div><details class="office-disclosure"><summary>${th("office.curve")}</summary><section class="equity-panel" id="taskEquity"></section></details><div id="privateOffice"></div>`;document.getElementById('privateOffice')!.append((document.getElementById('officeTemplate') as HTMLTemplateElement).content.cloneNode(true));organizeOffice();viewKey=key;}
  document.getElementById('taskOfficeActions')!.innerHTML=activeStrategy(detail.task)&&detail.task.state!=='stopping'?`<button class="ws-stop" data-stop-task="${(e(detail.task.id))}">${(th("mfbc8aea48b"))}</button>`:`<button class="ws-secondary" data-navigate="/workspace">${(th("mde7efab05d"))}</button>`;
  document.getElementById('taskOfficeStatus')!.innerHTML=`<div class="office-task-banner">${(status(detail.task))}<span>${(th("m51a05fe3ca"))} ${(e(detail.task.id.slice(0,8)))}</span><span>${e(strategyPolicySummary(detail.task.exitPolicy))}</span><span>${(detail.task.state==='stopping'?tr("m949f099d73"):detail.task.state==='stopped'?tr("m88f50b6605"):tr("m81caaafb21"))}</span></div>`;
  document.getElementById('taskPortfolio')!.innerHTML=officePortfolio(detail);document.getElementById('taskMetrics')!.innerHTML=officeMetrics(detail);document.getElementById('taskEquity')!.innerHTML=equityChart(detail);
  renderObservation(detail.snapshot,scan??detail.snapshot.latestRun,selection,Boolean(detail.fundedAccount));document.querySelector('.original-language-note')?.remove();const original=document.createElement('p');original.className='original-language-note';original.textContent=tr('locale.original');document.getElementById('privateOffice')!.prepend(original);if(detail.fundedAccount){document.getElementById('paperAccountPanel')!.hidden=true;const wrapper=document.getElementById('paperAccountPanel')!.closest('details');if(wrapper)wrapper.hidden=true;document.getElementById('modeDescription')!.textContent=tr('funded.disclosure');}
  for(const id of ['eventTitle','eventDescription','activityList'])document.getElementById(id)?.setAttribute('dir','auto');message();return;
 }
 if(page()==='/office'){
  if(detailLoading){viewKey='office-loading';root.innerHTML=`<div id="workspaceMessage"></div><div class="app-loading" role="status">${th('m1301ac26a1')}</div>`;message();return;}
  const current=tasks.find(activeStrategy);viewKey='office-empty';
  root.innerHTML='<div id="workspaceMessage"></div>'+(current?`<section class="workspace-gate"><span class="strategy-symbol">◇</span><h1>${(th("m9b5aedf810"))}</h1><p>${(th("m8b0e0edcc1"))}</p>${(status(current))}${current.error==='funded_ledger_inconsistent'?`<p class="ws-error" role="alert">${th('funded.ledgerBlocked')}</p>`:''}<div>${(current.state!=='stopping'?`<button class="ws-stop" data-stop-task="${(e(current.id))}">${(th("m56fe21dfdf"))}</button>`:'')}<button class="ws-secondary" data-navigate="/workspace">${(th("mde7efab05d"))}</button></div></section>`:`<section class="workspace-gate"><span class="strategy-symbol">◇</span><h1>${(th("m751e8e5877"))}</h1><p>${(th("m770db608e8"))}</p><button class="ws-primary" data-navigate="/workspace">${(th("m8918a18e71"))}</button></section>`);message();return;
 }
 const key=page();
 // Preserve partially entered amount while polling an empty workspace.
 if(viewKey===key&&workspaceConfig.mode!=='funded'&&!tasks.some(activeStrategy)&&document.getElementById('strategyForm')){message();return;}
 root.innerHTML='<div id="workspaceMessage"></div>'+(page()==='/history'?historyView(tasks):workspaceView(tasks,detail,workspaceConfig.mode==='funded'?{assets:workspaceConfig.assets,selected:assetDraft}:undefined));viewKey=key;const amountInput=document.getElementById('strategyAmount') as HTMLInputElement|null;if(amountInput)amountInput.value=amountDraft;
 for(const [id,value] of [['exitStopLoss',policyDraft.stopLoss],['exitTakeProfit',policyDraft.takeProfit],['exitMaximumHold',policyDraft.maximumHold]] as const){const field=document.getElementById(id) as HTMLInputElement|null;if(field)field.value=value;}
 updateFundingForm();message();
}
async function refresh(){
 if(disposed||!authorized()||page()==='/'||busy)return;
 const current=++version;request?.abort();if(timer)clearTimeout(timer);const controller=new AbortController();request=controller;
 try{
  const nextConfig=await getWorkspace(controller.signal);const nextTasks=nextConfig.tasks;
  if(current!==version||!authorized())return;
  workspaceConfig=nextConfig;if(!assetDraft&&nextConfig.mode==='funded')assetDraft=nextConfig.assets.find(a=>canAllocateAsset(a)&&BigInt(a.availableUnits)>0n)?.network+':'+nextConfig.assets.find(a=>canAllocateAsset(a)&&BigInt(a.availableUnits)>0n)?.symbol;if(assetDraft==='undefined:undefined')assetDraft='';
  const previousActive=tasks.find(activeStrategy)?.id;tasks=nextTasks;
  if(previousActive!==tasks.find(activeStrategy)?.id&&page()==='/workspace')viewKey='';
  const selected=page()==='/office'?new URLSearchParams(location.search).get('task')??nextTasks.find(activeStrategy)?.id??nextTasks[0]?.id:nextTasks.find(activeStrategy)?.id;
  if(detail?.task.id!==selected){detail=null;scan=null;}
  detailLoading=page()==='/office'&&Boolean(selected)&&!detail;render();
  const nextDetail=selected?await getTask(selected,controller.signal):null;
  const nextScan=nextDetail&&selection.runId?await getScan(nextDetail.task.id,selection.runId,controller.signal):null;
  if(current!==version||!authorized())return;
  detail=nextDetail;scan=nextScan;detailLoading=false;if(!actionFailure)failure='';render();
 }catch(error){
  if(current!==version||controller.signal.aborted)return;
  detailLoading=false;
  if(error instanceof AuthenticationRequired){acceptIdentity(null);render();window.dispatchEvent(new Event('account:refresh'));auth('login');}
  else{failure=error instanceof Error?error.message:tr("mdaca0cb843");if(!document.getElementById('workspaceMessage')||page()==='/office')render();message();}
 }finally{if(current===version&&!disposed&&authorized()){request=null;const refreshDelay=page()==='/office'&&detail?.snapshot.running?1000:5000;timer=setTimeout(()=>{void refresh();},refreshDelay);}}
}
async function mutation(work:(isCurrent:()=>boolean)=>Promise<void>){
 if(busy||!authorized())return;const owner=session?.user?.id,epoch=identityEpoch;const isCurrent=()=>!disposed&&epoch===identityEpoch&&owner===session?.user?.id;busy=true;invalidate();failure='';actionFailure=false;notice='';root.querySelectorAll<HTMLButtonElement>('button').forEach(b=>{b.disabled=true;});root.setAttribute('aria-busy','true');
 try{await work(isCurrent);}catch(error){if(!isCurrent())return;if(error instanceof AuthenticationRequired){acceptIdentity(null);auth('login');}actionFailure=true;failure=error instanceof Error?error.message:tr("mdcd31a1d63");}
 finally{busy=false;root.removeAttribute('aria-busy');root.querySelectorAll<HTMLButtonElement>('button').forEach(b=>{b.disabled=false;});viewKey='';render();void refresh();}
}
root.addEventListener('submit',event=>{
 const form=event.target as HTMLFormElement;if(form.id!=='strategyForm')return;event.preventDefault();
 const input=document.getElementById('strategyAmount') as HTMLInputElement;let amount:string;
 try{amount=normalizeAmountInput(input.value);}catch{failure=tr("m47a4b9cf8e");message();input.focus();return;}
 let exitPolicy:ExitPolicySnapshot;
 try{exitPolicy=readExitPolicy();}catch{failure='strategy.invalidPolicy';message();document.querySelector<HTMLInputElement>('#strategyForm input[type=number]:invalid')?.focus();return;}
 if(workspaceConfig?.mode==='funded'){const reason=strategyStartReason(fundingInput(),amount);if(reason){failure=tr(reason);message();return;}}
 if(!pendingStart||pendingStart.amount!==amount||pendingStart.asset!==assetDraft||JSON.stringify(pendingStart.exitPolicy)!==JSON.stringify(exitPolicy))pendingStart={amount,key:crypto.randomUUID(),asset:assetDraft,exitPolicy};const pending=pendingStart;
 void mutation(async isCurrent=>{const task=await startTask(pending.amount,pending.key,workspaceConfig?.mode==='funded'?fundingInput():undefined,pending.exitPolicy);if(!isCurrent())return;pendingStart=null;tasks=[task,...tasks.filter(t=>t.id!==task.id)];history.pushState(null,'','/office?task='+task.id);notice=tr(workspaceConfig?.mode==='funded'?'funded.mode':'m5eee196f7d');});
});
root.addEventListener('input',event=>{const input=event.target as HTMLInputElement;if(input.id==='strategyAmount'){amountDraft=input.value;updateFundingForm();root.querySelectorAll('[data-amount]').forEach(b=>b.classList.toggle('selected',(b as HTMLElement).dataset.amount===input.value));const hint=document.getElementById('smallAmountHint');if(hint){try{hint.hidden=Number(normalizeAmountInput(input.value))>=170;}catch{hint.hidden=true;}}}else if(input.id==='exitStopLoss'||input.id==='exitTakeProfit'||input.id==='exitMaximumHold'){if(input.id==='exitStopLoss')policyDraft.stopLoss=input.value;else if(input.id==='exitTakeProfit')policyDraft.takeProfit=input.value;else policyDraft.maximumHold=input.value;pendingStart=null;updateFundingForm();}});
function globalClick(event:MouseEvent){
 const target=event.target instanceof Element?event.target.closest<HTMLElement>('button,a'):null;if(!target)return;
 if(target.dataset.navigate){event.preventDefault();if(!busy){if(accountDialog.open)accountDialog.close();navigate(target.dataset.navigate);}return;}
 if(target.dataset.auth==='login'||target.dataset.auth==='register'){auth(target.dataset.auth);return;}
 if(target.hasAttribute('data-account')){window.dispatchEvent(new Event('account:assets'));return;}
 if(busy)return;
 if(target.hasAttribute('data-policy-reset')){policyDraft={stopLoss:String(DEFAULT_EXIT_POLICY.stopLossBps/100),takeProfit:String(DEFAULT_EXIT_POLICY.takeProfitBps/100),maximumHold:String(DEFAULT_EXIT_POLICY.maximumHoldMs/60000)};pendingStart=null;for(const [id,value] of [['exitStopLoss',policyDraft.stopLoss],['exitTakeProfit',policyDraft.takeProfit],['exitMaximumHold',policyDraft.maximumHold]] as const){const field=document.getElementById(id) as HTMLInputElement|null;if(field)field.value=value;}updateFundingForm();return;}
 if(target.dataset.amount){const input=document.getElementById('strategyAmount') as HTMLInputElement;input.value=target.dataset.amount;input.dispatchEvent(new Event('input',{bubbles:true}));return;}
 if(target.dataset.fundingAsset){const asset=workspaceConfig?.assets.find(a=>a.network+':'+a.symbol===target.dataset.fundingAsset);if(asset&&canAllocateAsset(asset)){assetDraft=target.dataset.fundingAsset;pendingStart=null;viewKey='';render();}return;}
 if(target.dataset.openTask){navigate('/office?task='+encodeURIComponent(target.dataset.openTask));return;}
 if(target.dataset.sellTask){sellId=target.dataset.sellTask;sellPosition=target.dataset.sellPosition??'';if(!sellPosition)return;sellDialog.showModal();return;}
 if(target.dataset.stopTask){stopId=target.dataset.stopTask;stopDialog.showModal();return;}
 const role=target.dataset.role;if(role&&roles.some(r=>r.id===role)){selection.role=role as RoleId;render();}
 const candidate=target.dataset.candidate;if(candidate){selection.candidate=candidate;selection.role=null;render();}
 if(target.id==='refreshObservation')void refresh();
}
document.addEventListener('click',globalClick);
root.addEventListener('change',event=>{const select=event.target as HTMLSelectElement;if(select.id==='runSelect'){selection.runId=select.value;selection.role=null;selection.candidate=null;void refresh();}});
document.getElementById('cancelStrategySell')!.addEventListener('click',()=>sellDialog.close());
document.getElementById('confirmStrategySell')!.addEventListener('click',()=>{if(busy)return;const id=sellId;if(!pendingSell||pendingSell.task!==id||pendingSell.position!==sellPosition)pendingSell={task:id,position:sellPosition,key:crypto.randomUUID()};const pending=pendingSell;sellDialog.close();void mutation(async isCurrent=>{await sellTask(id,pending.key,pending.position);if(!isCurrent())return;pendingSell=null;notice=tr('funded.pending');});});
document.getElementById('cancelStrategyStop')!.addEventListener('click',()=>stopDialog.close());
document.getElementById('confirmStrategyStop')!.addEventListener('click',()=>{if(busy)return;const id=stopId;stopDialog.close();void mutation(async isCurrent=>{await stopTask(id);if(!isCurrent())return;notice=tr("m1ab4ae210f");});});
window.addEventListener('account:session',event=>{
 const next=(event as CustomEvent<AccountSession>).detail;if(acceptIdentity(next)){render();void refresh();}else nav();
});
window.addEventListener('account:authenticated',()=>{if(accountDialog.open)accountDialog.close();navigate('/workspace');});
window.addEventListener('popstate',()=>{invalidate();viewKey='';detail=null;scan=null;detailLoading=page()==='/office';selection.runId='';render();void refresh();});
window.addEventListener('pagehide',()=>{disposed=true;disposeLanding?.();disposeLanding=null;invalidate();});
window.addEventListener('pageshow',event=>{if(event.persisted){disposed=false;void initialize();}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
async function initialize(){const current=version;try{const next=await getAccountSession();if(current!==version||disposed)return;acceptIdentity(next);}catch{if(current!==version||disposed)return;failure=tr("m4c03c37072");}render();void refresh();}
void initialize();

window.addEventListener('language:change',()=>{const active=document.activeElement as HTMLInputElement|null;const id=active?.id;const start=active?.selectionStart,end=active?.selectionEnd;viewKey='';render();if(id){const input=document.getElementById(id);if(input instanceof HTMLInputElement){input.focus({preventScroll:true});if(input.type!=='email'&&start!==null&&start!==undefined&&end!==null&&end!==undefined)input.setSelectionRange(start,end);}}});

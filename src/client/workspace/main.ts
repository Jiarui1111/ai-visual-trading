import type {AccountSession,AuthenticationPurpose} from '../../shared/account.ts';
import {activeStrategy,parseStrategyAmount,type StrategyTask,type StrategyDetail} from '../../shared/strategy.ts';
import type {ObservationRun} from '../../shared/observation.ts';
import type {RoleId} from '../../shared/types.ts';
import {roles} from '../../shared/roles.ts';
import {getAccountSession} from '../account/api.ts';
import {landingView} from '../landing/view.ts';
import {renderObservation} from '../observation/render.ts';
import {escapeHtml as e} from '../render/html.ts';
import {workspaceView,historyView,metrics,status,taskActions,equityChart} from './view.ts';
import {getTasks,getTask,getScan,startTask,stopTask,AuthenticationRequired} from './api.ts';
const root=document.getElementById('productApp')!;
const stopDialog=document.getElementById('strategyStopDialog') as HTMLDialogElement;
const accountDialog=document.getElementById('accountDialog') as HTMLDialogElement;
let session:AccountSession|null=null,tasks:StrategyTask[]=[],detail:StrategyDetail|null=null,scan:ObservationRun|null=null;
let timer:ReturnType<typeof setTimeout>|null=null,request:AbortController|null=null,version=0,busy=false,disposed=false;
let identityEpoch=0;
let actionFailure=false,amountDraft='1000';
let notice='',failure='',stopId='',viewKey='',pendingStart:{amount:string;key:string}|null=null;
const selection:{role:RoleId|null;candidate:string|null;runId:string}={role:null,candidate:null,runId:''};
const page=()=>location.pathname;
const authorized=()=>Boolean(session?.authenticated);
function auth(mode:AuthenticationPurpose){window.dispatchEvent(new CustomEvent('account:open',{detail:mode}));}
function invalidate(){version++;request?.abort();request=null;if(timer)clearTimeout(timer);timer=null;}
function acceptIdentity(next:AccountSession|null):boolean {
 const changed=session?.user?.id!==next?.user?.id;session=next;
 if(changed){identityEpoch++;invalidate();tasks=[];detail=null;scan=null;viewKey='';selection.runId='';selection.candidate=null;selection.role=null;pendingStart=null;amountDraft='1000';failure='';notice='';actionFailure=false;if(stopDialog.open)stopDialog.close();stopId='';}
 return changed;
}
function navigate(path:string){invalidate();history.pushState(null,'',path);viewKey='';detail=null;scan=null;selection.runId='';selection.candidate=null;selection.role=null;failure='';actionFailure=false;notice='';render();void refresh();window.scrollTo({top:0});}
function nav(){
 const paths=[['/workspace','工作台','▦'],['/office','办公室','◇'],['/history','运行记录','≡']];
 const links=paths.map(([path,label])=>`<a href="${path}" data-navigate="${path}"${page()===path?' aria-current="page"':''}>${label}</a>`).join('');
 document.getElementById('desktopNavigation')!.innerHTML=authorized()?links:'<a href="/#how-it-works">运行流程</a><span class="nav-preview-label">SOLANA · AI OFFICE</span>';
 const mobile=document.getElementById('mobileNavigation')!;mobile.hidden=!authorized();
 mobile.innerHTML=paths.map(([path,label,icon])=>`<a href="${path}" data-navigate="${path}"${page()===path?' aria-current="page"':''}><span>${icon}</span>${label}</a>`).join('')+'<button type="button" data-account><span>◎</span>账户</button>';
 document.body.classList.toggle('signed-in',authorized());
}
function message(){const box=document.getElementById('workspaceMessage');if(box){box.innerHTML=`${failure?`<p class="ws-error" role="alert">${e(failure)}</p>`:''}${notice?`<p class="ws-notice" role="status">${e(notice)}</p>`:''}`;}}
function render(){
 nav();
 if(page()==='/'){viewKey='landing';root.innerHTML=landingView(authorized());return;}
 if(!authorized()){
  viewKey='guest';root.innerHTML='<section class="workspace-gate"><span class="strategy-symbol">✦</span><h1>你的办公室，等你入场。</h1><p>注册或登录后，即可设置模拟金额，启动专属 AI 团队。</p><div><button class="ws-primary" data-auth="register">注册并开始 ↗</button><button class="ws-secondary" data-auth="login">已有账号，登录</button></div></section>';return;
 }
 if(page()==='/office'&&detail){
  const key='office:'+detail.task.id;
  if(viewKey!==key){root.innerHTML='<div id="workspaceMessage"></div><section class="workspace-heading"><div><span class="ws-eyebrow">YOUR LIVE OFFICE</span><h1>我的交易办公室<span>从发现到执行，每一步清晰可见。</span></h1></div><div id="taskOfficeActions"></div></section><div id="taskOfficeStatus"></div><div id="taskMetrics"></div><section class="equity-panel" id="taskEquity"></section><div id="privateOffice"></div>';document.getElementById('privateOffice')!.append((document.getElementById('officeTemplate') as HTMLTemplateElement).content.cloneNode(true));viewKey=key;}
  document.getElementById('taskOfficeActions')!.innerHTML=activeStrategy(detail.task)&&detail.task.state!=='stopping'?`<button class="ws-stop" data-stop-task="${e(detail.task.id)}">停止运行</button>`:'<button class="ws-secondary" data-navigate="/workspace">返回工作台</button>';
  document.getElementById('taskOfficeStatus')!.innerHTML=`<div class="office-task-banner">${status(detail.task)}<span>模拟交易 · ${e(detail.task.id.slice(0,8))}</span><span>${detail.task.state==='stopping'?'新买入已关闭，持仓退出完成后停止。':detail.task.state==='stopped'?'本次运行已结束，以下为保存的记录。':'关闭页面不会停止运行。'}</span></div>`;
  document.getElementById('taskMetrics')!.innerHTML=metrics(detail);document.getElementById('taskEquity')!.innerHTML=equityChart(detail);
  renderObservation(detail.snapshot,scan??detail.snapshot.latestRun,selection);message();return;
 }
 if(page()==='/office'){
  const current=tasks.find(activeStrategy);viewKey='office-empty';
  root.innerHTML='<div id="workspaceMessage"></div>'+(current?`<section class="workspace-gate"><span class="strategy-symbol">◇</span><h1>办公室暂不可用。</h1><p>你的任务仍保留，系统会继续尝试恢复。当前无法确认持仓与估值，请勿重复创建任务。</p>${status(current)}<div>${current.state!=='stopping'?`<button class="ws-stop" data-stop-task="${e(current.id)}">停止这次运行</button>`:''}<button class="ws-secondary" data-navigate="/workspace">返回工作台</button></div></section>`:'<section class="workspace-gate"><span class="strategy-symbol">◇</span><h1>团队还在待命。</h1><p>先到工作台设置运行金额，点击开始后，Agent 才会工作。</p><button class="ws-primary" data-navigate="/workspace">设置并开始 ↗</button></section>');message();return;
 }
 const key=page();
 // Preserve partially entered amount while polling an empty workspace.
 if(viewKey===key&&!tasks.some(activeStrategy)&&document.getElementById('strategyForm')){message();return;}
 root.innerHTML='<div id="workspaceMessage"></div>'+(page()==='/history'?historyView(tasks):workspaceView(tasks,detail));viewKey=key;const amountInput=document.getElementById('strategyAmount') as HTMLInputElement|null;if(amountInput)amountInput.value=amountDraft;message();
}
async function refresh(){
 if(disposed||!authorized()||page()==='/'||busy)return;
 const current=++version;request?.abort();if(timer)clearTimeout(timer);const controller=new AbortController();request=controller;
 try{
  const nextTasks=await getTasks(controller.signal);
  if(current!==version||!authorized())return;
  const previousActive=tasks.find(activeStrategy)?.id;tasks=nextTasks;
  if(previousActive!==tasks.find(activeStrategy)?.id&&page()==='/workspace')viewKey='';
  const selected=page()==='/office'?new URLSearchParams(location.search).get('task')??nextTasks.find(activeStrategy)?.id??nextTasks[0]?.id:nextTasks.find(activeStrategy)?.id;
  if(detail?.task.id!==selected){detail=null;scan=null;}render();
  const nextDetail=selected?await getTask(selected,controller.signal):null;
  const nextScan=nextDetail&&selection.runId?await getScan(nextDetail.task.id,selection.runId,controller.signal):null;
  if(current!==version||!authorized())return;
  detail=nextDetail;scan=nextScan;if(!actionFailure)failure='';render();
 }catch(error){
  if(current!==version||controller.signal.aborted)return;
  if(error instanceof AuthenticationRequired){acceptIdentity(null);render();window.dispatchEvent(new Event('account:refresh'));auth('login');}
  else{failure=error instanceof Error?error.message:'运行状态更新失败。';if(!document.getElementById('workspaceMessage'))render();message();}
 }finally{if(current===version&&!disposed&&authorized()){request=null;timer=setTimeout(()=>{void refresh();},5000);}}
}
async function mutation(work:(isCurrent:()=>boolean)=>Promise<void>){
 if(busy||!authorized())return;const owner=session?.user?.id,epoch=identityEpoch;const isCurrent=()=>!disposed&&epoch===identityEpoch&&owner===session?.user?.id;busy=true;invalidate();failure='';actionFailure=false;notice='';root.querySelectorAll<HTMLButtonElement>('button').forEach(b=>{b.disabled=true;});root.setAttribute('aria-busy','true');
 try{await work(isCurrent);}catch(error){if(!isCurrent())return;if(error instanceof AuthenticationRequired){acceptIdentity(null);auth('login');}actionFailure=true;failure=error instanceof Error?error.message:'操作未完成，请重试。';}
 finally{busy=false;root.removeAttribute('aria-busy');root.querySelectorAll<HTMLButtonElement>('button').forEach(b=>{b.disabled=false;});viewKey='';render();void refresh();}
}
root.addEventListener('submit',event=>{
 const form=event.target as HTMLFormElement;if(form.id!=='strategyForm')return;event.preventDefault();
 const input=document.getElementById('strategyAmount') as HTMLInputElement;const amount=input.value;
 try{parseStrategyAmount(amount);}catch{failure='请输入 $1–$1,000,000 的模拟金额，最多两位小数。';message();input.focus();return;}
 if(!pendingStart||pendingStart.amount!==amount)pendingStart={amount,key:crypto.randomUUID()};const pending=pendingStart;
 void mutation(async isCurrent=>{const task=await startTask(pending.amount,pending.key);if(!isCurrent())return;pendingStart=null;tasks=[task,...tasks.filter(t=>t.id!==task.id)];history.pushState(null,'','/office?task='+task.id);notice='团队正在启动，交易仅使用模拟资金。';});
});
root.addEventListener('input',event=>{const input=event.target as HTMLInputElement;if(input.id==='strategyAmount'){amountDraft=input.value;root.querySelectorAll('[data-amount]').forEach(b=>b.classList.toggle('selected',(b as HTMLElement).dataset.amount===input.value));const hint=document.getElementById('smallAmountHint');if(hint)hint.hidden=Number(input.value)>=170;}});
function globalClick(event:MouseEvent){
 const target=event.target instanceof Element?event.target.closest<HTMLElement>('button,a'):null;if(!target)return;
 if(target.dataset.navigate){event.preventDefault();if(!busy)navigate(target.dataset.navigate);return;}
 if(target.dataset.auth==='login'||target.dataset.auth==='register'){auth(target.dataset.auth);return;}
 if(target.hasAttribute('data-account')){window.dispatchEvent(new Event('account:assets'));return;}
 if(busy)return;
 if(target.dataset.amount){const input=document.getElementById('strategyAmount') as HTMLInputElement;input.value=target.dataset.amount;input.dispatchEvent(new Event('input',{bubbles:true}));return;}
 if(target.dataset.openTask){navigate('/office?task='+encodeURIComponent(target.dataset.openTask));return;}
 if(target.dataset.stopTask){stopId=target.dataset.stopTask;stopDialog.showModal();return;}
 const role=target.dataset.role;if(role&&roles.some(r=>r.id===role)){selection.role=role as RoleId;render();}
 const candidate=target.dataset.candidate;if(candidate){selection.candidate=candidate;selection.role=null;render();}
 if(target.id==='refreshObservation')void refresh();
}
document.addEventListener('click',globalClick);
root.addEventListener('change',event=>{const select=event.target as HTMLSelectElement;if(select.id==='runSelect'){selection.runId=select.value;selection.role=null;selection.candidate=null;void refresh();}});
document.getElementById('cancelStrategyStop')!.addEventListener('click',()=>stopDialog.close());
document.getElementById('confirmStrategyStop')!.addEventListener('click',()=>{if(busy)return;const id=stopId;stopDialog.close();void mutation(async isCurrent=>{await stopTask(id);if(!isCurrent())return;notice='已请求停止，新买入将关闭；持仓仍会继续尝试退出。';});});
window.addEventListener('account:session',event=>{
 const next=(event as CustomEvent<AccountSession>).detail;if(acceptIdentity(next)){render();void refresh();}else nav();
});
window.addEventListener('account:authenticated',()=>{if(accountDialog.open)accountDialog.close();navigate('/workspace');});
window.addEventListener('popstate',()=>{invalidate();viewKey='';detail=null;scan=null;selection.runId='';render();void refresh();});
window.addEventListener('pagehide',()=>{disposed=true;invalidate();});
window.addEventListener('pageshow',event=>{if(event.persisted){disposed=false;void initialize();}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
async function initialize(){const current=version;try{const next=await getAccountSession();if(current!==version||disposed)return;acceptIdentity(next);}catch{if(current!==version||disposed)return;failure='账户连接暂不可用，请刷新重试。';}render();void refresh();}
void initialize();

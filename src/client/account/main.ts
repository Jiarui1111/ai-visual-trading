import {WithdrawalController} from '../withdrawals/main.ts';
import {accountIcon} from './icons.ts';
import {FundingLoader} from '../funding/loader.ts';
import {getFunding,checkDeposit,allocateAddress} from '../funding/api.ts';
import {isNetwork,isSymbol} from '../../shared/funding/types.ts';
import {tr,th,trText,getLocale,formatNumber,formatDate} from '../i18n/index.ts';
import type {AuthenticationPurpose} from '../../shared/account.ts';
import {AccountSessionLoader} from './session.ts';
import {accountView,emptyAccountState,type AccountView} from './view.ts';
import {getAccountSession,sendAccountCode,verifyAccountCode,logoutAccount,startGoogleAuthentication} from './api.ts';
import {readGoogleReturn,type GoogleReturn} from './google.ts';
const dialog=document.getElementById('accountDialog') as HTMLDialogElement;
const trigger=document.getElementById('accountOpen') as HTMLButtonElement;
const registerTrigger=document.getElementById('accountRegister') as HTMLButtonElement;
let activeTrigger:HTMLButtonElement=trigger;
const content=document.getElementById('accountContent')!;
const title=document.getElementById('accountTitle')!;
const back=document.getElementById('accountBack') as HTMLButtonElement;
document.getElementById('accountBack')!.innerHTML=accountIcon('back','direction-icon');
document.getElementById('accountClose')!.innerHTML=accountIcon('close');
const state=emptyAccountState();
const withdrawal=new WithdrawalController(()=>{state.withdrawal=withdrawal.state;render();},()=>{void refreshFunding();},()=>state.funding);state.withdrawal=withdrawal.state;
const sessionLoader=new AccountSessionLoader(getAccountSession);
const fundingLoader=new FundingLoader(getFunding);
let fundingOwner='',fundingTimer:ReturnType<typeof setTimeout>|null=null;
function syncFundingOwner(){const owner=state.session?.user?.id??'';if(!fundingLoader.setOwner(owner))return;
 withdrawal.setOwner(owner);state.withdrawal=withdrawal.state;fundingOwner=owner;if(fundingTimer)clearTimeout(fundingTimer);fundingTimer=null;state.funding=null;state.fundingError='';state.fundingHash='';state.fundingNetwork='ethereum';state.fundingSymbol='USDT';if(owner)void refreshFunding();
}
async function refreshFunding(){const owner=fundingOwner;if(!owner)return;
 try{const value=await fundingLoader.read();if(!value||owner!==fundingOwner)return;state.funding=value;state.fundingError='';}
 catch{if(owner!==fundingOwner)return;state.fundingError=tr('funding.error');}
 finally{if(owner===fundingOwner&&dialog.open){render();if(fundingTimer)clearTimeout(fundingTimer);fundingTimer=setTimeout(()=>{void refreshFunding();},15000);}}
}

const titles:Record<AccountView,string>={overview:'账户',deposit:'充值',withdraw:'提现',records:'资金记录',profile:'我的账户'};
let publishedSession:typeof state.session=null;
let countdown:ReturnType<typeof setInterval>|null=null;
function updateCountdown(){const expiry=document.getElementById('codeExpiry');if(expiry&&state.codeExpiresAt&&Date.now()>=Date.parse(state.codeExpiresAt))expiry.textContent=tr("maa19588f84");const button=document.getElementById('resendCode') as HTMLButtonElement|null;if(!button)return;const seconds=Math.max(0,Math.ceil((state.resendAt-Date.now())/1000));button.disabled=state.busy||seconds>0;button.textContent=seconds?tr("mf44d0124d7",{"0":(seconds)}):tr("me9dce4eec6");}
function render(focusId?:string){
 syncFundingOwner();
 if(state.session&&state.session!==publishedSession){publishedSession=state.session;window.dispatchEvent(new CustomEvent('account:session',{detail:state.session}));}
 const active=document.activeElement as HTMLElement|null;
 const oldId=active&&content.contains(active)?active.id:'';
 const start=active instanceof HTMLInputElement?active.selectionStart:null;
 const end=active instanceof HTMLInputElement?active.selectionEnd:null;
 content.innerHTML=accountView(state);content.setAttribute('aria-busy',String(state.busy||state.loading));
 title.textContent=state.session?.authenticated?trText(titles[state.view]):state.authMode==='register'?tr("mc4fb62202b"):tr("seed.login");
 dialog.dataset.mode=state.session?.authenticated?'assets':'auth';
 back.hidden=!state.session?.authenticated||state.view==='overview';back.disabled=state.busy;
 if(state.busy)content.querySelectorAll('button').forEach(button=>{button.disabled=true;});
 const email=state.session?.user?.email;trigger.textContent=email?tr("m061246bd31"):tr("seed.login");registerTrigger.hidden=Boolean(email);registerTrigger.disabled=state.busy;trigger.disabled=state.busy;trigger.title=email??tr("mac03dfa366");updateCountdown();
 const emailInput=document.getElementById('accountEmail') as HTMLInputElement|null;const emailSubmit=document.getElementById('accountEmailSubmit') as HTMLButtonElement|null;if(emailInput&&emailSubmit)emailSubmit.disabled=state.busy||!emailInput.validity.valid;
 if(dialog.open&&!state.loading){
  const element=document.getElementById(focusId||oldId);
  const canFocus=element instanceof HTMLInputElement||element instanceof HTMLButtonElement;
  if(canFocus&&!element.disabled){element.focus({preventScroll:true});if(element instanceof HTMLInputElement&&element.type!=='email'&&start!==null&&end!==null&&element.id===oldId)element.setSelectionRange(start,end);}
  else if(active!==document.getElementById('accountClose')&&active!==back)(state.session?.authenticated?title:document.getElementById('accountAuthTitle')??title).focus({preventScroll:true});
 }
}
async function refresh(){
 if(state.busy)return;
 state.loading=true;render();
 try{const session=await sessionLoader.read();if(!session)return;state.session=session;state.error='';state.loading=false;render(!session.authenticated?(state.challengeId?'accountCode':'accountEmail'):undefined);}
 catch(error){state.error=error instanceof Error?error.message:tr("m6e4f69c7e1");state.loading=false;render();}
}
async function action(work:()=>Promise<void>){
 if(state.busy)return;
 sessionLoader.invalidate();state.loading=false;state.busy=true;state.error='';state.notice='';render();
 try{await work();}catch(error){state.error=error instanceof Error?error.message:tr("mdcd31a1d63");}
 finally{sessionLoader.invalidate();state.busy=false;render(!state.session?.authenticated?(state.challengeId?'accountCode':'accountEmail'):undefined);}
}
async function sendCode(){
 const result=await sendAccountCode(state.email,state.authMode);state.challengeId=result.challengeId;state.codeExpiresAt=result.expiresAt;state.code='';state.resendAt=Date.now()+60000;
 state.notice=result.delivery==='local'?tr("m014167c58d"):tr("mdd9c60a438");
}
function setAuthMode(mode:AuthenticationPurpose){state.authMode=mode;state.challengeId='';state.code='';state.codeExpiresAt='';state.notice='';state.error='';}
function open(mode:AuthenticationPurpose,button:HTMLButtonElement,feedback?:GoogleReturn){
 if(state.busy||dialog.open)return;
 if(state.authMode!==mode)setAuthMode(mode);
 activeTrigger=button;dialog.showModal();if(fundingOwner)void refreshFunding();button.setAttribute('aria-expanded','true');document.body.classList.add('account-dialog-open');countdown=setInterval(updateCountdown,1000);void refresh().then(()=>{if(feedback){state.notice=feedback.notice;if(feedback.error)state.error=feedback.error;render();if(feedback.notice&&state.session?.authenticated)window.dispatchEvent(new Event('account:authenticated'));}});
}
window.addEventListener('account:open',event=>{const mode=(event as CustomEvent).detail;if(mode==='login'||mode==='register')open(mode,mode==='register'?registerTrigger:trigger);});
window.addEventListener('account:assets',()=>open('login',trigger));
window.addEventListener('account:refresh',()=>{void refresh();});
trigger.addEventListener('click',()=>open('login',trigger));registerTrigger.addEventListener('click',()=>open('register',registerTrigger));
function close(){dialog.close();}
document.getElementById('accountClose')!.addEventListener('click',close);
dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)close();}});
dialog.addEventListener('close',()=>{if(fundingTimer)clearTimeout(fundingTimer);fundingTimer=null;trigger.setAttribute('aria-expanded','false');registerTrigger.setAttribute('aria-expanded','false');document.body.classList.remove('account-dialog-open');if(countdown)clearInterval(countdown);countdown=null;(activeTrigger.hidden?trigger:activeTrigger).focus();});
back.addEventListener('click',()=>{if(state.busy)return;state.view='overview';state.error='';state.notice='';render();});
content.addEventListener('input',event=>{const input=event.target as HTMLInputElement;withdrawal.input(input);if(input.name==='fundingHash')state.fundingHash=input.value;if(input.name==='email'){state.email=input.value;const submit=document.getElementById('accountEmailSubmit') as HTMLButtonElement|null;if(submit)submit.disabled=state.busy||!input.validity.valid;}if(input.name==='code')state.code=input.value;});
content.addEventListener('submit',event=>{
 event.preventDefault();const form=event.target as HTMLFormElement;if(form.dataset.form?.startsWith('withdrawal-')){withdrawal.submit(form);return;}
 if(form.dataset.form==='funding-check'){const owner=fundingOwner,network=state.fundingNetwork??'ethereum',symbol=state.fundingSymbol??'USDT',hash=state.fundingHash??'';
  void checkDeposit(network,symbol,hash.trim()).then(()=>{if(owner!==fundingOwner)return;state.notice=tr('funding.queued');render();void refreshFunding();}).catch(()=>{if(owner!==fundingOwner)return;state.fundingError=tr('funding.error');render();});return;}
 if(form.dataset.form==='email')void action(sendCode);
 if(form.dataset.form==='verify')void action(async()=>{await verifyAccountCode(state.challengeId,state.email,state.code,state.authMode);state.session=await getAccountSession();state.code='';state.challengeId='';state.codeExpiresAt='';state.view='overview';render();window.dispatchEvent(new Event('account:authenticated'));});
});
content.addEventListener('click',event=>{
 const button=(event.target as Element).closest<HTMLButtonElement>('button');if(!button||button.disabled||state.busy)return;
 if(button.hasAttribute('data-allocate-funding')){const owner=fundingOwner,network=state.fundingNetwork??'ethereum';button.disabled=true;void allocateAddress(network).then(()=>{if(owner===fundingOwner)void refreshFunding();}).catch(()=>{if(owner!==fundingOwner)return;state.fundingError=tr('funding.unavailable');render();});return;}
 if(isNetwork(button.dataset.fundingNetwork)){state.fundingNetwork=button.dataset.fundingNetwork;state.fundingHash='';state.notice='';render();return;}
 if(isSymbol(button.dataset.fundingSymbol)){state.fundingSymbol=button.dataset.fundingSymbol;state.fundingHash='';state.notice='';render();return;}
 if(button.hasAttribute('data-copy-funding')){const owner=fundingOwner,asset=state.funding?.assets.find(a=>a.network===(state.fundingNetwork??'ethereum')&&a.symbol===(state.fundingSymbol??'USDT'));
  if(asset?.ready&&asset.address)void navigator.clipboard.writeText(asset.address).then(()=>{if(owner!==fundingOwner)return;state.notice=tr('funding.copied');render();}).catch(()=>{if(owner!==fundingOwner)return;state.fundingError=tr('funding.copyFailed');render();});return;}
 if(button.dataset.w||button.dataset.wCancel||button.dataset.wNetwork||button.dataset.wSymbol){withdrawal.click(button);return;}
 const mode=button.dataset.authMode;if(mode==='login'||mode==='register'){setAuthMode(mode);render('accountEmail');return;}
 if(button.dataset.action==='google'){
  if(!state.session?.googleConfigured){state.error='';state.notice=tr("m9696bfe8a2");render();return;}
  void action(async()=>{const url=await startGoogleAuthentication(state.authMode);window.location.assign(url);});return;
 }
 const view=button.dataset.view;if(view&&Object.hasOwn(titles,view)){state.view=view as AccountView;state.notice='';state.error='';render();if(view==='withdraw')void withdrawal.refresh();}
 const filter=button.dataset.filter;if(filter==='all'||filter==='deposit'||filter==='withdraw'){state.filter=filter;render();}
 if(button.dataset.action==='change-email'){state.challengeId='';state.codeExpiresAt='';state.code='';state.notice='';state.error='';render();}
 if(button.dataset.action==='resend')void action(sendCode);
 if(button.dataset.action==='logout')void action(async()=>{await logoutAccount();state.session=await getAccountSession();state.challengeId='';state.code='';state.codeExpiresAt='';state.authMode='login';state.notice=tr("m5a6ab4b41b");});
});
const googleReturn=readGoogleReturn(window.location.search);
if(googleReturn){
 window.history.replaceState(null,'',window.location.pathname+googleReturn.cleanSearch+window.location.hash);
 open(googleReturn.purpose,googleReturn.purpose==='register'?registerTrigger:trigger,googleReturn);
}else void refresh();

window.addEventListener('language:change',()=>{render();});

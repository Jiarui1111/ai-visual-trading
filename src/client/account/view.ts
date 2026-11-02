import {tr,th,trText,getLocale,formatNumber,formatDate} from '../i18n/index.ts';
import {authenticationView} from './authView.ts';
import type {AuthenticationPurpose} from '../../shared/account.ts';
import type {AccountSession} from '../../shared/account.ts';
import {escapeHtml as e} from '../render/html.ts';
export type AccountView='overview'|'deposit'|'withdraw'|'records'|'profile';
export interface AccountState {session:AccountSession|null;authMode:AuthenticationPurpose;view:AccountView;loading:boolean;busy:boolean;error:string;notice:string;email:string;code:string;challengeId:string;codeExpiresAt:string;resendAt:number;filter:'all'|'deposit'|'withdraw';}
export const emptyAccountState=():AccountState=>({session:null,authMode:'login',view:'overview',loading:false,busy:false,error:'',notice:'',email:'',code:'',challengeId:'',codeExpiresAt:'',resendAt:0,filter:'all'});
const icon=(text:string)=>`<span class="account-icon" aria-hidden="true">${text}</span>`;
const paused=(name:string)=>`<div class="funding-paused">${(icon('◷'))}<h3>${(th("m98c9b122a6"))}${(name)}</h3><p>${(th("m6bd414b375"))}</p></div>`;
function overview():string {
 return `<div class="account-balance"><div class="account-balance-top"><span>${(th("mbc11495c5a"))}</span><span class="account-status">${(th("md6fea55456"))}</span></div><strong>0.00 <small>—</small></strong><p>${(th("m02c3409df1"))}</p><div class="account-balance-split"><span>${(th("mffcbda29a5"))} <b>0.00</b></span><span>${(th("m4fa4bb0b82"))} <b>0.00</b></span></div></div>
 <div class="account-actions"><button type="button" data-view="deposit">${(icon('↓'))}${(th("m2c363db2ea"))}</button><button type="button" data-view="withdraw">${(icon('↑'))}${(th("mdf9d5cbb40"))}</button></div>
 <div class="account-notice">${(th("m9552086fac"))}</div>
 <button class="account-menu" type="button" data-view="records"><span>${(icon('≡'))}${(th("m10836a18ac"))}</span><span aria-hidden="true">›</span></button>
 <button class="account-menu" type="button" data-view="profile"><span>${(icon('◉'))}${(th("m6c2eb6ceec"))}</span><span aria-hidden="true">›</span></button>
 <div class="account-section-title"><h3>${(th("m017a5a89ff"))}</h3><button type="button" class="account-text-button" data-view="records">${(th("mfa2ff3c379"))}</button></div><div class="account-empty">${(th("m8889961804"))}</div>`;
}
function deposit():string {
 return `<div class="account-asset-chip">${(th("m9677f386bd"))} <b>${(th("med2185cbc0"))}</b><span>${(th("m97b31b5d63"))} <b>${(th("med2185cbc0"))}</b></span></div>${(paused(tr("m2c363db2ea")))}
 <div class="account-address-placeholder"><span aria-hidden="true">▦</span><p>${(th("mf38f866b63"))}</p></div>
 <button class="account-primary" type="button" disabled>${(th("mfea6fcbb60"))}</button><p class="account-footnote">${(th("m6bab2b4a88"))}</p><button class="account-text-button" data-view="records" type="button">${(th("ma4b508324f"))}</button>`;
}
function withdraw():string {
 return `<div class="account-asset-chip">${(th("m9677f386bd"))} <b>${(th("med2185cbc0"))}</b><span>${(th("m97b31b5d63"))} <b>${(th("med2185cbc0"))}</b></span></div>${(paused(tr("mdf9d5cbb40")))}
 <div class="account-form"><label for="withdrawAddress">${(th("mbad3182047"))}</label><input id="withdrawAddress" placeholder="${(th("md9e7a88d49"))}" disabled/><label for="withdrawAmount">${(th("mdb0b3a249c"))} <small>${(th("me8089558a0"))}</small></label><div class="account-amount-input"><input id="withdrawAmount" inputmode="decimal" placeholder="0.00" disabled/><button type="button" disabled>${(th("m9730c15f3c"))}</button></div></div>
 <dl class="account-costs"><div><dt>${(th("mdb0b3a249c"))}</dt><dd>—</dd></div><div><dt>${(th("mc613813e21"))}</dt><dd>—</dd></div><div><dt>${(th("mccbc80f9d3"))}</dt><dd>—</dd></div></dl><button class="account-primary" type="button" disabled>${(th("m50ecd5d066"))}</button><p class="account-footnote">${(th("ma4b8046268"))}</p>`;
}
function records(state:AccountState):string {
 return `<div class="account-filters" aria-label="${(th("mee337718a3"))}">${((['all','deposit','withdraw'] as const).map((filter,i)=>`<button type="button" data-filter="${filter}" aria-pressed="${state.filter===filter}">${[tr("m5c55a67935"),tr("m2c363db2ea"),tr("mdf9d5cbb40")][i]}</button>`).join(''))}</div><div class="account-empty account-records-empty">${(icon('≡'))}<h3>${(th("m8889961804"))}</h3><p>${(th("m83508b8d41"))}</p></div>`;
}
function profile(session:AccountSession):string {
 return `<div class="account-profile-avatar" aria-hidden="true">${(e(session.user!.email[0].toUpperCase()))}</div><h3 class="account-profile-email">${(e(session.user!.email))}</h3>
 <dl class="account-costs"><div><dt>${(th("m42dff475ce"))}</dt><dd class="account-wrap">${(e(session.user!.id))}</dd></div><div><dt>${(th("m80527b7d0f"))}</dt><dd>${(session.user!.authProvider==='google'?tr("m1655dee20e"):session.delivery==='local'?tr("m7cc4b8e89d"):tr("m3acdd163e6"))}</dd></div></dl>
 <div class="account-security"><h3>${(th("m025ce93847"))}</h3><p>${(th("m955f05dd6f"))}</p></div><button class="account-secondary" type="button" data-action="logout">${(th("m3ab8cc1593"))}</button>`;
}
export function accountView(state:AccountState):string {
 const message=`${state.error?`<p class="account-error" role="alert">${e(trText(state.error))}</p>`:''}${state.notice?`<p class="account-notice" role="status">${e(trText(state.notice))}</p>`:''}`;
 if(state.loading)return `<div class="account-empty" role="status">${(th("m1e22b7dc30"))}</div>`;
 if(!state.session?.authenticated)return message+authenticationView(state);
 const content=state.view==='overview'?overview():state.view==='deposit'?deposit():state.view==='withdraw'?withdraw():state.view==='records'?records(state):profile(state.session);
 return message+content;
}

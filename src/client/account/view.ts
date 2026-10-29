import type {AccountSession} from '../../shared/account.ts';
import {escapeHtml as e} from '../render/html.ts';
export type AccountView='overview'|'deposit'|'withdraw'|'records'|'profile';
export interface AccountState {session:AccountSession|null;view:AccountView;loading:boolean;busy:boolean;error:string;notice:string;email:string;code:string;challengeId:string;codeExpiresAt:string;resendAt:number;filter:'all'|'deposit'|'withdraw';}
export const emptyAccountState=():AccountState=>({session:null,view:'overview',loading:false,busy:false,error:'',notice:'',email:'',code:'',challengeId:'',codeExpiresAt:'',resendAt:0,filter:'all'});
const icon=(text:string)=>`<span class="account-icon" aria-hidden="true">${text}</span>`;
const paused=(name:string)=>`<div class="funding-paused">${icon('◷')}<h3>暂未开放${name}</h3><p>币种、网络和平台钱包尚未配置。配置完成后会在这里显示可用信息。</p></div>`;
function login(state:AccountState):string {
 const local=state.session?.delivery==='local';
 return `<div class="account-intro"><span class="account-eyebrow">YOUR TRADING SPACE</span><h3>邮箱登录</h3><p>登录后查看账户、资金与充值提现记录。</p></div>
 ${local?'<div class="account-notice">本地联调模式：验证码显示在服务终端，未发送真实邮件；此模式不验证邮箱归属。</div>':''}
 ${state.challengeId?`<div class="account-email-sent"><span>${e(state.email)}</span><button class="account-text-button" type="button" data-action="change-email" ${state.busy?'disabled':''}>更换邮箱</button></div>
 <form data-form="verify"><label for="accountCode">登录验证码</label><input id="accountCode" name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" placeholder="输入 6 位验证码" value="${e(state.code)}" required ${state.busy?'disabled':''}/><button class="account-primary" type="submit" ${state.busy?'disabled':''}>${state.busy?'正在验证…':'登录 / 创建账户'}</button></form>
 <p class="account-footnote" id="codeExpiry">验证码 5 分钟内有效${state.codeExpiresAt?`，有效至 ${e(new Date(state.codeExpiresAt).toLocaleTimeString('zh-CN',{hour12:false}))}`:''}。过期后请重新发送。</p>
 <button class="account-text-button" id="resendCode" type="button" data-action="resend" ${state.busy?'disabled':''}>重新发送验证码</button>`:
 `<form data-form="email"><label for="accountEmail">邮箱地址</label><input id="accountEmail" name="email" type="email" maxlength="254" autocomplete="email" placeholder="you@example.com" value="${e(state.email)}" required ${state.busy?'disabled':''}/><button class="account-primary" type="submit" ${state.busy?'disabled':''}>${state.busy?'正在发送…':'获取验证码'}</button></form>`}
 <p class="account-footnote">首次验证后自动创建账户。真实资金账户从 0 开始，与办公室模拟资金独立。</p>`;
}
function overview():string {
 return `<div class="account-balance"><div class="account-balance-top"><span>账户余额</span><span class="account-status">资金服务待开通</span></div><strong>0.00 <small>—</small></strong><p>币种与网络待配置</p><div class="account-balance-split"><span>可用余额 <b>0.00</b></span><span>冻结余额 <b>0.00</b></span></div></div>
 <div class="account-actions"><button type="button" data-view="deposit">${icon('↓')}充值</button><button type="button" data-view="withdraw">${icon('↑')}提现</button></div>
 <div class="account-notice">真实资金账户尚未开放。办公室使用独立模拟资金，模拟本金和收益不能充值或提现。</div>
 <button class="account-menu" type="button" data-view="records"><span>${icon('≡')}资金记录</span><span aria-hidden="true">›</span></button>
 <button class="account-menu" type="button" data-view="profile"><span>${icon('◉')}我的账户</span><span aria-hidden="true">›</span></button>
 <div class="account-section-title"><h3>最近记录</h3><button type="button" class="account-text-button" data-view="records">查看全部</button></div><div class="account-empty">暂无资金记录</div>`;
}
function deposit():string {
 return `<div class="account-asset-chip">币种 <b>待配置</b><span>网络 <b>待配置</b></span></div>${paused('充值')}
 <div class="account-address-placeholder"><span aria-hidden="true">▦</span><p>开通后显示专属充值地址与二维码</p></div>
 <button class="account-primary" type="button" disabled>充值暂未开放</button><p class="account-footnote">请勿向任何占位地址转账。平台只会在确认到账后更新余额。</p><button class="account-text-button" data-view="records" type="button">查看充值记录</button>`;
}
function withdraw():string {
 return `<div class="account-asset-chip">币种 <b>待配置</b><span>网络 <b>待配置</b></span></div>${paused('提现')}
 <div class="account-form"><label for="withdrawAddress">收款地址</label><input id="withdrawAddress" placeholder="网络开通后可填写" disabled/><label for="withdrawAmount">到账金额 <small>可用余额 0.00</small></label><div class="account-amount-input"><input id="withdrawAmount" inputmode="decimal" placeholder="0.00" disabled/><button type="button" disabled>最大</button></div></div>
 <dl class="account-costs"><div><dt>到账金额</dt><dd>—</dd></div><div><dt>提现手续费</dt><dd>—</dd></div><div><dt>预计冻结</dt><dd>—</dd></div></dl><button class="account-primary" type="button" disabled>提现暂未开放</button><p class="account-footnote">开通后需完成身份验证并提交审核。审核、发送和链上确认会分别显示进度。</p>`;
}
function records(state:AccountState):string {
 return `<div class="account-filters" aria-label="资金记录类型">${(['all','deposit','withdraw'] as const).map((filter,i)=>`<button type="button" data-filter="${filter}" aria-pressed="${state.filter===filter}">${['全部','充值','提现'][i]}</button>`).join('')}</div><div class="account-empty account-records-empty">${icon('≡')}<h3>暂无资金记录</h3><p>充值、提现及处理进度将在这里显示。</p></div>`;
}
function profile(session:AccountSession):string {
 return `<div class="account-profile-avatar" aria-hidden="true">${e(session.user!.email[0].toUpperCase())}</div><h3 class="account-profile-email">${e(session.user!.email)}</h3>
 <dl class="account-costs"><div><dt>用户编号</dt><dd class="account-wrap">${e(session.user!.id)}</dd></div><div><dt>登录方式</dt><dd>${session.delivery==='local'?'本地验证码联调':'邮箱验证码'}</dd></div></dl>
 <div class="account-security"><h3>账户安全</h3><p>提现开放前需接入二次验证及安全保护。当前尚未开放真实收付款。</p></div><button class="account-secondary" type="button" data-action="logout">退出登录</button>`;
}
export function accountView(state:AccountState):string {
 const message=`${state.error?`<p class="account-error" role="alert">${e(state.error)}</p>`:''}${state.notice?`<p class="account-notice" role="status">${e(state.notice)}</p>`:''}`;
 if(state.loading)return '<div class="account-empty" role="status">正在读取账户…</div>';
 if(!state.session?.authenticated)return message+login(state);
 const content=state.view==='overview'?overview():state.view==='deposit'?deposit():state.view==='withdraw'?withdraw():state.view==='records'?records(state):profile(state.session);
 return message+content;
}

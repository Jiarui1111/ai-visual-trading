import test from 'node:test';
import assert from 'node:assert/strict';
import {accountView,emptyAccountState} from '../src/client/account/view.ts';
import {isAccountSession} from '../src/shared/accountValidation.ts';
import {unavailableFunding} from '../src/shared/account.ts';
test('account drawer exposes email login and clearly labels local delivery without an invented code',()=>{
 const state=emptyAccountState();state.session={authenticated:false,user:null,delivery:'local',funding:unavailableFunding()};
 const html=accountView(state);assert.match(html,/使用 Google 账号登录/);assert.match(html,/立即注册/);assert.doesNotMatch(html,/首次验证后自动创建/);assert.match(html,/服务终端/);assert.match(html,/type="email"/);assert.doesNotMatch(html,/123456/);
 state.challengeId='challenge';state.codeExpiresAt=new Date(Date.now()+300000).toISOString();assert.match(accountView(state),/5 分钟内有效/);
 state.error='<script>bad()</script>';assert.doesNotMatch(accountView(state),/<script>/);
});
test('authenticated funding states never expose addresses, fake money or enabled payout controls',()=>{
 const state=emptyAccountState();state.session={authenticated:true,user:{id:'user-a',email:'a@example.com',createdAt:new Date().toISOString()},delivery:'local',funding:unavailableFunding()};
 const home=accountView(state);assert.match(home,/模拟账户/);assert.match(home,/data-navigate="\/office"/);assert.match(home,/data-view="deposit"/);assert.doesNotMatch(home,/1,000|1000/);
 state.view='deposit';assert.match(accountView(state),/收款信息暂不可用/);assert.doesNotMatch(accountView(state),/data-address|<img/);
 state.view='withdraw';assert.match(accountView(state),/disabled/);assert.match(accountView(state),/未开放提现/);
 state.view='records';assert.match(accountView(state),/暂无资金记录/);
});
test('wire contract rejects invented funded assets and mismatched authentication identity',()=>{
 const s={authenticated:false,user:null,delivery:'local',funding:unavailableFunding()};
 assert.equal(isAccountSession(s),true);assert.equal(isAccountSession({...s,authenticated:true}),false);
 assert.equal(isAccountSession({...s,funding:{...s.funding,enabled:true,availableUnits:'1000'}}),false);
 assert.equal(isAccountSession({...s,funding:{...s.funding,records:[{}]}}),false);
});


test('login and registration have separate provider actions and mode switch controls',()=>{
 const state=emptyAccountState();state.authMode='register';
 const html=accountView(state);assert.match(html,/使用 Google 账号注册/);assert.match(html,/立即登录/);assert.match(html,/data-auth-mode="login"/);
 state.authMode='login';assert.match(accountView(state),/data-auth-mode="register"/);
});

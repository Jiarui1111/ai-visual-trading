import test from 'node:test';
import assert from 'node:assert/strict';
import {readGoogleReturn,validateGoogleAuthorizationUrl} from '../src/client/account/google.ts';
import {accountView,emptyAccountState} from '../src/client/account/view.ts';
import {isAccountSession} from '../src/shared/accountValidation.ts';
import {unavailableFunding} from '../src/shared/account.ts';

test('Google client only navigates to Google authorization endpoint',()=>{
 const good='https://accounts.google.com/o/oauth2/v2/auth?state=abc';assert.equal(validateGoogleAuthorizationUrl({authorizationUrl:good}),good);
 for(const authorizationUrl of ['https://evil.test/','javascript:alert(1)','https://accounts.google.com.evil.test/o/oauth2/v2/auth','https://accounts.google.com/other','https://evil@accounts.google.com/o/oauth2/v2/auth'])assert.throws(()=>validateGoogleAuthorizationUrl({authorizationUrl}));
 assert.throws(()=>validateGoogleAuthorizationUrl({}));
});
test('Google callback uses fixed messages, clears callback parameters and preserves replay mode',()=>{
 assert.equal(readGoogleReturn('?mode=replay'),null);
 const success=readGoogleReturn('?mode=replay&google_auth=success&purpose=register')!;
 assert.equal(success.purpose,'register');assert.match(success.notice,/注册成功/);assert.equal(success.error,'');assert.equal(success.cleanSearch,'?mode=replay');
 const unknown=readGoogleReturn('?google_auth=%3Cscript%3E&purpose=evil')!;
 assert.equal(unknown.purpose,'login');assert.doesNotMatch(unknown.error,/<script>/);
 assert.match(readGoogleReturn('?google_auth=google_account_not_found&purpose=login')!.error,/注册/);
 assert.match(readGoogleReturn('?google_auth=google_email_conflict&purpose=register')!.error,/邮箱/);
 assert.match(readGoogleReturn('?google_auth=invalid_google_state&purpose=login')!.error,/已过期或浏览器状态已变化/);
});
test('Google session presentation labels the real login method and validates new fields',()=>{
 const state=emptyAccountState();state.view='profile';
 state.session={authenticated:true,user:{id:'id',email:'g@gmail.com',createdAt:new Date().toISOString(),authProvider:'google'},delivery:'local',funding:unavailableFunding(),googleConfigured:true};
 assert.match(accountView(state),/Google 账号/);assert.doesNotMatch(accountView(state),/本地验证码联调/);
 assert.equal(isAccountSession(state.session),true);
 assert.equal(isAccountSession({...state.session,googleConfigured:'secret'}),false);
 assert.equal(isAccountSession({...state.session,user:{...state.session.user,authProvider:'evil'}}),false);
});

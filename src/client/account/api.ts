import {tr,th,trText,getLocale,formatNumber,formatDate} from '../i18n/index.ts';
import {isAccountSession,isAccountUser} from '../../shared/accountValidation.ts';
import type {AccountSession,AuthenticationPurpose} from '../../shared/account.ts';
import {validateGoogleAuthorizationUrl} from './google.ts';
const messages:Record<string,string>={account_not_found:'该邮箱尚未注册，请先选择立即注册。',account_exists:'该邮箱已注册，请切换到登录。',rate_limited:'请求过于频繁，请稍后再试。',invalid_email:'请输入有效的邮箱地址。',invalid_code:'验证码错误、已使用或已过期，请检查后重试。',email_delivery_unavailable:'邮件服务暂不可用，请稍后再试或联系运营。',account_unavailable:'账户服务暂不可用，请确认已更新并启动后台。',invalid_origin:'访问地址与服务配置不一致，请使用配置的访问地址。',login_required:'登录已失效，请重新验证邮箱。'};
async function request(path:string,body?:unknown):Promise<unknown> {
 const response=await fetch(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',headers:body===undefined?{}:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)});
 const data:unknown=await response.json();
 if(!response.ok){const code=typeof data==='object'&&data!==null&&'error'in data?String(data.error):'';throw new Error((messages[code]?trText(messages[code]):undefined)??tr("mbadd38a9a7"));}
 return data;
}
export async function getAccountSession():Promise<AccountSession>{const data=await request('/api/account/session');if(!isAccountSession(data))throw Error(tr("mf8f3ac9341"));return data;}
export async function sendAccountCode(email:string,purpose:AuthenticationPurpose){
 const value=await request('/api/account/code',{email,purpose});
 if(!value||typeof value!=='object'||!('challengeId'in value)||typeof value.challengeId!=='string'||!('expiresAt'in value)||typeof value.expiresAt!=='string'||!Number.isFinite(Date.parse(value.expiresAt))||!('delivery'in value)||!['local','resend'].includes(String(value.delivery)))throw Error(tr("m85e989a2d6"));
 return {challengeId:value.challengeId,expiresAt:value.expiresAt,delivery:value.delivery as 'local'|'resend'};
}
export async function verifyAccountCode(challengeId:string,email:string,code:string,purpose:AuthenticationPurpose):Promise<void>{const data=await request(purpose==='register'?'/api/account/register':'/api/account/login',{challengeId,email,code});if(!data||typeof data!=='object'||!('user'in data)||!isAccountUser(data.user))throw Error(tr("md65ab9e179"));}
export async function logoutAccount():Promise<void>{await request('/api/account/logout',{});}
export async function startGoogleAuthentication(purpose:AuthenticationPurpose):Promise<string>{return validateGoogleAuthorizationUrl(await request('/api/account/google/start',{purpose}));}

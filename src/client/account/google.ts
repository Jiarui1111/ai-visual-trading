import {tr,th,trText,getLocale,formatNumber,formatDate} from '../i18n/index.ts';
import type {AuthenticationPurpose} from '../../shared/account.ts';

export function validateGoogleAuthorizationUrl(data:unknown):string {
 if(!data||typeof data!=='object'||!('authorizationUrl'in data)||typeof data.authorizationUrl!=='string')throw Error(tr("m328b5889f5"));
 const url=new URL(data.authorizationUrl);
 if(url.origin!=='https://accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth'||url.username||url.password||url.hash)throw Error(tr("m328b5889f5"));
 return url.href;
}
const errors:Record<string,string>={
 invalid_google_state:'Google 授权已过期或浏览器状态已变化，请在此页面重新点击 Google 登录或注册。',
 google_cancelled:'已取消 Google 授权，你可以重新选择登录方式。',
 google_account_not_found:'该 Google 账号尚未注册，请先选择立即注册，再使用 Google 账号注册。',
 account_exists:'该账号已注册，请切换到登录。',
 google_email_conflict:'该邮箱已有账户，请使用邮箱验证码登录。Google 身份不会自动合并到已有账户。',
 google_authentication_failed:'Google 登录未完成，请重新发起授权；如果持续失败，请检查后台网络和 Google 配置。',
};
export interface GoogleReturn {purpose:AuthenticationPurpose;notice:string;error:string;cleanSearch:string;}
export function readGoogleReturn(search:string):GoogleReturn|null {
 const params=new URLSearchParams(search);if(!params.has('google_auth'))return null;
 const result=params.get('google_auth')??'';const purpose=params.get('purpose')==='register'?'register':'login';
 params.delete('google_auth');params.delete('purpose');
 return {purpose,notice:result==='success'?purpose==='register'?tr("me06c75dddc"):tr("m354d6e5f06"):'',
  error:result==='success'?'':(errors[result]?trText(errors[result]):undefined)??tr("m964a5832ff"),cleanSearch:params.size?'?'+params.toString():''};
}

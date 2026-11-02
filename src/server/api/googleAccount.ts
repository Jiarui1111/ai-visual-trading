import {AccountError} from '../../shared/account.ts';
import type {AccountApplication} from '../identity/application.ts';
import {logger} from '../logging/logger.ts';

export async function googleCallback(url:URL,binding:string,oldToken:string,app:AccountApplication):Promise<Response>{
 try{return await completeCallback(url,binding,oldToken,app);}
 catch(error){
  if(!(error instanceof AccountError)||error.code!=='invalid_google_state')throw error;
  logger.log('warn','account.google.callback',{code:'invalid_google_state'});
  // An unverified callback must not clear the cookie for a newer flow or choose its purpose.
  return new Response(null,{status:303,headers:{'Cache-Control':'no-store',Location:'/?google_auth=invalid_google_state&purpose=login'}});
 }
}
async function completeCallback(url:URL,binding:string,oldToken:string,app:AccountApplication):Promise<Response>{
 for(const key of ['state','code','error'])if(url.searchParams.getAll(key).length>1)throw new AccountError('invalid_google_state');
 const state=url.searchParams.get('state')??'',code=url.searchParams.get('code')??'';
 if(code.length>4096||url.searchParams.has('code')&&url.searchParams.has('error'))throw new AccountError('invalid_google_state');
 const outcome=await app.finishGoogle(state,binding,code,url.searchParams.has('error'));
 const headers=new Headers({'Cache-Control':'no-store',Location:`/?google_auth=${outcome.result}&purpose=${outcome.purpose}`});
 const suffix=`; Path=/; HttpOnly${app.config.secure?'; Secure':''}`;
 headers.append('Set-Cookie',`${app.config.secure?'__Host-ai_google_flow':'ai_google_flow'}=; Max-Age=0; SameSite=Lax${suffix}`);
 if(outcome.token){
  app.store.logout(oldToken);
  headers.append('Set-Cookie',`${app.config.secure?'__Host-ai_session':'ai_session'}=${outcome.token}; Max-Age=604800; SameSite=Strict${suffix}`);
 }
 logger.log(outcome.token?'info':'warn','account.google.callback',{status:outcome.purpose,code:outcome.result});
 return new Response(null,{status:303,headers});
}

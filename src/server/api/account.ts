import type {IncomingMessage} from 'node:http';
import {AccountError,unavailableFunding} from '../../shared/account.ts';
import type {AccountApplication} from '../identity/application.ts';
import {tokenFrom,readBody} from './accountHttp.ts';
import {googleCallback} from './googleAccount.ts';

const json=(body:unknown,status=200,headers:Record<string,string>={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store',...headers}});
export async function handleAccountRequest(request:IncomingMessage,url:URL,app?:AccountApplication):Promise<Response|null> {
 const path=url.pathname;if(!path.startsWith('/api/account/')&&path!=='/api/funding'&&!path.startsWith('/api/funding/'))return null;
 try{
  if(!app)throw new AccountError('account_unavailable',503);
  const expected=new URL(app.config.origin);
  if(request.headers.host!==expected.host)throw new AccountError('invalid_origin',403);
  const method=request.method??'GET',name=app.config.secure?'__Host-ai_session':'ai_session';
  const token=tokenFrom(request,name);
  if(method==='GET'){
   if(path==='/api/account/google/callback')return await googleCallback(url,tokenFrom(request,app.config.secure?'__Host-ai_google_flow':'ai_google_flow'),token,app);
   const session=app.session(token);
   if(path==='/api/account/session')return json(session);
   if(path==='/api/funding'||path==='/api/funding/records'||path==='/api/funding/deposit'){
    if(!session.authenticated)throw new AccountError('login_required',401);
    return json(unavailableFunding());
   }
   return json({error:'not_found'},404);
  }
  if(method!=='POST')return json({error:'method_not_allowed'},405,{Allow:'GET, POST'});
  if(request.headers.origin!==app.config.origin)throw new AccountError('invalid_origin',403);
  const body=await readBody(request);
  if(path==='/api/account/google/start'){
   if(body.purpose!=='login'&&body.purpose!=='register')throw new AccountError('invalid_request');
   const flow=app.startGoogle(body.purpose,request.socket.remoteAddress??'unknown');
   const cookie=`${app.config.secure?'__Host-ai_google_flow':'ai_google_flow'}=${flow.binding}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${app.config.secure?'; Secure':''}`;
   return json({authorizationUrl:flow.authorizationUrl},200,{'Set-Cookie':cookie});
  }
  if(path==='/api/account/code'){
   if(body.purpose!=='login'&&body.purpose!=='register')throw new AccountError('invalid_request');
   return json(await app.requestCode(body.email,request.socket.remoteAddress??'unknown',body.purpose));
  }
  if(path==='/api/account/login'||path==='/api/account/register'){
   if(typeof body.challengeId!=='string'||body.challengeId.length>100||typeof body.code!=='string'||!/^[0-9]{6}$/.test(body.code))throw new AccountError('invalid_code',401);
   const login=path==='/api/account/register'?app.register(body.challengeId,body.email,body.code):app.login(body.challengeId,body.email,body.code);
   const cookie=`${name}=${login.token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800${app.config.secure?'; Secure':''}`;
   return json({user:login.user},200,{'Set-Cookie':cookie});
  }
  if(path==='/api/account/logout'){
   app.store.logout(token);return json({ok:true},200,{'Set-Cookie':`${name}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${app.config.secure?'; Secure':''}`});
  }
  if(path==='/api/funding/withdrawals'){
   if(!app.session(token).authenticated)throw new AccountError('login_required',401);
   throw new AccountError('funding_not_available',503);
  }
  return json({error:'not_found'},404);
 }catch(error){
  if(error instanceof AccountError)return json({error:error.code},error.status);
  return json({error:'account_request_failed'},500);
 }
}

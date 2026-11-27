import type {IncomingMessage} from 'node:http';
import {AccountError,type AccountUser} from '../../shared/account.ts';
import type {AdminApplication} from '../admin/application.ts';
import type {AccountApplication} from '../identity/application.ts';
import type {WithdrawalService} from '../withdrawals/service.ts';
import {readBody} from './accountHttp.ts';
import {isNetwork,isSymbol} from '../../shared/funding/types.ts';

const cookiePath='/api/admin';
const maxAgeSeconds=8*60*60;

function cookieName(secure:boolean):string{return secure?'__Secure-ai_admin':'ai_admin';}
function adminToken(request:IncomingMessage,secure:boolean):string{
  const name=cookieName(secure),matches=(request.headers.cookie??'').split(';').map(part=>part.trim()).filter(part=>part.startsWith(name+'='));
  return matches.length===1?matches[0]!.slice(name.length+1):'';
}
function cookie(value:string,secure:boolean,maxAge=maxAgeSeconds):string{
  return `${cookieName(secure)}=${value}; Path=${cookiePath}; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure?'; Secure':''}`;
}
function sameOrigin(request:IncomingMessage,account:AccountApplication):boolean{
  return request.headers.host===new URL(account.config.origin).host&&request.headers.origin===account.config.origin;
}
function json(data:unknown,status=200,headers:HeadersInit={}):Response{return Response.json(data,{status,headers:{'Cache-Control':'no-store',...Object.fromEntries(new Headers(headers))}});}
function errorResponse(error:unknown):Response{
  if(error instanceof AccountError)return json({error:error.code},error.status);
  const code=error instanceof Error?error.message:'';
  if(code==='admin_invalid_credentials')return json({error:'invalid_credentials'},401);
  if(code==='admin_rate_limited')return json({error:'rate_limited'},429);
  if(code==='admin_invalid_request')return json({error:'invalid_request'},400);
  if(code==='admin_data_integrity'||code==='funding_admin_data_invalid')return json({error:'data_unavailable'},503);
  if(['funding_invalid_credit','funding_invalid_amount','funding_asset_unavailable'].includes(code))return json({error:code},400);
  if(code==='funding_user_not_found')return json({error:code},404);
  if(['funding_credit_conflict','funding_amount_overflow','funding_ledger_conflict'].includes(code))return json({error:code},409);
  if(/^withdrawal_[a-z_]+$/.test(code))return json({error:code},code==='withdrawal_forbidden'?403:code==='withdrawal_not_found'?404:code==='withdrawal_rate_limited'?429:code==='withdrawal_unavailable'||code==='withdrawal_delivery_unavailable'?503:409);
  return json({error:'admin_unavailable'},503);
}
function text(body:Record<string,unknown>,key:string,max:number,optional=false):string{
  const value=body[key];
  if(optional&&value===undefined)return '';
  if(typeof value!=='string'||value.length>max||!optional&&!value.length)throw new AccountError('invalid_request');
  return value;
}
function allowFields(body:Record<string,unknown>,fields:string[]):void{
  if(Object.keys(body).some(key=>!fields.includes(key)))throw new AccountError('invalid_request');
}

export async function handleAdminRequest(request:IncomingMessage,url:URL,admin?:AdminApplication,account?:AccountApplication,withdrawals?:WithdrawalService):Promise<Response|null>{
  if(!url.pathname.startsWith('/api/admin/'))return null;
  if(!admin?.auth||!account)return json({error:'admin_unavailable'},503);
  const secure=account.config.secure,token=adminToken(request,secure),path=url.pathname;
  try{
    if(request.method==='POST'&&path==='/api/admin/auth/login'){
      if(!sameOrigin(request,account))throw new AccountError('invalid_origin',403);
      const body=await readBody(request);allowFields(body,['username','password']);
      const result=await admin.auth.login(body.username,body.password,request.socket.remoteAddress??'unknown');
      const response=json({authenticated:true,username:result.session.username,csrfToken:result.csrfToken,expiresAt:new Date(result.session.expiresAt).toISOString()});
      response.headers.append('Set-Cookie',cookie(result.token,secure));return response;
    }

    const session=token?admin.auth.authenticate(token):null;
    if(request.method==='GET'&&path==='/api/admin/auth/session'){
      if(!session)return json({authenticated:false},401);
      const csrfToken=admin.auth.issueCsrf(token);
      if(!csrfToken)return json({authenticated:false},401);
      return json({authenticated:true,username:session.username,csrfToken,expiresAt:new Date(session.expiresAt).toISOString()});
    }
    if(!session)return json({error:'admin_login_required'},401);
    if(request.method==='GET'&&admin.queries){
      if(path==='/api/admin/users')return json(admin.queries.users(url.searchParams));
      if(path==='/api/admin/deposits')return json(admin.queries.deposits(url.searchParams));
      if(path==='/api/admin/credits')return json(admin.queries.credits(url.searchParams));
      if(path==='/api/admin/funding-assets')return json({assets:admin.queries.fundingAssets()});
      if(path==='/api/admin/withdrawals')return json(admin.queries.withdrawalsPage(session,token,url.searchParams));
      const detail=/^\/api\/admin\/withdrawals\/([A-Za-z0-9_-]{8,100})$/.exec(path);
      if(detail)return json(admin.queries.withdrawalDetail(session,token,detail[1]!));
    }
    if(request.method!=='POST')throw new AccountError('method_not_allowed',405);
    if(!sameOrigin(request,account))throw new AccountError('invalid_origin',403);
    const csrf=request.headers['x-csrf-token'];
    if(typeof csrf!=='string'||!admin.auth.verifyCsrf(token,csrf))throw new AccountError('csrf_invalid',403);
    const body=await readBody(request);

    if(path==='/api/admin/auth/logout'){
      allowFields(body,[]);admin.auth.logout(token);
      const response=json({ok:true});response.headers.append('Set-Cookie',cookie('',secure,0));return response;
    }

    const creditMatch=/^\/api\/admin\/users\/([A-Za-z0-9_-]{8,100})\/credits$/.exec(path);
    if(creditMatch){
      allowFields(body,['network','symbol','amount','reason','requestId']);
      const actor=session.withdrawalActorId;
      if(!admin.queries)throw new Error('withdrawal_forbidden');
      const network=body.network,symbol=body.symbol;
      if(!isNetwork(network)||!isSymbol(symbol))throw new AccountError('invalid_request');
      const credit=admin.queries.credit(creditMatch[1]!,{actorId:actor,actorUsername:session.username,network,symbol,
        amount:text(body,'amount',100).trim(),reason:text(body,'reason',500).trim(),requestId:text(body,'requestId',36)});
      return json({credit},200);
    }

    const actor=session.withdrawalActorId;
    if(!withdrawals||!withdrawals.canAdmin(actor)||!admin.identity.adminUserById(actor))throw new Error('withdrawal_forbidden');
    const idMatch=/^\/api\/admin\/withdrawals\/([A-Za-z0-9_-]{8,100})\/(approve|pay|reject)$/.exec(path);
    if(!idMatch)throw new AccountError('not_found',404);
    const id=idMatch[1]!,action=idMatch[2]!;
    if(action==='approve'){allowFields(body,['reason']);return json(withdrawals.approve(actor,id,text(body,'reason',500)));}
    if(action==='pay'){allowFields(body,['reference','note']);return json(withdrawals.markPaid(actor,id,text(body,'reference',160),text(body,'note',500,true)));}
    allowFields(body,['reason']);return json(withdrawals.reject(actor,id,text(body,'reason',500)));
  }catch(error){return errorResponse(error);}
}

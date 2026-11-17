import type {IncomingMessage} from 'node:http';import {AccountError} from '../../shared/account.ts';import {isNetwork,isSymbol} from '../../shared/funding/types.ts';import type {AccountApplication} from '../identity/application.ts';import type {WithdrawalService} from '../withdrawals/service.ts';import {requestUser,tokenFrom,readBody} from './accountHttp.ts';
export async function handleWithdrawalRequest(request:IncomingMessage,url:URL,app?:AccountApplication,service?:WithdrawalService):Promise<Response|null>{
 const admin=url.pathname.startsWith('/api/admin/withdrawals');if(!admin&&!url.pathname.startsWith('/api/withdrawals'))return null;
 const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
 try{
  if(!app)throw new AccountError('account_unavailable',503);const user=requestUser(request,app);if(!service)throw new AccountError('withdrawal_unavailable',503);
  const token=tokenFrom(request,app.config.secure?'__Host-ai_session':'ai_session');
  if(request.method==='GET'){
   if(url.pathname==='/api/withdrawals')return json(service.view(user.id));
   if(url.pathname==='/api/admin/withdrawals')return json({requests:service.queue(user.id,token,Number(url.searchParams.get('offset')??0))});throw new AccountError('not_found',404);
  }
  if(request.method!=='POST')throw new AccountError('method_not_allowed',405);
  if(request.headers.origin!==app.config.origin)throw new AccountError('invalid_origin',403);
  if(admin)service.authorize(user.id,token);
  const b=await readBody(request);const text=(key:string,max=100)=>{const v=b[key];if(typeof v!=='string'||!v.length||v.length>max)throw new AccountError('invalid_request');return v;};
  if(url.pathname==='/api/withdrawals/quote'){if(!isNetwork(b.network)||!isSymbol(b.symbol))throw new AccountError('invalid_request');return json(service.quote(user.id,{network:b.network,symbol:b.symbol,address:text('address'),units:text('units')}));}
  if(url.pathname==='/api/withdrawals/code')return json(await service.challenge(user,text('quoteId'),'withdrawal'));
  if(url.pathname==='/api/withdrawals/submit')return json(service.submit(user.id,text('quoteId'),text('key'),text('challengeId'),text('code',6)),201);
  if(url.pathname==='/api/withdrawals/cancel')return json(service.cancel(user.id,text('id')));
  if(url.pathname==='/api/admin/withdrawals/code')return json(await service.challenge(user,'admin','admin'));
  if(url.pathname==='/api/admin/withdrawals/verify'){service.adminConfirm(user.id,token,text('challengeId'),text('code',6));return json({ok:true});}
  if(url.pathname==='/api/admin/withdrawals/review'){if(typeof b.approve!=='boolean')throw new AccountError('invalid_request');return json(service.review(user.id,token,text('id'),b.approve,text('reason',500)));}
  if(url.pathname==='/api/admin/withdrawals/claim')return json(await service.claim(user.id,token,text('id')));
  if(url.pathname==='/api/admin/withdrawals/resolve')return json(await service.resolve(user.id,token,text('id'),text('reason',500)));
  if(url.pathname==='/api/admin/withdrawals/register'){if(!Number.isSafeInteger(b.logIndex))throw new AccountError('invalid_request');return json(service.register(user.id,token,text('id'),text('hash'),Number(b.logIndex)));}
  throw new AccountError('not_found',404);
 }catch(e){if(e instanceof AccountError)return json({error:e.code},e.status);const code=e instanceof Error?e.message:'';const allowed=/^withdrawal_[a-z_]+$/.test(code)?code:'withdrawal_unavailable';return json({error:allowed},code==='withdrawal_forbidden'?403:code==='withdrawal_not_found'?404:code==='withdrawal_rate_limited'?429:code==='withdrawal_unavailable'||code==='withdrawal_delivery_unavailable'?503:409);}
}

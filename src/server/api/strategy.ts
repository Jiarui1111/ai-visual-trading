import type {IncomingMessage} from 'node:http';
import {AccountError} from '../../shared/account.ts';
import {STRATEGY_LIMITS} from '../../shared/strategy.ts';
import type {AccountApplication} from '../identity/application.ts';
import type {StrategyService} from '../strategy/service.ts';
import {requestUser,readBody} from './accountHttp.ts';
export async function handleStrategyRequest(request:IncomingMessage,url:URL,app?:AccountApplication,service?:StrategyService):Promise<Response|null>{
 const path=url.pathname;
 const legacy=path==='/api/observation'||path.startsWith('/api/observation/')||path==='/api/scenarios'||path.startsWith('/api/scenarios/');
 if(!path.startsWith('/api/strategy/')&&!(legacy&&app))return null;
 const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 try{
  if(!app)throw new AccountError('account_unavailable',503);
  const user=requestUser(request,app);if(legacy)return json({error:'use_private_strategy_api'},410);
  if(!service)throw new AccountError('strategy_unavailable',503);
  const method=request.method??'GET';
  if(method==='GET'){
   if(path==='/api/strategy/tasks')return json({tasks:service.list(user.id),limits:STRATEGY_LIMITS});
   const match=/^\/api\/strategy\/tasks\/([a-f0-9-]{36})(?:\/scans\/([a-f0-9-]{36}))?$/.exec(path);
   if(!match)throw new AccountError('strategy_not_found',404);
   if(match[2]){const run=service.getRun(user.id,match[1],match[2]);if(!run)throw new AccountError('strategy_not_found',404);return json(run);}
   return json(service.detail(user.id,match[1]));
  }
  if(method!=='POST')return json({error:'method_not_allowed'},405);
  if(request.headers.origin!==app.config.origin)throw new AccountError('invalid_origin',403);
  const body=await readBody(request);
  if(path==='/api/strategy/tasks'){
   if(typeof body.idempotencyKey!=='string')throw new AccountError('invalid_idempotency_key');
   return json({task:service.start(user.id,body.amount,body.idempotencyKey)},201);
  }
  const stop=/^\/api\/strategy\/tasks\/([a-f0-9-]{36})\/stop$/.exec(path);
  if(stop)return json({task:service.stop(user.id,stop[1])});
  throw new AccountError('strategy_not_found',404);
 }catch(error){return error instanceof AccountError?json({error:error.code},error.status):json({error:'strategy_request_failed'},500);}
}

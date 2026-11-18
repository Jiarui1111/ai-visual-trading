import type {FundingService} from '../funding/service.ts';
import {isNetwork,isSymbol,canAllocateAsset} from '../../shared/funding/types.ts';
import type {IncomingMessage} from 'node:http';
import {AccountError} from '../../shared/account.ts';
import {STRATEGY_LIMITS} from '../../shared/strategy.ts';
import type {AccountApplication} from '../identity/application.ts';
import type {StrategyService} from '../strategy/service.ts';
import {requestUser,readBody} from './accountHttp.ts';
export async function handleStrategyRequest(request:IncomingMessage,url:URL,app?:AccountApplication,service?:StrategyService,funding?:FundingService):Promise<Response|null>{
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
   if(path==='/api/strategy/tasks'){let assets:ReturnType<FundingService['view']>['assets']=[],fundingError:string|undefined;if(service.funded){try{assets=funding?.view(user.id).assets??[];}catch{fundingError='funded_ledger_inconsistent';}}return json({tasks:service.list(user.id),limits:STRATEGY_LIMITS,mode:service.funded?'funded':'paper',assets,...(fundingError?{fundingError}:{})});}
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
   if(service.funded){if(!isNetwork(body.network)||!isSymbol(body.symbol))throw new AccountError('funded_invalid_asset');if(!funding?.view(user.id).assets.some(a=>a.network===body.network&&a.symbol===body.symbol&&canAllocateAsset(a)))throw new AccountError('funded_asset_unavailable',503);return json({task:service.start(user.id,body.amount,body.idempotencyKey,{network:body.network,symbol:body.symbol})},201);}
   return json({task:service.start(user.id,body.amount,body.idempotencyKey)},201);
  }
  const sell=/^\/api\/strategy\/tasks\/([a-f0-9-]{36})\/sell$/.exec(path);
  if(sell){if(typeof body.idempotencyKey!=='string')throw new AccountError('invalid_idempotency_key');if(typeof body.positionId!=='string'||!body.positionId||body.positionId.length>300)throw new AccountError('funded_position_required');return json({task:service.sell(user.id,sell[1],body.idempotencyKey,body.positionId)});}
  const stop=/^\/api\/strategy\/tasks\/([a-f0-9-]{36})\/stop$/.exec(path);
  if(stop)return json({task:service.stop(user.id,stop[1])});
  throw new AccountError('strategy_not_found',404);
 }catch(error){return error instanceof AccountError?json({error:error.code},error.status):json({error:'strategy_request_failed'},500);}
}

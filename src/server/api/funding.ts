import type {IncomingMessage} from 'node:http';import {AccountError} from '../../shared/account.ts';
import {isNetwork,isSymbol} from '../../shared/funding/types.ts';import type {AccountApplication} from '../identity/application.ts';import type {FundingService} from '../funding/service.ts';import {requestUser,readBody} from './accountHttp.ts';
export async function handleFundingRequest(request:IncomingMessage,url:URL,app?:AccountApplication,funding?:FundingService):Promise<Response|null>{
 if(!funding||url.pathname!=='/api/funding'&&!url.pathname.startsWith('/api/funding/'))return null;
 const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
 try{
  if(!app)throw new AccountError('account_unavailable',503);const user=requestUser(request,app);
  if(request.method==='GET'&&['/api/funding','/api/funding/records','/api/funding/deposit'].includes(url.pathname))return json(funding.view(user.id));
  if(request.method!=='POST')throw new AccountError('not_found',404);
  if(request.headers.origin!==app.config.origin)throw new AccountError('invalid_origin',403);
  if(url.pathname==='/api/funding/addresses'){const body=await readBody(request);if(!isNetwork(body.network))throw new AccountError('invalid_request');await funding.allocate(user.id,body.network);return json(funding.view(user.id));}
  if(url.pathname!=='/api/funding/deposits')throw new AccountError('funding_not_available',503);
  const body=await readBody(request);if(!isNetwork(body.network)||!isSymbol(body.symbol)||typeof body.hash!=='string')throw new AccountError('invalid_request');
  funding.submit(user.id,body.network,body.symbol,body.hash);return json({queued:true},202);
 }catch(error){if(error instanceof AccountError)return json({error:error.code},error.status);
  const code=error instanceof Error?error.message:'';return json({error:['funding_not_configured','funding_invalid_hash','funding_rate_limited','funding_address_pool_empty'].includes(code)?code:'funding_unavailable'},code==='funding_invalid_hash'?400:code==='funding_rate_limited'?429:503);
 }
}

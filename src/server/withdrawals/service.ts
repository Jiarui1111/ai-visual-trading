import type {FundingStore} from '../funding/store.ts';
import type {FundingService} from '../funding/service.ts';
import type {FundingConfig,FundingNetwork,FundingSymbol} from '../../shared/funding/types.ts';
import {WithdrawalStore,type AdminWithdrawalPageOptions} from './store.ts';
import type {WithdrawalInput,WithdrawalPolicy} from '../../shared/withdrawals/types.ts';
import type {WithdrawalConfig} from './config.ts';
import type {WithdrawalDelivery} from './verification.ts';
import type {FundingRpc} from '../funding/rpc.ts';

const zeroFee='0';
const minimum='1';
const maximum='9'.repeat(78);

/** Withdrawals are requests for staff to pay outside the platform. No key or RPC is used to send funds. */
export class WithdrawalService {
 readonly store:WithdrawalStore;
 private networks:FundingConfig;

 constructor(store:FundingStore,funding:FundingService,networks:FundingConfig);
 constructor(store:FundingStore,funding:FundingService,networks:FundingConfig,_legacyConfig:WithdrawalConfig,_legacyDelivery:WithdrawalDelivery,_legacyRpc?:FundingRpc);
 constructor(store:FundingStore,_funding:FundingService,networks:FundingConfig,..._legacy:unknown[]){
  this.store=new WithdrawalStore(store);
  this.networks=networks;
 }

 private policies():WithdrawalPolicy[]{
  return this.networks.networks.flatMap(network=>network.assets.map(asset=>({
   network:network.id,...asset,
   feeUnits:zeroFee,minUnits:minimum,maxUnits:maximum,
  })));
 }

 view(owner:string){return {enabled:this.policies().length>0,admin:false,policies:this.policies(),requests:this.store.list(owner)};}

 private policy(network:FundingNetwork,symbol:FundingSymbol):WithdrawalPolicy{
  const policy=this.policies().find(item=>item.network===network&&item.symbol===symbol);
  const configured=this.networks.networks.find(item=>item.id===network)?.assets.find(item=>item.symbol===symbol);
  if(!policy||!configured||configured.contract!==policy.contract||configured.decimals!==policy.decimals)throw Error('withdrawal_unavailable');
  return policy;
 }

 quote(owner:string,input:WithdrawalInput){return this.store.quote(owner,input,this.policy(input.network,input.symbol),Date.now());}

 submit(owner:string,quoteId:string,key:string){
  const prior=this.store.retry(owner,key,quoteId);if(prior)return prior;
  const quote=this.store.getQuote(owner,quoteId,Date.now());
  const current=this.policy(quote.network,quote.symbol);
  if(quote.contract!==current.contract||quote.decimals!==current.decimals||quote.feeUnits!==current.feeUnits)throw Error('withdrawal_quote_expired');
  return this.store.create(owner,quoteId,key,Date.now());
 }

 cancel(owner:string,id:string){return this.store.cancel(owner,id,Date.now());}

 /** The admin API authenticates the operator with its standalone session and CSRF token. */
 canAdmin(actor:string):boolean{return /^[A-Za-z0-9_-]{1,100}$/.test(actor);}
 adminList(options:AdminWithdrawalPageOptions){return this.store.adminList(options);}
 adminDetail(id:string){return {request:this.store.adminGet(id),audit:this.store.adminAudit(id)};}
 approve(actor:string,id:string,reason:string){return this.store.review(actor,id,true,reason,Date.now());}
 markPaid(actor:string,id:string,reference:string,note:string){return this.store.markPaid(actor,id,reference,note,Date.now());}
 reject(actor:string,id:string,reason:string){return this.store.reject(actor,id,reason,Date.now());}
}

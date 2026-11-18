import {AddressPool} from './addressPool.ts';
import {isRecord} from '../../shared/judgmentValidation.ts';
import type {FundingConfig,FundingView,FundingNetworkConfig,FundingNetwork,FundingSymbol} from '../../shared/funding/types.ts';
import {FundingStore} from './store.ts';import {fundingRpc,rpcHeight,type FundingRpc} from './rpc.ts';import {scanAddress} from './scanner.ts';import {evmDeposits} from './receipts.ts';
import {logger} from '../logging/logger.ts';
export class FundingService {
 strategyMode:'paper'|'funded'='paper';readonly addressPool:AddressPool;private store:FundingStore;private config:FundingConfig;private rpc:FundingRpc;private ready:string[]=[];
 private active:Promise<void>|null=null;private timer:ReturnType<typeof setTimeout>|null=null;private stopping=false;
 constructor(store:FundingStore,config:FundingConfig,rpc:FundingRpc=fundingRpc){this.store=store;this.addressPool=new AddressPool(store);this.config=config;this.rpc=rpc;this.reserveConfigured();}
 private reserveConfigured(){this.addressPool.reserve(this.config.networks.flatMap(n=>n.receivers.map(r=>({network:n.id,...r}))));}
 async allocate(owner:string,network:FundingNetwork){this.reserveConfigured();const n=this.config.networks.find(n=>n.id===network);if(!n)throw Error('funding_not_configured');const prior=this.store.binding(owner,network);if(prior)return prior;this.addressPool.attempt(owner,Date.now());const chain=rpcHeight(await this.rpc('eth_chainId',[],n));if(chain!==(network==='ethereum'?1:56))throw Error('funding_wrong_network');const height=rpcHeight(await this.rpc('eth_blockNumber',[],n));return this.addressPool.allocate(owner,network,height,Date.now());}
 view(owner:string):FundingView{const view=this.store.view(owner,this.ready);return {...view,strategyMode:this.strategyMode,assets:view.assets.map(a=>{const configured=this.config.networks.find(n=>n.id===a.network)?.assets.find(v=>v.symbol===a.symbol);return {...a,canAllocate:Boolean(configured&&configured.contract===a.contract&&configured.decimals===a.decimals&&this.store.binding(owner,a.network))};})};}
 submit(owner:string,network:FundingNetwork,symbol:FundingSymbol,hash:string):void{
  const asset=this.view(owner).assets.find(a=>a.network===network&&a.symbol===symbol&&a.ready);if(!asset)throw Error('funding_not_configured');
  if(!/^0x[0-9a-f]{64}$/i.test(hash))throw Error('funding_invalid_hash');
  this.store.queue(owner,network,symbol,hash.toLowerCase());
 }
 tick():Promise<void>{if(this.stopping)return Promise.resolve();if(!this.active)this.active=this.check().finally(()=>{this.active=null;});return this.active;}
 start():void{const loop=async()=>{await this.tick();if(!this.stopping)this.timer=setTimeout(()=>{void loop();},30000);};void loop();}
 async stop():Promise<void>{this.stopping=true;if(this.timer)clearTimeout(this.timer);await this.active;}
 private async check():Promise<void>{
  this.ready=[];try{this.reserveConfigured();}catch{logger.log('error','funding.config.failed',{code:'funding_address_conflict'});return;}
  for(const network of this.config.networks){if(this.stopping)return;try{
   const call=(m:string,p:unknown[])=>this.rpc(m,p,network);
    if(rpcHeight(await call('eth_chainId',[]))!==(network.id==='ethereum'?1:56))throw Error('funding_wrong_network');
    for(const asset of network.assets){const code=await call('eth_getCode',[asset.contract,'latest']);if(typeof code!=='string'||!/^0x[0-9a-f]+$/i.test(code)||code==='0x0')throw Error('funding_asset_metadata');
     if(rpcHeight(await call('eth_call',[{to:asset.contract,data:'0x313ce567'},'latest']))!==asset.decimals)throw Error('funding_asset_metadata');}
   const head=rpcHeight(await call('eth_blockNumber',[]));
   for(const asset of network.assets)this.store.asset(network.id,asset);
   for(const receiver of network.receivers)this.addressPool.allocate(receiver.userId,network.id,head,Date.now());
   for(const asset of network.assets)this.ready.push(network.id+':'+asset.symbol);
   for(const binding of this.store.bindings(network.id)){if(this.stopping)return;await scanAddress(this.store,network,binding,head,this.rpc);}
   for(const job of this.store.jobs(network.id)){if(this.stopping)return;try{const done=await this.verify(network,job.userId,job.symbol,job.hash,head);this.store.checked(job.id,done);}catch{this.store.checked(job.id);logger.log('error','funding.verify.failed',{source:network.id,code:'funding_verification_unavailable'});}}
  }catch{this.ready=this.ready.filter(key=>!key.startsWith(network.id+':'));logger.log('error','funding.scan.failed',{source:network.id,code:'funding_source_unavailable'});}}
 }
 private async verify(network:FundingNetworkConfig,owner:string,symbol:FundingSymbol,hash:string,head:number):Promise<boolean>{
  const asset=network.assets.find(a=>a.symbol===symbol),binding=this.store.binding(owner,network.id);if(!asset||!binding)return false;
  const call=(m:string,p:unknown[])=>this.rpc(m,p,network);
  const receipt=await call('eth_getTransactionReceipt',[hash]);if(receipt===null)return false;
  if(!isRecord(receipt))throw Error('funding_invalid_receipt');const height=rpcHeight(receipt.blockNumber);if(height>head-network.confirmations)return false;
  const block=await call('eth_getBlockByNumber',[receipt.blockNumber,false]);if(!isRecord(block)||typeof block.hash!=='string'||String(receipt.blockHash).toLowerCase()!==block.hash.toLowerCase())return false;
  for(const event of evmDeposits(receipt,{network:network.id,hash,receiver:binding.address,asset,after:binding.after,finalized:head-network.confirmations,canonicalHash:block.hash}))this.store.credit(owner,event);return true;
 }
}

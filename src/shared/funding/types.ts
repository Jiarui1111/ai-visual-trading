import {isRecord} from '../judgmentValidation.ts';
export const FUNDING_NETWORKS=['ethereum','bsc'] as const;
export type FundingNetwork=typeof FUNDING_NETWORKS[number];
export type FundingSymbol='USDT'|'USDC';
export interface FundingAsset {symbol:FundingSymbol;contract:string;decimals:6|18;}
export interface FundingNetworkConfig {id:FundingNetwork;rpcUrl:string;confirmations:number;assets:FundingAsset[];receivers:{userId:string;address:string}[];}
export interface FundingConfig {networks:FundingNetworkConfig[];}
export interface DepositEvent {id:string;network:FundingNetwork;symbol:FundingSymbol;contract:string;receiver:string;transactionHash:string;units:string;}
export interface FundingBalance extends FundingAsset {network:FundingNetwork;address:string|null;availableUnits:string;frozenUnits?:string;strategyUnits?:string;realizedPnlUnits?:string;ready:boolean;canAllocate?:boolean;}
export interface ChainFundingRecord extends DepositEvent {source?:'chain';createdAt:string;}
export interface AdminFundingRecord {id:string;source:'admin';network:FundingNetwork;symbol:FundingSymbol;units:string;reason:string;createdAt:string;}
export type FundingRecord=ChainFundingRecord|AdminFundingRecord;
export interface FundingView {assets:FundingBalance[];records:FundingRecord[];strategyMode?:'paper'|'funded';}
export const isNetwork=(v:unknown):v is FundingNetwork=>FUNDING_NETWORKS.includes(v as FundingNetwork);
export const isSymbol=(v:unknown):v is FundingSymbol=>v==='USDT'||v==='USDC';
export function positiveUnits(v:unknown):v is string{return typeof v==='string'&&/^[1-9]\d{0,77}$/.test(v);}
export function normalizeAddress(network:FundingNetwork,value:unknown):string {
 if(typeof value!=='string')throw Error('funding_invalid_address');
 if(!isNetwork(network)||!/^0x[0-9a-fA-F]{40}$/.test(value)||/^0x0{40}$/i.test(value))throw Error('funding_invalid_address');return value.toLowerCase();
}

export function parseUnits(value:string,decimals:number):string {
 if(![6,18].includes(decimals)||!new RegExp(`^(?:0|[1-9]\\d{0,59})(?:\\.\\d{1,${decimals}})?$`).test(value))throw Error('funding_invalid_amount');
 const [whole,fraction='']=value.split('.');const units=(BigInt(whole)*10n**BigInt(decimals)+BigInt(fraction.padEnd(decimals,'0'))).toString();
 if(!positiveUnits(units))throw Error('funding_invalid_amount');return units;
}
export function formatUnits(units:string,decimals:number):string {
 if(!/^\d{1,78}$/.test(units)||![6,18].includes(decimals))throw Error('funding_invalid_amount');
 const text=units.padStart(decimals+1,'0');return (text.slice(0,-decimals)+'.'+text.slice(-decimals)).replace(/\.?0+$/,'')||'0';
}
export function parseFundingConfig(value:unknown):FundingConfig {
 if(!isRecord(value)||!Array.isArray(value.networks)||value.networks.length>2)throw Error('funding_invalid_config');
 const ids=new Set<string>();const networks=value.networks.map(n=>{
  if(!isRecord(n)||!isNetwork(n.id)||ids.has(n.id)||typeof n.rpcUrl!=='string'||!Number.isInteger(n.confirmations)||Number(n.confirmations)<1||Number(n.confirmations)>10000||!Array.isArray(n.assets)||!n.assets.length||n.assets.length>2||!Array.isArray(n.receivers)||n.receivers.length>1000)throw Error('funding_invalid_config');
  ids.add(n.id);const id=n.id;const url=new URL(n.rpcUrl);if(url.protocol!=='https:'||url.username||url.password||url.hash)throw Error('funding_invalid_rpc');
  const symbols=new Set<string>();const assets=n.assets.map(a=>{
   if(!isRecord(a)||!isSymbol(a.symbol)||symbols.has(a.symbol)||![6,18].includes(Number(a.decimals))||typeof a.decimals!=='number')throw Error('funding_invalid_asset');symbols.add(a.symbol);
   return {symbol:a.symbol,contract:normalizeAddress(id,a.contract),decimals:a.decimals as 6|18};});
  if(new Set(assets.map(a=>a.contract)).size!==assets.length)throw Error('funding_invalid_asset');
  const owners=new Set<string>(),addresses=new Set<string>();const receivers=n.receivers.map(r=>{
   if(!isRecord(r)||typeof r.userId!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(r.userId)||owners.has(r.userId))throw Error('funding_invalid_owner');
   const address=normalizeAddress(id,r.address);if(addresses.has(address))throw Error('funding_address_shared');owners.add(r.userId);addresses.add(address);return {userId:r.userId,address};});
  return {id,rpcUrl:url.href,confirmations:Number(n.confirmations),assets,receivers};
 });return {networks};
}

/** Deposit availability and permission to allocate booked funds are independent. */
export const canAllocateAsset=(asset:FundingBalance):boolean=>asset.canAllocate??asset.ready;

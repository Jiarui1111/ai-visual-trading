import {isRecord} from '../../shared/judgmentValidation.ts';import {isNetwork,isSymbol,normalizeAddress,positiveUnits} from '../../shared/funding/types.ts';import type {WithdrawalPolicy} from '../../shared/withdrawals/types.ts';
export interface WithdrawalConfig {enabled:boolean;admins:string[];policies:WithdrawalPolicy[];}
export function readWithdrawalConfig(value:unknown,identity:{secure:boolean;delivery:string;resendKey:string;mailFrom:string}):WithdrawalConfig {
 if(value===undefined)return {enabled:false,admins:[],policies:[]};
 if(!isRecord(value)||!Array.isArray(value.admins)||!value.admins.length||value.admins.length>20||!value.admins.every(a=>typeof a==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(a))||!Array.isArray(value.policies)||!value.policies.length||value.policies.length>4)throw Error('withdrawal_invalid_config');
 const keys=new Set<string>();const policies=value.policies.map(p=>{
  if(!isRecord(p)||!isNetwork(p.network)||!isSymbol(p.symbol)||typeof p.decimals!=='number'||![6,18].includes(p.decimals)||typeof p.feeUnits!=='string'||!/^(0|[1-9]\d{0,77})$/.test(p.feeUnits)||!positiveUnits(p.minUnits)||!positiveUnits(p.maxUnits)||BigInt(p.maxUnits)<BigInt(p.minUnits)||BigInt(p.maxUnits)+BigInt(p.feeUnits)>=10n**78n||!Array.isArray(p.senders)||!p.senders.length||p.senders.length>20)throw Error('withdrawal_invalid_config');
  const key=p.network+':'+p.symbol;if(keys.has(key))throw Error('withdrawal_invalid_config');keys.add(key);return {network:p.network,symbol:p.symbol,contract:normalizeAddress(p.network,p.contract),decimals:p.decimals as 6|18,feeUnits:p.feeUnits,minUnits:p.minUnits,maxUnits:p.maxUnits,senders:p.senders.map(a=>normalizeAddress(p.network as 'ethereum'|'bsc',a))};
 });return {enabled:identity.secure&&identity.delivery==='resend'&&Boolean(identity.resendKey&&identity.mailFrom),admins:value.admins as string[],policies};
}

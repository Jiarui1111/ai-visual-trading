import {isRecord} from '../judgmentValidation.ts';import {isNetwork,isSymbol,normalizeAddress,positiveUnits,type FundingView} from './types.ts';
const units=(v:unknown)=>typeof v==='string'&&/^(?:0|[1-9]\d{0,77})$/.test(v);
export function isFundingView(value:unknown):value is FundingView {
 if(!isRecord(value)||value.strategyMode!==undefined&&!['paper','funded'].includes(String(value.strategyMode))||!Array.isArray(value.assets)||value.assets.length>4||!Array.isArray(value.records)||value.records.length>50)return false;
 const keys=new Set<string>();
 try{
  for(const a of value.assets){if(!isRecord(a)||!isNetwork(a.network)||!isSymbol(a.symbol)||![6,18].includes(Number(a.decimals))||typeof a.decimals!=='number'||typeof a.ready!=='boolean'||a.canAllocate!==undefined&&typeof a.canAllocate!=='boolean'||!units(a.availableUnits)||a.frozenUnits!==undefined&&!units(a.frozenUnits)||typeof a.contract!=='string')return false;
   if(a.strategyUnits!==undefined&&!units(a.strategyUnits)||a.realizedPnlUnits!==undefined&&(typeof a.realizedPnlUnits!=='string'||! /^-?(?:0|[1-9]\d{0,77})$/.test(a.realizedPnlUnits)))return false;
   const key=a.network+':'+a.symbol;if(keys.has(key))return false;keys.add(key);
   if(a.contract!==''&&normalizeAddress(a.network,a.contract)!==a.contract)return false;
   if(a.ready){if(!a.contract||normalizeAddress(a.network,a.address)!==a.address)return false;}else if(a.address!==null)return false;
  }
  const ids=new Set<string>();for(const r of value.records){if(!isRecord(r)||typeof r.id!=='string'||!r.id||r.id.length>500||ids.has(r.id)||!isNetwork(r.network)||!isSymbol(r.symbol)||!positiveUnits(r.units)||typeof r.createdAt!=='string'||!Number.isFinite(Date.parse(r.createdAt)))return false;
   if(r.source==='admin'){if(typeof r.reason!=='string'||!r.reason||r.reason.length>500||'transactionHash'in r||'contract'in r||'receiver'in r)return false;}
   else if((r.source!==undefined&&r.source!=='chain')||normalizeAddress(r.network,r.receiver)!==r.receiver||normalizeAddress(r.network,r.contract)!==r.contract||typeof r.transactionHash!=='string'||!(/^0x[0-9a-f]{64}$/i).test(r.transactionHash))return false;
   ids.add(r.id);
  }
 }catch{return false;}return true;
}

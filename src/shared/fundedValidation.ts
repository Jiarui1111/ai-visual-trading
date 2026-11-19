import {isRecord} from './judgmentValidation.ts';
import {isNetwork,isSymbol} from './funding/types.ts';
import {isPaperAccount} from './paperTradingValidation.ts';
import type {FundedAccountView} from './fundedStrategy.ts';
export function isFundedAccount(v:unknown):v is FundedAccountView{
 return isRecord(v)&&(v.pendingSellPositionIds===undefined||Array.isArray(v.pendingSellPositionIds)&&v.pendingSellPositionIds.every((id:unknown)=>typeof id==='string'&&id.length>0&&id.length<=300)&&new Set(v.pendingSellPositionIds).size===v.pendingSellPositionIds.length)&&v.kind==='funded'&&['run','sell','stop'].includes(String(v.control))&&typeof v.taskId==='string'&&/^[a-f0-9-]{36}$/.test(v.taskId)&&isRecord(v.funding)&&isNetwork(v.funding.network)&&isSymbol(v.funding.symbol)&&[6,18].includes(Number(v.funding.decimals))&&typeof v.funding.decimals==='number'&&typeof v.allocatedUnits==='string'&&/^[1-9]\d{0,77}$/.test(v.allocatedUnits)&&isPaperAccount(v.account)&&(v.settledAt===null||typeof v.settledAt==='string'&&Number.isFinite(Date.parse(v.settledAt)));
}

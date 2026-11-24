import type {PaperExitAssessment,PaperRiskState,PaperSale} from './paperTrading.ts';
import {isRecord} from './judgmentValidation.ts';
import {isPaperQuote} from './paperTradingValidation.ts';
import {PAPER_ENTRY_POLICY as entry,PAPER_EXIT_POLICY as policy} from './paperPolicy.ts';
import { hasValidOptionalGmgnImageUrl } from './tokenImage.ts';
const integer=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v);
const money=(v:unknown):v is number=>integer(v)&&v>=0;
const text=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=2000;
const date=(v:unknown):v is string=>text(v)&&Number.isFinite(Date.parse(v));
const ceil=(a:bigint,b:bigint)=>(a+b-1n)/b;
export function isExitAssessment(v:unknown):v is PaperExitAssessment {
 if(!isRecord(v)||v.policyVersion!==policy.version||!text(v.positionId)||!text(v.tokenId)||!date(v.checkedAt)||!isPaperQuote(v.quote)
  ||v.tokenId!==v.quote.tokenId||!['hold','stop_loss','take_profit','max_hold','manual_stop'].includes(String(v.reason))
  ||typeof v.quantityAtoms!=='string'||!/^[1-9]\d{0,79}$/.test(v.quantityAtoms)||typeof v.executionPricePicoUsd!=='string'||!/^[1-9]\d{0,24}$/.test(v.executionPricePicoUsd)
  ||!money(v.notionalMicros)||!money(v.feeMicros)||!money(v.creditMicros)||!money(v.costMicros)||v.costMicros===0||!integer(v.pnlMicros))return false;
 const t=Date.parse(v.checkedAt)-Date.parse(v.quote.fetchedAt);
 if(t<0||t>entry.quoteAgeMs)return false;
 const price=BigInt(v.quote.pricePicoUsd)*BigInt(10000-entry.slippageBps)/10000n;
 const gross=BigInt(v.quantityAtoms)*price/10n**24n,fee=ceil(gross*BigInt(entry.feeBps),10000n);
 const credit=gross-fee,cost=BigInt(v.costMicros);
 const stop=credit*10000n<=cost*BigInt(10000-policy.stopLossBps),profit=credit*10000n>=cost*BigInt(10000+policy.takeProfitBps);
 return price===BigInt(v.executionPricePicoUsd)&&gross>0n&&gross===BigInt(v.notionalMicros)&&fee===BigInt(v.feeMicros)
  &&credit>0n&&credit===BigInt(v.creditMicros)&&credit-cost===BigInt(v.pnlMicros)
  &&gross*10000n<=BigInt(v.quote.liquidityMicros)*BigInt(entry.liquidityBudgetBps)
  &&(v.reason==='manual_stop'||(stop?v.reason==='stop_loss':profit?v.reason==='take_profit':['hold','max_hold'].includes(String(v.reason))));
}
export function isPaperSale(v:unknown):v is PaperSale {
 return isExitAssessment(v)&&isRecord(v)&&v.reason!=='hold'&&v.id===`paper-sell:${v.positionId}`&&text(v.symbol)&&hasValidOptionalGmgnImageUrl(v)&&date(v.createdAt)
  &&v.createdAt===v.checkedAt&&money(v.cashAfterMicros);
}
export function isPaperRisk(v:unknown):v is PaperRiskState {
 if(!isRecord(v)||!['flat','holding','signal','sold','blocked','error'].includes(String(v.status))||!date(v.checkedAt)
  ||!(v.code===null||text(v.code))||v.assessment!==undefined&&!isExitAssessment(v.assessment))return false;
 if(['holding','signal','sold'].includes(String(v.status))&&!isExitAssessment(v.assessment))return false;
 if(v.status==='holding'&&v.assessment?.reason!=='hold')return false;
 if(['signal','sold'].includes(String(v.status))&&v.assessment?.reason==='hold')return false;
 return true;
}

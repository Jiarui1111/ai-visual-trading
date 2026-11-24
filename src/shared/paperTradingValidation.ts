import {openPositions} from './tradingAccount.ts';
import {entryIntent} from './batchTrading.ts';
import {isPaperLedger} from './paperLedger.ts';
import {isPaperSale,isPaperRisk} from './paperExitValidation.ts';
import type { ObservationRun } from './observation.ts';
import type { PaperAccountSnapshot, PaperBuyPlan, PaperEntryResult, PaperFill, PaperPosition, PaperQuote } from './paperTrading.ts';
import { isRecord } from './judgmentValidation.ts';
import { PAPER_ENTRY_POLICY as policy } from './paperPolicy.ts';
import { hasValidOptionalGmgnImageUrl } from './tokenImage.ts';
const text = (v: unknown, max = 200): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const date = (v: unknown): v is string => text(v,100) && Number.isFinite(Date.parse(v));
const money = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const positiveInteger = (v: unknown, maxDigits: number): v is string => typeof v === 'string' && new RegExp(`^[1-9]\\d{0,${maxDigits-1}}$`).test(v);
const price = (v: unknown): v is string => positiveInteger(v,25) && BigInt(v) <= 10n**24n;
const executionPrice = (v: unknown): v is string => positiveInteger(v,25) && BigInt(v) <= 10n**24n * BigInt(10000+policy.slippageBps) / 10000n;
const token = (v: unknown): v is string => text(v) && /^solana:[a-zA-Z0-9]+$/.test(v);
const ceil = (a: bigint,b: bigint) => (a+b-1n)/b;
export function isPaperQuote(v: unknown): v is PaperQuote {
  return isRecord(v) && v.source==='GMGN' && token(v.tokenId) && text(v.poolAddress,100)
    && /^[a-zA-Z0-9]+$/.test(v.poolAddress) && date(v.fetchedAt) && price(v.pricePicoUsd)
    && money(v.liquidityMicros);
}
export function isPaperBuyPlan(v: unknown): v is PaperBuyPlan {
  if (!isRecord(v) || !text(v.proposalId,100) || v.id!==`paper-plan:${v.proposalId}` || !text(v.runId) || !token(v.tokenId)
    || !text(v.symbol,1000) || !hasValidOptionalGmgnImageUrl(v) || v.policyVersion!==policy.version || !date(v.createdAt) || !date(v.proposalCreatedAt)
    || !money(v.accountVersion) || !money(v.cashBeforeMicros)
    || v.sizeFactor!==.6 && v.sizeFactor!==.24 || !isPaperQuote(v.quote) || v.quote.liquidityMicros<=policy.minimumLiquidityMicros || v.quote.tokenId!==v.tokenId
    || v.feeBps!==policy.feeBps || v.slippageBps!==policy.slippageBps || !executionPrice(v.executionPricePicoUsd) || !positiveInteger(v.quantityAtoms,80)
    || !money(v.budgetMicros) || !money(v.notionalMicros) || !money(v.feeMicros) || !money(v.debitMicros)) return false;
  const time=Date.parse(v.createdAt),proposal=Date.parse(v.proposalCreatedAt),quote=Date.parse(v.quote.fetchedAt);
  if (time<proposal || time-proposal>policy.proposalAgeMs || quote<proposal || time<quote || time-quote>policy.quoteAgeMs) return false;
  const cashLimit=BigInt(v.cashBeforeMicros)*BigInt(policy.cashBudgetBps)*(v.sizeFactor===.6?6000n:2400n)/100000000n;
  const liquidityLimit=BigInt(v.quote.liquidityMicros)*BigInt(policy.liquidityBudgetBps)/10000n;
  const budget=cashLimit<liquidityLimit?cashLimit:liquidityLimit;
  const execution=ceil(BigInt(v.quote.pricePicoUsd)*BigInt(10000+policy.slippageBps),10000n);
  const quantity=(budget*10000n/BigInt(10000+policy.feeBps))*10n**24n/execution;
  const notional=ceil(quantity*execution,10n**24n),fee=ceil(notional*BigInt(policy.feeBps),10000n);
  return budget>=BigInt(policy.minimumBudgetMicros) && BigInt(v.budgetMicros)===budget && quantity>0n
    && BigInt(v.executionPricePicoUsd)===execution && BigInt(v.quantityAtoms)===quantity
    && BigInt(v.notionalMicros)===notional && BigInt(v.feeMicros)===fee && BigInt(v.debitMicros)===notional+fee
    && v.debitMicros<=v.budgetMicros && v.debitMicros<=v.cashBeforeMicros;
}
export function isPaperFill(v: unknown): v is PaperFill {
  if(!isRecord(v) || !text(v.proposalId,100) || v.id!==`paper-buy:${v.proposalId}` || v.planId!==`paper-plan:${v.proposalId}`
    || !text(v.runId) || !token(v.tokenId) || !text(v.symbol,1000) || !hasValidOptionalGmgnImageUrl(v) || v.policyVersion!==policy.version || !date(v.createdAt)
    || !positiveInteger(v.quantityAtoms,80) || !executionPrice(v.executionPricePicoUsd)
    || !money(v.notionalMicros) || !money(v.feeMicros) || !money(v.debitMicros) || !money(v.cashAfterMicros)) return false;
  const n=ceil(BigInt(v.quantityAtoms)*BigInt(v.executionPricePicoUsd),10n**24n);
  return n===BigInt(v.notionalMicros) && BigInt(v.feeMicros)===ceil(n*BigInt(policy.feeBps),10000n)
    && v.debitMicros===v.notionalMicros+v.feeMicros && Number.isSafeInteger(v.cashAfterMicros+v.debitMicros);
}
function isPosition(v: unknown): v is PaperPosition {
  return isRecord(v) && text(v.id) && token(v.tokenId) && text(v.symbol,1000) && hasValidOptionalGmgnImageUrl(v) && date(v.openedAt)
    && positiveInteger(v.quantityAtoms,80) && executionPrice(v.executionPricePicoUsd) && money(v.costMicros) && v.costMicros>0;
}
export function isPaperAccount(v: unknown): v is PaperAccountSnapshot {
  if(!isRecord(v) || v.mode!=='paper' || v.policyVersion!==policy.version || typeof v.autoExecution!=='boolean'
    || (v.autoExecution ? v.executionBlockedReason!==null : !['exit_monitoring_unavailable','auto_execution_disabled','monitor_not_running'].includes(String(v.executionBlockedReason))) || (!money(v.initialCashMicros)||v.initialCashMicros===0)
    || !money(v.cashMicros) || !money(v.version)
    || !Array.isArray(v.fills) || !v.fills.every(isPaperFill)
    || new Set(v.fills.map(f=>f.id)).size!==v.fills.length || v.version<v.fills.length) return false;
  if(v.ledger!==undefined && !isPaperLedger(v.ledger,v.cashMicros,v.initialCashMicros)) return false;
  if(v.sales!==undefined && (!Array.isArray(v.sales) || !v.sales.every(isPaperSale) || new Set(v.sales.map(s=>s.id)).size!==v.sales.length)) return false;
  if(v.risk!==undefined && !isPaperRisk(v.risk)) return false;
  const realized=v.realizedPnlMicros??0;
  if(typeof realized!=='number' || !Number.isSafeInteger(realized)) return false;
  if(v.positions!==undefined && (!Array.isArray(v.positions)||!v.positions.every(isPosition)))return false;
  if(v.positions===undefined&&v.position!==null&&!isPosition(v.position))return false;
  const positions=openPositions(v as unknown as PaperAccountSnapshot);
  if(new Set(positions.map(p=>p.id)).size!==positions.length||new Set(positions.map(p=>p.tokenId)).size!==positions.length)return false;
  if(v.positions!==undefined&&Object.prototype.propertyIsEnumerable.call(v,'position')&&v.position!==undefined
    && (positions.length>1||JSON.stringify(v.position)!==JSON.stringify(positions.length===1?positions[0]:null)))return false;
  if(v.positionRisks!==undefined&&(!isRecord(v.positionRisks)||!Object.entries(v.positionRisks).every(([id,r])=>isPaperRisk(r)&&(!r.assessment||r.assessment.positionId===id))))return false;
  if(isRecord(v.positionRisks))for(const p of positions){const r=v.positionRisks[p.id];if(isRecord(r)&&isRecord(r.assessment)
    &&(r.assessment.tokenId!==p.tokenId||r.assessment.costMicros!==p.costMicros||r.assessment.quantityAtoms!==p.quantityAtoms))return false;}
  let cost=0;
  for(const p of positions){
   if(!v.fills.some(f=>f.id===p.id&&f.tokenId===p.tokenId&&f.quantityAtoms===p.quantityAtoms&&f.executionPricePicoUsd===p.executionPricePicoUsd&&f.debitMicros===p.costMicros&&f.createdAt===p.openedAt))return false;
   cost+=p.costMicros;
  }
  return Number.isSafeInteger(cost)&&v.cashMicros+cost===v.initialCashMicros+realized;
}
export function isPaperEntry(v: unknown,run: ObservationRun): v is PaperEntryResult {
  if(!isRecord(v) || !text(v.reason,2000)) return false;
  if(v.status==='blocked') return text(v.code,100) && v.plan===undefined;
  if(!['preview','filled'].includes(String(v.status)) || !isPaperBuyPlan(v.plan) ) return false;
  const plan = v.plan;
  const intent=entryIntent(run,plan.tokenId);if(!intent)return false;
  if(v.status==='filled' && (!isPaperFill(v.fill) || v.fill.planId!==plan.id || v.fill.runId!==plan.runId || v.fill.tokenId!==plan.tokenId || v.fill.quantityAtoms!==plan.quantityAtoms || v.fill.executionPricePicoUsd!==plan.executionPricePicoUsd || v.fill.debitMicros!==plan.debitMicros || v.fill.cashAfterMicros!==plan.cashBeforeMicros-plan.debitMicros)) return false;
  return plan.runId===run.id && plan.proposalId===intent.proposal.id && plan.tokenId===intent.proposal.tokenId
    && plan.sizeFactor===intent.proposal.sizeFactor && plan.proposalCreatedAt===intent.proposal.createdAt
    && run.candidates.some(c=>c.token.id===plan.tokenId && c.token.poolAddress===plan.quote.poolAddress);
}

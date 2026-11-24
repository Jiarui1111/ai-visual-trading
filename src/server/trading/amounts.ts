import {openPositions} from '../../shared/tradingAccount.ts';
import {entryIntent} from '../../shared/batchTrading.ts';
import type { ObservationRun } from '../../shared/observation.ts';
import { isObservationRun } from '../../shared/observationValidation.ts';
import { mandatoryEvidence } from '../../shared/aiEvidence.ts';
import type { PaperAccountSnapshot, PaperBuyPlan, PaperQuote } from '../../shared/paperTrading.ts';
import { PAPER_POLICY as policy, PaperTradingError } from './policy.ts';
import { ceilDivide, safeInteger } from './decimal.ts';

const reject = (code: string): never => { throw new PaperTradingError(code); };
export function buildBuyPlan(run: ObservationRun, quote: PaperQuote, account: PaperAccountSnapshot, now: number): PaperBuyPlan {
  const intent=run.decision.status==='proposed'?run.decision:entryIntent(run,quote.tokenId);if(!intent)return reject('paper_no_proposal');
  if (!isObservationRun(run) || !['running', 'completed'].includes(run.status) || run.error) return reject('paper_invalid_proposal');
  const proposal = intent.proposal;
  const selected = run.candidates.find((c) => c.token.id === proposal.tokenId)!;
  const proposalTime = Date.parse(proposal.createdAt);
  if (!Number.isFinite(now) || now < proposalTime || now - proposalTime > policy.proposalAgeMs || !mandatoryEvidence(selected, now)) return reject('paper_proposal_expired');
  if (quote.tokenId !== proposal.tokenId || quote.source !== 'GMGN') return reject('paper_token_mismatch');
  if (!quote.poolAddress || quote.poolAddress !== selected.token.poolAddress) return reject('paper_pool_mismatch');
  const fetched = Date.parse(quote.fetchedAt);
  if (!Number.isFinite(fetched) || fetched > now || now - fetched > policy.quoteAgeMs || fetched < proposalTime) return reject('paper_quote_stale');
  if (!/^[1-9]\d{0,24}$/.test(quote.pricePicoUsd) || BigInt(quote.pricePicoUsd) > 10n ** 24n || !Number.isSafeInteger(quote.liquidityMicros) || quote.liquidityMicros <= 0) return reject('paper_invalid_quote');
  if (quote.liquidityMicros <= policy.minimumLiquidityMicros) return reject('paper_liquidity_insufficient');
  if (openPositions(account).some(p=>p.tokenId===proposal.tokenId)) return reject('paper_position_exists');
  if (!Number.isSafeInteger(account.cashMicros) || account.cashMicros < 0 || !Number.isSafeInteger(account.version) || account.version < 0) return reject('paper_invalid_account');
  const cash = BigInt(account.cashMicros), factorBps = proposal.sizeFactor === 0.6 ? 6000n : proposal.sizeFactor === 0.24 ? 2400n : 0n;
  const cashLimit = cash * BigInt(policy.cashBudgetBps) * factorBps / 100000000n;
  const liquidityLimit = BigInt(quote.liquidityMicros) * BigInt(policy.liquidityBudgetBps) / 10000n;
  const budget = cashLimit < liquidityLimit ? cashLimit : liquidityLimit;
  if (budget < BigInt(policy.minimumBudgetMicros)) return reject('paper_budget_too_small');
  const executionPrice = ceilDivide(BigInt(quote.pricePicoUsd) * BigInt(10000 + policy.slippageBps), 10000n);
  const maximumNotional = budget * 10000n / BigInt(10000 + policy.feeBps);
  const quantity = maximumNotional * 10n ** 24n / executionPrice;
  if (quantity <= 0n) return reject('paper_quantity_too_small');
  const notional = ceilDivide(quantity * executionPrice, 10n ** 24n);
  const fee = ceilDivide(notional * BigInt(policy.feeBps), 10000n), debit = notional + fee;
  if (debit > budget || debit > cash) return reject('paper_budget_exceeded');
  return { id: `paper-plan:${proposal.id}`, runId: run.id, proposalId: proposal.id, tokenId: proposal.tokenId, symbol: selected.token.symbol,
    ...(selected.token.imageUrl ? { imageUrl: selected.token.imageUrl } : {}),
    policyVersion: policy.version, createdAt: new Date(now).toISOString(), proposalCreatedAt: proposal.createdAt,
    accountVersion: account.version, cashBeforeMicros: account.cashMicros, sizeFactor: proposal.sizeFactor, quote: structuredClone(quote),
    budgetMicros: safeInteger(budget), notionalMicros: safeInteger(notional), feeMicros: safeInteger(fee), debitMicros: safeInteger(debit),
    feeBps: policy.feeBps, slippageBps: policy.slippageBps, executionPricePicoUsd: String(executionPrice), quantityAtoms: String(quantity) };
}

import type { PaperExitAssessment, PaperPosition, PaperQuote } from '../../shared/paperTrading.ts';
import { PAPER_ENTRY_POLICY as entry, PAPER_EXIT_POLICY as policy } from '../../shared/paperPolicy.ts';
import {DEFAULT_EXIT_POLICY,type ExitPolicySnapshot} from '../../shared/exitPolicy.ts';
import { isPaperQuote } from '../../shared/paperTradingValidation.ts';
import { PaperTradingError } from './policy.ts';
import { ceilDivide, safeInteger } from './decimal.ts';

export function evaluateExit(position: PaperPosition, quote: PaperQuote, entryPoolAddress: string, now: number, manualStop=false, exitPolicy:ExitPolicySnapshot=DEFAULT_EXIT_POLICY): PaperExitAssessment {
  if (!isPaperQuote(quote)) throw new PaperTradingError('paper_invalid_quote');
  // GMGN can change which pool it reports as a token's biggest pool while a
  // position is open. Keep the entry pool as provenance, but mark/exit against
  // the current valid GMGN pool as long as the token identity is unchanged.
  const tokenAddress = position.tokenId.startsWith('solana:') ? position.tokenId.slice('solana:'.length) : '';
  const isPoolAddress = (value: string) => /^[a-zA-Z0-9]{1,100}$/.test(value) && value !== tokenAddress;
  if (quote.tokenId !== position.tokenId || !isPoolAddress(entryPoolAddress) || !isPoolAddress(quote.poolAddress)) throw new PaperTradingError('paper_quote_identity');
  const fetched=Date.parse(quote.fetchedAt),opened=Date.parse(position.openedAt);
  if (!Number.isFinite(now) || !Number.isFinite(opened) || opened>now || fetched<opened || fetched>now || now-fetched>entry.quoteAgeMs) throw new PaperTradingError('paper_quote_stale');
  if (!/^[1-9]\d{0,79}$/.test(position.quantityAtoms) || !Number.isSafeInteger(position.costMicros) || position.costMicros<=0) throw new PaperTradingError('paper_invalid_position');
  const execution=BigInt(quote.pricePicoUsd)*BigInt(10000-entry.slippageBps)/10000n;
  const gross=BigInt(position.quantityAtoms)*execution/10n**24n;
  if (execution<=0n || gross<=0n) throw new PaperTradingError('paper_exit_too_small');
  const fee=ceilDivide(gross*BigInt(entry.feeBps),10000n),credit=gross-fee,cost=BigInt(position.costMicros);
  if (credit<=0n) throw new PaperTradingError('paper_exit_too_small');
  if (gross*10000n>BigInt(quote.liquidityMicros)*BigInt(entry.liquidityBudgetBps)) throw new PaperTradingError('paper_exit_liquidity');
  const reason=manualStop ? 'manual_stop' : credit*10000n<=cost*BigInt(10000-exitPolicy.stopLossBps) ? 'stop_loss'
    : credit*10000n>=cost*BigInt(10000+exitPolicy.takeProfitBps) ? 'take_profit'
    : now-opened>=exitPolicy.maximumHoldMs ? 'max_hold' : 'hold';
  return {policyVersion:policy.version,exitPolicy:{...exitPolicy},openedAt:position.openedAt,positionId:position.id,tokenId:position.tokenId,checkedAt:new Date(now).toISOString(),quote:structuredClone(quote),
    quantityAtoms:position.quantityAtoms,executionPricePicoUsd:String(execution),notionalMicros:safeInteger(gross),feeMicros:safeInteger(fee),creditMicros:safeInteger(credit),costMicros:position.costMicros,pnlMicros:safeInteger(credit)-position.costMicros,reason};
}

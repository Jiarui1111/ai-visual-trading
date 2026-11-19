import { REVIEW_POLICY, passesMarketReview } from '../../shared/aiPolicy.ts';
import type { MarketJudgment, ObservedToken } from '../../shared/observation.ts';
import { object, UpstreamError } from '../sources/http.ts';
import { JevClient } from './jevClient.ts';
import { noul, type JudgmentClient, type JudgeOptions } from './client.ts';

export interface MarketJudge {
  readonly configured: boolean;
  evaluate(token: ObservedToken, signal: AbortSignal): Promise<MarketJudgment>;
}

export class MarketReviewJudge implements MarketJudge {
  private client: JudgmentClient;
  readonly configured: boolean;
  constructor(key: string, options: JudgeOptions = {}) {
    this.client = options.client ?? new JevClient(key, options);
    this.configured = this.client.configured;
  }

  async evaluate(token: ObservedToken, signal: AbortSignal): Promise<MarketJudgment> {
    if (!this.configured) throw new UpstreamError('judge_not_configured');
    const priceChanges = object(token.sourceSnapshot.price_change_percentage);
    const change = (value: unknown): number | null => {
      if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !value.trim())) return null;
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : null;
    };
    const input = { review_policy: REVIEW_POLICY,
      token_id: token.id, fetched_at: token.fetchedAt, source: token.source,
      price_usd: token.priceUsd, liquidity_usd: token.liquidityUsd,
      market_data_scope: token.source === 'GMGN' ? 'token' : token.listings?.[0]?.scope ?? 'pool',
      volume_24h_usd: token.volume24hUsd, market_cap_usd: token.marketCapUsd,
      volume_to_market_cap: token.marketCapUsd && token.volume24hUsd !== null ? token.volume24hUsd / token.marketCapUsd : null,
      observation_ticket_usd: 50,
      ticket_to_liquidity: token.liquidityUsd ? 50 / token.liquidityUsd : null,
      price_change_h1_percent: token.priceChange1hPercent === undefined ? change(priceChanges.h1) : token.priceChange1hPercent, price_change_h6_percent: change(priceChanges.h6),
      evidence_limitations: 'Market metrics only; scope and time windows are explicit. Full token safety and social content are not verified. No trade authorization.',
    };
    const result = await this.client.ask(input, {
      momentum_already_spent: { type: 'noul', instructions: 'Does the available price-change evidence support that the entry move has already been spent? Judge only provided evidence. Missing evidence is not proof of a fresh entry.' },
      liquidity_fits_ticket: { type: 'noul', instructions: 'Does the provided liquidity evidence support the stated observation ticket without outsized pool impact? The ticket ratio is already computed. This is a market observation only, not token safety approval.' },
    }, 'market-observation-v1', signal);
    const values = { momentum_already_spent: noul(result.answers, 'momentum_already_spent'), liquidity_fits_ticket: noul(result.answers, 'liquidity_fits_ticket') };
    return { ...(result.assessment ? { assessment: result.assessment } : {}), model: result.model, questionVersion: 'market-observation-v1', answers: values,
      passed: passesMarketReview(values, input),
      input, inputTokens: result.inputTokens };
  }
}

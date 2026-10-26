import type { MarketJudgment, ObservedToken } from '../../shared/observation.ts';
import { number, object, readRemoteJson, UpstreamError } from '../sources/http.ts';

export interface MarketJudge {
  readonly configured: boolean;
  evaluate(token: ObservedToken, signal: AbortSignal): Promise<MarketJudgment>;
}

export class JevMarketJudge implements MarketJudge {
  private key: string;
  private fetcher: typeof fetch;
  readonly configured: boolean;
  constructor(key: string, options: { fetcher?: typeof fetch } = {}) {
    this.key = key.trim();
    this.configured = this.key.length > 0;
    this.fetcher = options.fetcher ?? fetch;
  }

  async evaluate(token: ObservedToken, signal: AbortSignal): Promise<MarketJudgment> {
    if (!this.configured) throw new UpstreamError('judge_not_configured');
    const priceChanges = object(token.sourceSnapshot.price_change_percentage);
    const change = (value: unknown): number | null => {
      if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !value.trim())) return null;
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : null;
    };
    const input = {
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
    const payload = object(await readRemoteJson('https://api.typesafe.ai/v1/systemone', {
      fetcher: this.fetcher, signal, maximumBytes: 65536, method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.key}` },
      body: JSON.stringify({ model: 'jev-latest', state: input, questions: {
        momentum_already_spent: { type: 'noul', instructions: 'Does the available price-change evidence support that the entry move has already been spent? Judge only provided evidence. Missing evidence is not proof of a fresh entry.' },
        liquidity_fits_ticket: { type: 'noul', instructions: 'Does the provided liquidity evidence support the stated observation ticket without outsized pool impact? The ticket ratio is already computed. This is a market observation only, not token safety approval.' },
      } }),
    }));
    const answers = object(payload.answers);
    const momentum = object(answers.momentum_already_spent);
    const liquidity = object(answers.liquidity_fits_ticket);
    const valid = (answer: Record<string, unknown>) => answer.type === 'noul' && typeof answer.noul === 'number'
      && Number.isFinite(answer.noul) && answer.noul >= 0 && answer.noul <= 1;
    if (typeof payload.model !== 'string' || !payload.model || payload.model.length > 100 || !valid(momentum) || !valid(liquidity)) {
      throw new UpstreamError('invalid_judgment');
    }
    const values = { momentum_already_spent: momentum.noul as number, liquidity_fits_ticket: liquidity.noul as number };
    return { model: payload.model, questionVersion: 'market-observation-v1', answers: values,
      passed: values.momentum_already_spent <= 0.6 && values.liquidity_fits_ticket >= 0.6,
      input, inputTokens: number(object(payload.usage).input_tokens) };
  }
}

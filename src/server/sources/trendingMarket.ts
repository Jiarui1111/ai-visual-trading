import { MARKET_PROVIDERS, type ObservedToken } from '../../shared/observation.ts';
import type { MarketBatch, MarketSource, TrendingProvider } from './types.ts';
import { UpstreamError } from './http.ts';

export class TrendingMarketSource implements MarketSource {
  private providers: TrendingProvider[];
  constructor(providers: TrendingProvider[]) {
    if (providers.length !== MARKET_PROVIDERS.length || !MARKET_PROVIDERS.every((name) => providers.filter((provider) => provider.name === name).length === 1)) {
      throw new Error('invalid_source_configuration');
    }
    this.providers = [...providers].sort((a, b) => MARKET_PROVIDERS.indexOf(a.name) - MARKET_PROVIDERS.indexOf(b.name));
  }

  async collect(signal: AbortSignal): Promise<MarketBatch> {
    const completedAt: string[] = [];
    const results = await Promise.allSettled(this.providers.map((provider, index) => Promise.resolve().then(() => provider.collect(signal))
      .finally(() => { completedAt[index] = new Date().toISOString(); })));
    if (signal.aborted) throw new UpstreamError('cancelled');
    const unique = new Map<string, ObservedToken>();
    const reports = results.map((result, index) => {
      const source = this.providers[index].name;
      if (result.status === 'rejected') {
        const code = result.reason instanceof UpstreamError ? result.reason.code : 'source_failed';
        return { source, timeframe: '1h' as const, state: code === 'not_configured' ? 'not_configured' as const : 'failed' as const,
          errorCode: code, candidateCount: 0, completedAt: completedAt[index] };
      }
      for (const token of result.value) {
        const current = unique.get(token.id);
        if (!current) { unique.set(token.id, token); continue; }
        const listings = [...current.listings ?? [], ...token.listings ?? []];
        const primary = current.source === token.source && (token.liquidityUsd ?? -1) > (current.liquidityUsd ?? -1) ? token : current;
        unique.set(token.id, { ...primary, listings });
      }
      return { source, timeframe: '1h' as const, state: 'ready' as const, errorCode: null,
        candidateCount: new Set(result.value.map((token) => token.id)).size, completedAt: completedAt[index] };
    });
    return { tokens: [...unique.values()], reports };
  }
}

import { randomUUID } from 'node:crypto';
import type { ObservedToken } from '../../shared/observation.ts';
import type { TrendingProvider } from './types.ts';
import { number, object, readRemoteJson, UpstreamError } from './http.ts';
import { asTrendingToken, assertEnvelope, quoteAssets, signedNumber, tokenAddress } from './normalization.ts';

export class GmgnTrendingSource implements TrendingProvider {
  readonly name = 'GMGN' as const;
  private key: string;
  private fetcher: typeof fetch;
  constructor(key: string, options: { fetcher?: typeof fetch } = {}) {
    this.key = key.trim(); this.fetcher = options.fetcher ?? fetch;
  }

  async collect(signal: AbortSignal): Promise<ObservedToken[]> {
    if (!this.key) throw new UpstreamError('not_configured');
    const publicQuery = new URLSearchParams({ chain: 'sol', interval: '1h', limit: '20', order_by: 'volume', direction: 'desc' });
    const sourceUrl = `https://openapi.gmgn.ai/v1/market/rank?${publicQuery}`;
    const query = new URLSearchParams(publicQuery);
    query.set('timestamp', String(Math.floor(Date.now() / 1000))); query.set('client_id', randomUUID());
    const payload = object(await readRemoteJson(`https://openapi.gmgn.ai/v1/market/rank?${query}`, {
      fetcher: this.fetcher, signal, headers: { 'X-APIKEY': this.key },
    }));
    assertEnvelope(payload.code);
    const rows = object(payload.data).rank;
    if (!Array.isArray(rows) || rows.length > 100) throw new UpstreamError('invalid_payload');
    return rows.slice(0, 20).flatMap((entry: unknown, index) => {
      const row = object(entry);
      if (row.chain !== undefined && row.chain !== 'sol') return [];
      const address = tokenAddress(row.address);
      if (quoteAssets.has(address)) return [];
      return [asTrendingToken({ source: this.name, address, symbol: row.symbol, sourceUrl, rank: index + 1,
        poolAddress: null, poolCreatedAt: null, scope: 'token', priceUsd: number(row.price),
        liquidityUsd: number(row.liquidity), marketCapUsd: number(row.market_cap), volume1hUsd: number(row.volume),
        trades1h: number(row.swaps), priceChange1hPercent: signedNumber(row.price_change_percent), raw: row })];
    });
  }
}

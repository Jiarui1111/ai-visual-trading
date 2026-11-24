import type { ObservedToken } from '../../../shared/observation.ts';
import { GmgnClient, type GmgnClientOptions } from './client.ts';
import type { TrendingProvider } from '../types.ts';
import { number, object, UpstreamError } from '../http.ts';
import { asTrendingToken, quoteAssets, signedNumber, tokenAddress } from '../normalization.ts';

export class GmgnTrendingSource implements TrendingProvider {
  readonly name = 'GMGN' as const;
  private client: GmgnClient;
  constructor(key: string | GmgnClient, options: GmgnClientOptions = {}) {
    this.client = typeof key === 'string' ? new GmgnClient(key, options) : key;
  }

  async collect(signal: AbortSignal): Promise<ObservedToken[]> {
    const publicQuery = new URLSearchParams({ chain: 'sol', interval: '1h', limit: '20', order_by: 'volume', direction: 'desc' });
    const sourceUrl = `https://openapi.gmgn.ai/v1/market/rank?${publicQuery}`;
    const data = object(await this.client.get('/v1/market/rank', Object.fromEntries(publicQuery), signal));
    const rows = data.rank;
    if (!Array.isArray(rows) || rows.length > 100) throw new UpstreamError('invalid_payload');
    return rows.slice(0, 20).flatMap((entry: unknown, index) => {
      const row = object(entry);
      if (row.chain !== undefined && row.chain !== 'sol') return [];
      const address = tokenAddress(row.address);
      if (quoteAssets.has(address)) return [];
      return [asTrendingToken({ source: this.name, address, symbol: row.symbol, sourceUrl, rank: index + 1,
        poolAddress: null, poolCreatedAt: null, scope: 'token', priceUsd: number(row.price),
        liquidityUsd: number(row.liquidity), marketCapUsd: number(row.market_cap), volume1hUsd: number(row.volume),
        trades1h: number(row.swaps), priceChange1hPercent: signedNumber(row.price_change_percent), imageUrl: row.logo, raw: row })];
    });
  }
}

import type { ObservedToken } from '../../shared/observation.ts';
import { number, object, readRemoteJson, UpstreamError } from './http.ts';
import type { TrendingProvider } from './types.ts';
import { asTrendingToken, quoteAssets, signedNumber, tokenAddress } from './normalization.ts';

const origin = 'https://api.geckoterminal.com/api/v2';
export class GeckoTerminalSource implements TrendingProvider {
  readonly name = 'GeckoTerminal' as const;
  private fetcher: typeof fetch;
  constructor(options: { fetcher?: typeof fetch } = {}) {
    this.fetcher = options.fetcher ?? fetch;
  }

  async collect(signal: AbortSignal): Promise<ObservedToken[]> {
    const url = `${origin}/networks/solana/trending_pools?include=base_token,quote_token&page=1&duration=1h`;
    return this.parse(await readRemoteJson(url, { fetcher: this.fetcher, signal }), url);
  }

  private parse(payload: unknown, sourceUrl: string): ObservedToken[] {
    const body = object(payload);
    const rows = body.data;
    if (!Array.isArray(rows) || rows.length > 100) throw new UpstreamError('invalid_payload');
    const included = new Map((Array.isArray(body.included) ? body.included : []).map((entry: unknown) => {
      const token = object(entry);
      return [token.id, object(token.attributes)];
    }));
    const result: ObservedToken[] = [];
    for (const [index, entry] of rows.slice(0, 20).entries()) {
      const pool = object(entry);
      const attributes = object(pool.attributes);
      const relations = object(pool.relationships);
      const poolAddress = tokenAddress(attributes.address);
      for (const side of ['base', 'quote'] as const) {
        const tokenId = object(object(relations[`${side}_token`]).data).id;
        if (typeof tokenId !== 'string' || !tokenId.startsWith('solana_')) throw new UpstreamError('invalid_payload');
        const address = tokenAddress(tokenId.slice(7));
        if (quoteAssets.has(address)) continue;
        const token = included.get(tokenId) ?? {};
        const transactions = object(object(attributes.transactions).h24);
        const buys = number(transactions.buys), sells = number(transactions.sells);
        const hourly = object(object(attributes.transactions).h1);
        const buys1h = number(hourly.buys), sells1h = number(hourly.sells);
        const createdAt = attributes.pool_created_at;
        result.push(asTrendingToken({ address, source: this.name, symbol: token.symbol, sourceUrl, rank: index + 1, scope: 'pool',
          poolAddress, poolCreatedAt: typeof createdAt === 'string' && Number.isFinite(Date.parse(createdAt)) ? new Date(createdAt).toISOString() : null,
          priceUsd: number(attributes[`${side}_token_price_usd`]), liquidityUsd: number(attributes.reserve_in_usd),
          volume24hUsd: number(object(attributes.volume_usd).h24),
          volume1hUsd: number(object(attributes.volume_usd).h1),
          trades1h: buys1h === null || sells1h === null ? null : buys1h + sells1h,
          priceChange1hPercent: side === 'base' ? signedNumber(object(attributes.price_change_percentage).h1) : null,
          marketCapUsd: side === 'base' ? number(attributes.market_cap_usd) : null,
          trades24h: buys === null || sells === null ? null : buys + sells,
          raw: { ...attributes, token_metadata: token, token_side: side },
        }));
      }
    }
    return result;
  }
}

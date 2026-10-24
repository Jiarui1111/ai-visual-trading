import { setTimeout as delay } from 'node:timers/promises';
import type { ObservedToken } from '../../shared/observation.ts';
import { number, object, readRemoteJson, UpstreamError } from './http.ts';

const origin = 'https://api.geckoterminal.com/api/v2';
const quoteAssets = new Set(['So11111111111111111111111111111111111111112',
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB']);

export interface PoolReference { poolAddress: string }
export interface MarketBatch { tokens: ObservedToken[]; warnings: string[] }
export interface MarketSource {
  collect(rechecks: PoolReference[], signal: AbortSignal): Promise<MarketBatch>;
}

export class GeckoTerminalSource implements MarketSource {
  private fetcher: typeof fetch;
  private pause: (signal: AbortSignal) => Promise<void>;
  constructor(options: { fetcher?: typeof fetch; pause?: (signal: AbortSignal) => Promise<void> } = {}) {
    this.fetcher = options.fetcher ?? fetch;
    this.pause = options.pause ?? ((signal) => delay(6500, undefined, { signal }));
  }

  async collect(rechecks: PoolReference[], signal: AbortSignal): Promise<MarketBatch> {
    const url = `${origin}/networks/solana/new_pools?include=base_token,quote_token&page=1`;
    const tokens = this.parse(await readRemoteJson(url, { fetcher: this.fetcher, signal }), url);
    const warnings: string[] = [];
    const seenPools = new Set(tokens.map((token) => token.poolAddress));
    for (const { poolAddress } of rechecks.slice(0, 3)) {
      if (seenPools.has(poolAddress)) continue;
      await this.pause(signal);
      const recheckUrl = `${origin}/networks/solana/pools/${encodeURIComponent(poolAddress)}?include=base_token,quote_token`;
      try {
        tokens.push(...this.parse(await readRemoteJson(recheckUrl, { fetcher: this.fetcher, signal }), recheckUrl, true));
      } catch (error) {
        if (signal.aborted) throw error;
        warnings.push(`复查 ${poolAddress}: ${error instanceof UpstreamError ? error.code : 'network_unavailable'}`);
        if (error instanceof UpstreamError && error.code === 'rate_limited') break;
      }
    }
    // For multiple pools of one token, prefer the more liquid pool. Symbols are not identity.
    const unique = new Map<string, ObservedToken>();
    for (const token of tokens) {
      const current = unique.get(token.id);
      if (!current || (token.liquidityUsd ?? -1) > (current.liquidityUsd ?? -1)) unique.set(token.id, token);
    }
    return { tokens: [...unique.values()], warnings };
  }

  private parse(payload: unknown, sourceUrl: string, single = false): ObservedToken[] {
    const body = object(payload);
    const rows = single && typeof body.data === 'object' && body.data !== null && !Array.isArray(body.data)
      ? [body.data] : body.data;
    if (!Array.isArray(rows) || rows.length > 100) throw new UpstreamError('invalid_payload');
    const included = new Map((Array.isArray(body.included) ? body.included : []).map((entry: unknown) => {
      const token = object(entry);
      return [token.id, object(token.attributes)];
    }));
    const result: ObservedToken[] = [];
    for (const entry of rows) {
      const pool = object(entry);
      const attributes = object(pool.attributes);
      const relations = object(pool.relationships);
      const poolAddress = attributes.address;
      if (typeof poolAddress !== 'string' || !/^[a-zA-Z0-9]{1,100}$/.test(poolAddress)) throw new UpstreamError('invalid_payload');
      for (const side of ['base', 'quote'] as const) {
        const tokenId = object(object(relations[`${side}_token`]).data).id;
        if (typeof tokenId !== 'string' || !tokenId.startsWith('solana_')) throw new UpstreamError('invalid_payload');
        const address = tokenId.slice(7);
        if (!/^[a-zA-Z0-9]{1,100}$/.test(address)) throw new UpstreamError('invalid_payload');
        if (quoteAssets.has(address)) continue;
        const token = included.get(tokenId) ?? {};
        const transactions = object(object(attributes.transactions).h24);
        const buys = number(transactions.buys), sells = number(transactions.sells);
        const createdAt = attributes.pool_created_at;
        result.push({ id: `solana:${address}`, chain: 'solana', address,
          symbol: typeof token.symbol === 'string' ? token.symbol.slice(0, 80) : address.slice(0, 8),
          poolAddress, poolCreatedAt: typeof createdAt === 'string' && Number.isFinite(Date.parse(createdAt)) ? new Date(createdAt).toISOString() : null,
          fetchedAt: new Date().toISOString(), source: 'GeckoTerminal', sourceUrl,
          priceUsd: number(attributes[`${side}_token_price_usd`]), liquidityUsd: number(attributes.reserve_in_usd),
          volume24hUsd: number(object(attributes.volume_usd).h24),
          marketCapUsd: side === 'base' ? number(attributes.market_cap_usd) : null,
          trades24h: buys === null || sells === null ? null : buys + sells,
          sourceSnapshot: { ...attributes, token_metadata: token, token_side: side },
        });
      }
    }
    return result;
  }
}

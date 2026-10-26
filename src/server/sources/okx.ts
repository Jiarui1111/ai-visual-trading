import { createHmac } from 'node:crypto';
import type { ObservedToken } from '../../shared/observation.ts';
import type { TrendingProvider } from './types.ts';
import { number, object, readRemoteJson, UpstreamError } from './http.ts';
import { asTrendingToken, assertEnvelope, quoteAssets, signedNumber, tokenAddress } from './normalization.ts';

export interface OkxCredentials { apiKey: string; secret: string; passphrase: string }

export class OkxTrendingSource implements TrendingProvider {
  readonly name = 'OKX' as const;
  private credentials: OkxCredentials;
  private fetcher: typeof fetch;
  constructor(credentials: OkxCredentials, options: { fetcher?: typeof fetch } = {}) {
    this.credentials = { apiKey: credentials.apiKey.trim(), secret: credentials.secret.trim(), passphrase: credentials.passphrase.trim() };
    this.fetcher = options.fetcher ?? fetch;
  }

  async collect(signal: AbortSignal): Promise<ObservedToken[]> {
    const { apiKey, secret, passphrase } = this.credentials;
    if (!apiKey || !secret || !passphrase) throw new UpstreamError('not_configured');
    const query = new URLSearchParams({ rankingType: '4', chainIndex: '501', rankingTimeFrame: '2', rankBy: '15',
      limit: '20', riskFilter: 'true', stableTokenFilter: 'true' });
    const requestPath = `/api/v6/dex/market/token/hot-token?${query}`;
    const sourceUrl = `https://web3.okx.com${requestPath}`;
    const timestamp = new Date().toISOString();
    const signature = createHmac('sha256', secret).update(`${timestamp}GET${requestPath}`).digest('base64');
    const payload = object(await readRemoteJson(sourceUrl, { fetcher: this.fetcher, signal, headers: {
      'OK-ACCESS-KEY': apiKey, 'OK-ACCESS-SIGN': signature, 'OK-ACCESS-TIMESTAMP': timestamp, 'OK-ACCESS-PASSPHRASE': passphrase,
    } }));
    assertEnvelope(payload.code);
    if (!Array.isArray(payload.data) || payload.data.length > 100) throw new UpstreamError('invalid_payload');
    return payload.data.slice(0, 20).flatMap((entry: unknown, index) => {
      const row = object(entry);
      if (row.chainIndex !== '501') return [];
      const address = tokenAddress(row.tokenContractAddress);
      if (quoteAssets.has(address)) return [];
      return [asTrendingToken({ source: this.name, address, symbol: row.tokenSymbol, sourceUrl, rank: index + 1,
        scope: 'token', poolAddress: null, poolCreatedAt: null, priceUsd: number(row.price),
        liquidityUsd: number(row.liquidity), marketCapUsd: number(row.marketCap), volume1hUsd: number(row.volume),
        trades1h: number(row.txs), priceChange1hPercent: signedNumber(row.change), raw: row })];
    });
  }
}

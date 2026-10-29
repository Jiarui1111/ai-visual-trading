import type { ObservedToken } from '../../../shared/observation.ts';
import type { PaperQuote } from '../../../shared/paperTrading.ts';
import { PaperTradingError } from '../../trading/policy.ts';
import { decimalUnits, safeInteger } from '../../trading/decimal.ts';
import { object } from '../http.ts';
import { GmgnClient } from './client.ts';
export interface PaperQuoteSource { collect(token: ObservedToken, signal: AbortSignal): Promise<PaperQuote>; }
export class GmgnQuoteSource implements PaperQuoteSource {
  private client: GmgnClient; private now: () => number;
  constructor(client: GmgnClient, now: () => number = Date.now) { this.client = client; this.now = now; }
  async collect(token: ObservedToken, signal: AbortSignal): Promise<PaperQuote> {
    const raw = object(await this.client.get('/v1/token/info', { chain: 'sol', address: token.address }, signal));
    if (signal.aborted) throw new PaperTradingError('cancelled');
    if (token.chain !== 'solana' || raw.address !== token.address || raw.chain !== undefined && raw.chain !== 'sol') throw new PaperTradingError('paper_token_mismatch');
    const price = object(raw.price).price;
    if (decimalUnits(price, 12) <= 0n) throw new PaperTradingError('paper_invalid_quote');
    const priceUnits = decimalUnits(price, 12, true), liquidity = safeInteger(decimalUnits(raw.liquidity, 6));
    const pool = raw.biggest_pool_address ?? object(raw.pool).pool_address;
    if (typeof pool !== 'string' || !/^[a-zA-Z0-9]{1,100}$/.test(pool) || liquidity <= 0 || priceUnits > 10n ** 24n) throw new PaperTradingError('paper_invalid_quote');
    return { source: 'GMGN', tokenId: token.id, poolAddress: pool, fetchedAt: new Date(this.now()).toISOString(),
      pricePicoUsd: String(priceUnits), liquidityMicros: liquidity };
  }
}

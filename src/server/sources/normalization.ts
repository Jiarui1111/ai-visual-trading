import type { MarketProvider, ObservedToken, TrendingListing } from '../../shared/observation.ts';
import { UpstreamError } from './http.ts';
import { safeGmgnImageUrl } from '../../shared/tokenImage.ts';

export const quoteAssets = new Set(['So11111111111111111111111111111111111111112',
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB']);

export function signedNumber(value: unknown): number | null {
  if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !value.trim())) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function tokenAddress(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9]{1,100}$/.test(value)) throw new UpstreamError('invalid_payload');
  return value;
}

export function asTrendingToken(input: {
  source: MarketProvider; address: string; symbol: unknown; sourceUrl: string; rank: number;
  poolAddress: string | null; poolCreatedAt: string | null; scope: 'pool' | 'token';
  priceUsd: number | null; liquidityUsd: number | null; marketCapUsd: number | null;
  volume1hUsd: number | null; trades1h: number | null; priceChange1hPercent: number | null;
  volume24hUsd?: number | null; trades24h?: number | null; imageUrl?: unknown; raw: Record<string, unknown>;
}): ObservedToken {
  const fetchedAt = new Date().toISOString();
  const listing: TrendingListing = { source: input.source, timeframe: '1h', rank: input.rank, scope: input.scope,
    fetchedAt, sourceUrl: input.sourceUrl, poolAddress: input.poolAddress,
    priceUsd: input.priceUsd, liquidityUsd: input.liquidityUsd, marketCapUsd: input.marketCapUsd,
    volume1hUsd: input.volume1hUsd, trades1h: input.trades1h, priceChange1hPercent: input.priceChange1hPercent,
    sourceSnapshot: input.raw };
  const imageUrl = safeGmgnImageUrl(input.imageUrl);
  return { id: `solana:${input.address}`, chain: 'solana', address: input.address,
    symbol: typeof input.symbol === 'string' ? input.symbol.slice(0, 80) : input.address.slice(0, 8),
    ...(imageUrl ? { imageUrl } : {}),
    poolAddress: input.poolAddress, poolCreatedAt: input.poolCreatedAt, fetchedAt,
    source: input.source, sourceUrl: input.sourceUrl, priceUsd: input.priceUsd, liquidityUsd: input.liquidityUsd,
    marketCapUsd: input.marketCapUsd, volume1hUsd: input.volume1hUsd, trades1h: input.trades1h,
    priceChange1hPercent: input.priceChange1hPercent, volume24hUsd: input.volume24hUsd ?? null,
    trades24h: input.trades24h ?? null, sourceSnapshot: input.raw, listings: [listing] };
}

export function assertEnvelope(code: unknown): void {
  if (code === 0 || code === '0') return;
  if (code === 429 || code === '429' || code === '50011') throw new UpstreamError('rate_limited');
  if (code === 401 || code === '401' || code === '50111' || code === '50113') throw new UpstreamError('unauthorized');
  if (code === undefined || code === null) throw new UpstreamError('invalid_payload');
  throw new UpstreamError('upstream_rejected');
}

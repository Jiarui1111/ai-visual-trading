import { MARKET_PROVIDERS, type ObservedToken, type ObservationRun } from '../../src/shared/observation.ts';
import type { MarketBatch } from '../../src/server/sources/types.ts';

export const observedToken: ObservedToken = {
  id: 'solana:TokenA', chain: 'solana', address: 'TokenA', symbol: 'SAME', poolAddress: 'PoolA',
  poolCreatedAt: '2026-10-24T00:00:00.000Z', fetchedAt: '2026-10-24T00:30:00.000Z',
  source: 'GeckoTerminal', sourceUrl: 'https://api.geckoterminal.com/api/v2/networks/solana/new_pools',
  priceUsd: 0.5, liquidityUsd: 12000, volume24hUsd: 40000, marketCapUsd: 60000, trades24h: 150,
  sourceSnapshot: { pool_created_at: '2026-10-24T00:00:00.000Z' },
};

export function observationRun(): ObservationRun {
  return { id: '58210687-93b7-4188-ad55-b74c31e4da69', startedAt: observedToken.fetchedAt,
    finishedAt: null, status: 'running', ruleVersion: 'solana-pool-observation-v1', candidates: [], events: [],
    sourceStatus: 'pending', error: null, decision: { status: 'blocked', reason: '扫描中' } };
}

export function readyBatch(tokens: ObservedToken[] = []): MarketBatch {
  return { tokens, reports: MARKET_PROVIDERS.map((source) => ({ source, timeframe: '1h', state: 'ready',
    candidateCount: tokens.filter((token) => token.source === source).length, completedAt: observedToken.fetchedAt, errorCode: null })) };
}

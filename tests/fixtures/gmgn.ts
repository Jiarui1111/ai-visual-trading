import { GmgnClient } from '../../src/server/sources/gmgn/client.ts';
import { GmgnEvidenceSource } from '../../src/server/sources/gmgn/evidence.ts';
import { observedToken } from './observation.ts';

export const gmgnToken = { ...observedToken, source: 'GMGN' as const, poolAddress: null, poolCreatedAt: null,
  volume24hUsd: null, trades24h: null, volume1hUsd: 5000, trades1h: 30, priceChange1hPercent: 2 };
export function evidenceSource(overrides: Record<string, unknown> = {}, calls: string[] = []) {
  const records: Record<string, unknown> = {
    '/v1/token/info': { address: 'TokenA', chain: 'sol', creation_timestamp: 1, price: { volume_24h: '50000', swaps_24h: 200 }, link: { twitter_username: '<script>bad</script>' } },
    '/v1/token/security': { renounced_mint: true, renounced_freeze_account: true, top_10_holder_rate: '0.2', dev_team_hold_rate: 0.02, is_honeypot: '' },
    '/v1/token/pool_info': { base_address: 'TokenA', address: 'TokenA', pool_address: 'PoolA', creation_timestamp: Date.parse(observedToken.poolCreatedAt!) / 1000 }, ...overrides,
  };
  return new GmgnEvidenceSource(new GmgnClient('test', { sleep: async () => {}, fetcher: async (url) => {
    const path = new URL(String(url)).pathname; calls.push(path);
    return Response.json({ code: 0, data: records[path] });
  } }));
}


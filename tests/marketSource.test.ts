import test from 'node:test';
import assert from 'node:assert/strict';
import { GeckoTerminalSource } from '../src/server/sources/geckoTerminal.ts';
import { readRemoteJson } from '../src/server/sources/http.ts';

const createdAt = '2026-10-24T00:00:00Z';
function payload() {
  return { data: ['PoolA', 'PoolB'].map((pool) => ({ id: `solana_${pool}`, type: 'pool',
    attributes: { address: pool, name: 'SAME / SOL', pool_created_at: createdAt,
      base_token_price_usd: '0.5', reserve_in_usd: '20000', market_cap_usd: null, fdv_usd: '100000',
      volume_usd: { h24: '45000' }, transactions: { h24: { buys: 100, sells: 100 } } },
    relationships: { base_token: { data: { id: `solana_${pool === 'PoolA' ? 'TokenA' : 'TokenB'}` } },
      quote_token: { data: { id: 'solana_So11111111111111111111111111111111111111112' } } } })),
    included: ['TokenA', 'TokenB'].map((address) => ({ id: `solana_${address}`, attributes: { address, symbol: 'SAME' } })) };
}

test('source keeps same-symbol tokens separate and never substitutes FDV for market cap', async () => {
  const source = new GeckoTerminalSource({ fetcher: async () => Response.json(payload()), pause: async () => {} });
  const batch = await source.collect([], new AbortController().signal);
  assert.equal(batch.tokens.length, 2);
  assert.notEqual(batch.tokens[0].id, batch.tokens[1].id);
  assert.equal(batch.tokens[0].marketCapUsd, null);
  assert.equal(batch.tokens[0].trades24h, 200);
  assert.equal(batch.tokens[0].sourceSnapshot.pool_created_at, createdAt);
});

test('provider errors and malformed data cannot be reported as an empty market', async () => {
  const limited = new GeckoTerminalSource({ fetcher: async () => new Response('', { status: 429 }) });
  await assert.rejects(limited.collect([], new AbortController().signal), /rate_limited/);
  const malformed = new GeckoTerminalSource({ fetcher: async () => Response.json({ data: {} }) });
  await assert.rejects(malformed.collect([], new AbortController().signal), /invalid_payload/);
});

test('external response size and duration are bounded', async () => {
  await assert.rejects(readRemoteJson('https://example.com', {
    fetcher: async () => new Response('x'.repeat(100)), maximumBytes: 20,
  }), /response_too_large/);
  await assert.rejects(readRemoteJson('https://example.com', {
    fetcher: async (_input, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('cancelled')), { once: true });
    }), timeoutMs: 10,
  }), /timeout/);
});

test('an unavailable recheck remains a warning while valid new pools are retained', async () => {
  const source = new GeckoTerminalSource({ fetcher: async (url) => String(url).includes('/pools/OldPool')
    ? new Response('', { status: 503 }) : Response.json(payload()), pause: async () => {} });
  const batch = await source.collect([{ poolAddress: 'OldPool' }], new AbortController().signal);
  assert.equal(batch.tokens.length, 2);
  assert.equal(batch.warnings.length, 1);
});

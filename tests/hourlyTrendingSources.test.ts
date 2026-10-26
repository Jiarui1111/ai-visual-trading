import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { GmgnTrendingSource } from '../src/server/sources/gmgn/trending.ts';
import { OkxTrendingSource } from '../src/server/sources/okx.ts';
import { TrendingMarketSource } from '../src/server/sources/trendingMarket.ts';
import { GeckoTerminalSource } from '../src/server/sources/geckoTerminal.ts';
import { observedToken } from './fixtures/observation.ts';
import { observationRun, readyBatch } from './fixtures/observation.ts';
import { evaluateCandidate } from '../src/server/observation/rules.ts';
import { isObservationRun } from '../src/shared/observationValidation.ts';

const signal = () => new AbortController().signal;
const gmgnRow = { chain: 'sol', address: 'TokenA', symbol: 'SAME', price: '0.5', market_cap: '60000', liquidity: '20000',
  volume: '4000', swaps: 123, price_change_percent: '-12.5', creation_timestamp: 1792800000 };
const okxRow = { chainIndex: '501', tokenContractAddress: 'TokenA', tokenSymbol: 'SAME', price: '0.6', marketCap: '61000', liquidity: '21000',
  volume: '5000', txs: '140', change: '-2.5', firstTradeTime: '1792800000000' };

test('GMGN uses its official 1h ranking and keeps interval metrics distinct from 24h and pool timestamps', async () => {
  let requestUrl = '', requestHeaders: HeadersInit | undefined;
  const provider = new GmgnTrendingSource('local-test-key', { fetcher: async (url, init) => {
    requestUrl = String(url); requestHeaders = init?.headers;
    return Response.json({ code: 0, data: { rank: [gmgnRow] } });
  } });
  const tokens = await provider.collect(signal());
  const url = new URL(requestUrl);
  assert.equal(url.origin + url.pathname, 'https://openapi.gmgn.ai/v1/market/rank');
  assert.equal(url.searchParams.get('interval'), '1h');
  assert.equal(url.searchParams.get('chain'), 'sol');
  assert.equal(url.searchParams.get('order_by'), 'volume');
  assert.ok(url.searchParams.get('timestamp')); assert.ok(url.searchParams.get('client_id'));
  assert.equal(new Headers(requestHeaders).get('X-APIKEY'), 'local-test-key');
  assert.equal(tokens[0].volume1hUsd, 4000);
  assert.equal(tokens[0].volume24hUsd, null);
  assert.equal(tokens[0].trades1h, 123);
  assert.equal(tokens[0].trades24h, null);
  assert.equal(tokens[0].poolAddress, null);
  assert.equal(tokens[0].poolCreatedAt, null);
  assert.equal(tokens[0].priceChange1hPercent, -12.5);
  assert.equal(tokens[0].listings?.[0].rank, 1);
  assert.equal(JSON.stringify(tokens).includes('local-test-key'), false);
});

test('OKX requests the Solana 1h hot score ranking with a server-only signature', async () => {
  let requestUrl = '', requestHeaders: HeadersInit | undefined;
  const provider = new OkxTrendingSource({ apiKey: 'local-key', secret: 'local-secret', passphrase: 'local-pass' }, { fetcher: async (url, init) => {
    requestUrl = String(url); requestHeaders = init?.headers;
    return Response.json({ code: '0', data: [okxRow] });
  } });
  const [token] = await provider.collect(signal());
  const url = new URL(requestUrl), headers = new Headers(requestHeaders);
  assert.equal(url.pathname, '/api/v6/dex/market/token/hot-token');
  assert.equal(url.searchParams.get('rankingType'), '4');
  assert.equal(url.searchParams.get('rankBy'), '15');
  assert.equal(url.searchParams.get('rankingTimeFrame'), '2');
  assert.equal(url.searchParams.get('chainIndex'), '501');
  const expected = createHmac('sha256', 'local-secret').update(headers.get('OK-ACCESS-TIMESTAMP') + 'GET' + url.pathname + url.search).digest('base64');
  assert.equal(headers.get('OK-ACCESS-SIGN'), expected);
  assert.equal(token.volume1hUsd, 5000); assert.equal(token.volume24hUsd, null);
  assert.equal(token.poolCreatedAt, null);
  assert.equal(token.trades1h, 140);
  assert.equal(JSON.stringify(token).includes(expected), false);
  assert.equal(JSON.stringify(token).includes('local-secret'), false);
});

test('unconfigured providers and application errors fail explicitly instead of returning empty rankings', async () => {
  await assert.rejects(new GmgnTrendingSource('').collect(signal()), /not_configured/);
  await assert.rejects(new OkxTrendingSource({ apiKey: '', secret: '', passphrase: '' }).collect(signal()), /not_configured/);
  const gmgn = new GmgnTrendingSource('test', { fetcher: async () => Response.json({ code: 401, message: 'private-detail', data: { rank: [] } }) });
  await assert.rejects(gmgn.collect(signal()), /unauthorized/);
  const okx = new OkxTrendingSource({ apiKey: 'test', secret: 'test', passphrase: 'test' }, {
    fetcher: async () => Response.json({ code: '50011', msg: 'private-detail', data: [] }),
  });
  await assert.rejects(okx.collect(signal()), /rate_limited/);
});

test('combined rankings preserve each source rank and snapshot without adding mixed-source metrics', async () => {
  const gt = { ...observedToken, volume1hUsd: 1000, trades1h: 100, priceChange1hPercent: 1,
    listings: [{ source: 'GeckoTerminal' as const, timeframe: '1h' as const, rank: 2, scope: 'pool' as const,
      fetchedAt: observedToken.fetchedAt, sourceUrl: observedToken.sourceUrl, poolAddress: observedToken.poolAddress,
      priceUsd: 0.5, liquidityUsd: 12000, marketCapUsd: 60000, volume1hUsd: 1000, trades1h: 100, priceChange1hPercent: 1,
      sourceSnapshot: {} }] };
  const gmgn = new GmgnTrendingSource('test', { fetcher: async () => Response.json({ code: 0, data: { rank: [gmgnRow, { ...gmgnRow, address: 'TokenB' }] } }) });
  const combined = new TrendingMarketSource([
    { name: 'GeckoTerminal', collect: async () => [gt] }, gmgn,
    { name: 'OKX', collect: async () => { throw new Error('do-not-expose-this-message'); } },
  ]);
  const batch = await combined.collect(signal());
  assert.equal(batch.tokens.length, 2);
  assert.equal(batch.tokens[0].source, 'GeckoTerminal');
  assert.equal(batch.tokens[0].volume1hUsd, 1000);
  assert.equal(batch.tokens[0].listings?.length, 2);
  assert.deepEqual(batch.tokens[0].listings?.map((listing) => [listing.source, listing.rank]), [['GeckoTerminal', 2], ['GMGN', 1]]);
  assert.equal(batch.reports.find((report) => report.source === 'OKX')?.state, 'failed');
  assert.equal(JSON.stringify(batch).includes('do-not-expose-this-message'), false);
});

test('GeckoTerminal discovery requests trending pools with the explicit 1h duration', async () => {
  let requested = '';
  const source = new GeckoTerminalSource({ fetcher: async (url) => { requested = String(url); return Response.json({ data: [] }); } });
  await source.collect(signal());
  const url = new URL(requested);
  assert.match(url.pathname, /trending_pools$/);
  assert.equal(url.searchParams.get('duration'), '1h');
  assert.equal(url.searchParams.get('page'), '1');
});

test('new multi-source records and legacy records both validate, while malformed ranking metadata is rejected', async () => {
  assert.equal(isObservationRun(observationRun()), true);
  const provider = new GmgnTrendingSource('test', { fetcher: async () => Response.json({ code: 0, data: { rank: [gmgnRow] } }) });
  const [token] = await provider.collect(signal());
  const run = { ...observationRun(), feed: 'trending-1h' as const, sources: readyBatch().reports,
    candidates: [evaluateCandidate(token, Date.now())] };
  assert.equal(isObservationRun(run), true);
  token.listings![0].rank = 0;
  assert.equal(isObservationRun(run), false);
});

test('a synchronous provider failure cannot prevent the other rankings from being requested', async () => {
  const called: string[] = [];
  const source = new TrendingMarketSource([
    { name: 'GeckoTerminal', collect: () => { throw new Error('failed before returning promise'); } },
    { name: 'GMGN', collect: async () => { called.push('GMGN'); return []; } },
    { name: 'OKX', collect: async () => { called.push('OKX'); return []; } },
  ]);
  const batch = await source.collect(signal());
  assert.deepEqual(called, ['GMGN', 'OKX']);
  assert.deepEqual(batch.reports.map((report) => report.state), ['failed', 'ready', 'ready']);
  assert.throws(() => new TrendingMarketSource([]), /invalid_source_configuration/);
});

test('token-wide market data is labeled separately from individual pool evidence', async () => {
  const provider = new GmgnTrendingSource('test', { fetcher: async () => Response.json({ code: 0, data: { rank: [gmgnRow] } }) });
  const [token] = await provider.collect(signal());
  const candidate = evaluateCandidate(token, Date.now());
  assert.match(candidate.checks.find((check) => check.code === 'liquidity')!.label, /代币汇总/);
  assert.equal(candidate.checks.find((check) => check.code === 'pool_age')!.status, 'unknown');
});

test('GMGN can run alone while historical three-source records remain readable', async () => {
  const source = new TrendingMarketSource([{ name: 'GMGN', collect: async () => [] }]);
  const batch = await source.collect(signal());
  assert.deepEqual(batch.reports.map((item) => item.source), ['GMGN']);
  assert.equal(isObservationRun({ ...observationRun(), feed: 'trending-1h', sources: batch.reports }), true);
  assert.equal(isObservationRun({ ...observationRun(), feed: 'trending-1h', sources: readyBatch().reports }), true);
  assert.throws(() => new TrendingMarketSource([{ name: 'GMGN', collect: async () => [] }, { name: 'GMGN', collect: async () => [] }]), /invalid_source_configuration/);
  assert.equal(isObservationRun({ ...observationRun(), feed: 'trending-1h', sources: [...batch.reports, ...batch.reports] }), false);
});

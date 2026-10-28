import test from 'node:test';
import assert from 'node:assert/strict';
import { GmgnClient } from '../src/server/sources/gmgn/client.ts';
const signal = () => new AbortController().signal;

test('GMGN client serializes reads, spaces starts and keeps authentication server-side', async () => {
  let now = 0; const calls: { url: URL; time: number; key: string | null }[] = [];
  const client = new GmgnClient('test-secret', { now: () => now, sleep: async (ms) => { now += ms; }, fetcher: async (url, init) => {
    calls.push({ url: new URL(String(url)), time: now, key: new Headers(init?.headers).get('X-APIKEY') });
    return Response.json({ code: 0, data: { address: 'TokenA' } });
  } });
  const results = await Promise.all([client.get('/v1/token/info', { chain: 'sol', address: 'TokenA' }, signal()), client.get('/v1/token/security', { chain: 'sol', address: 'TokenA' }, signal())]);
  assert.equal(calls[1].time - calls[0].time, 1000);
  assert.equal(calls[0].key, 'test-secret');
  assert.equal(calls[0].url.hostname, 'openapi.gmgn.ai');
  assert.equal(calls[0].url.searchParams.get('address'), 'TokenA');
  assert.ok(calls[0].url.searchParams.has('timestamp')); assert.ok(calls[0].url.searchParams.has('client_id'));
  assert.equal(JSON.stringify(results).includes('test-secret'), false);
  await assert.rejects(client.get('/v1/trade/swap' as never, {}, signal()), /invalid_source_path/);
  await assert.rejects(new GmgnClient('').get('/v1/token/info', {}, signal()), /not_configured/);
});

test('rate limits honor header and body cooldowns without retrying queued requests', async () => {
  for (const header of [true, false]) {
    let calls = 0;
    const client = new GmgnClient('test', { now: () => 1000, sleep: async () => {}, fetcher: async () => {
      calls++; return Response.json({ code: 429, reset_at: 400, message: 'private-text' }, { status: 429, headers: header ? { 'X-RateLimit-Reset': '300' } : {} });
    } });
    const settled = await Promise.allSettled([client.get('/v1/token/info', {}, signal()), client.get('/v1/token/security', {}, signal())]);
    assert.equal(calls, 1); assert.equal(client.retryAt, header ? 300000 : 400000);
    assert.ok(settled.every((item) => item.status === 'rejected' && item.reason.message === 'rate_limited'));
  }
});

test('queued cancellation and non-JSON authentication failure remain explicit and sanitized', async () => {
  let calls = 0; const controller = new AbortController();
  const client = new GmgnClient('test', { fetcher: async () => { calls++; controller.abort(); return new Response('private-text', { status: 401 }); } });
  await assert.rejects(client.get('/v1/token/info', {}, signal()), /unauthorized/);
  await assert.rejects(client.get('/v1/token/info', {}, controller.signal), /cancelled/);
  assert.equal(calls, 1);
});

test('bodyless, oversized and unreadable auth/rate failures stop evidence requests and preserve cooldown', async () => {
  const { GmgnEvidenceSource } = await import('../src/server/sources/gmgn/evidence.ts');
  const { gmgnToken } = await import('./fixtures/gmgn.ts');
  for (const status of [401, 403, 429]) {
    for (const mode of ['absent', 'oversized', 'unreadable']) {
      let calls = 0;
      const client = new GmgnClient('test', { now: () => 1000, sleep: async () => {}, fetcher: async () => {
        calls++;
        const body = mode === 'absent' ? null : mode === 'oversized' ? 'x'.repeat(2 * 1024 * 1024 + 1)
          : new ReadableStream({ start(controller) { controller.error(new Error('private-stream-error')); } });
        return new Response(body, { status, headers: { 'X-RateLimit-Reset': '300' } });
      } });
      const evidence = await new GmgnEvidenceSource(client).collect(gmgnToken, signal());
      assert.equal(calls, 1, `${status}/${mode} must stop the batch`);
      assert.equal(evidence.info.errorCode, status === 429 ? 'rate_limited' : 'unauthorized');
      assert.equal(evidence.security.state, 'skipped');
      if (status === 429) assert.equal(client.retryAt, 300000);
    }
  }
});

test('GMGN unwraps the nested business envelope returned by live market routes and checks inner failures', async () => {
  for (const innerCode of [0, 401, 429]) {
    const client = new GmgnClient('test', { fetcher: async () => Response.json({ code: 0, data: { code: innerCode, data: { rank: [] }, message: 'untrusted-upstream-text' } }) });
    const promise = client.get('/v1/market/rank', {}, signal());
    if (innerCode === 0) assert.deepEqual(await promise, { rank: [] });
    else await assert.rejects(promise, innerCode === 401 ? /unauthorized/ : /rate_limited/);
  }
});

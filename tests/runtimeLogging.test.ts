import test from 'node:test';
import assert from 'node:assert/strict';
import { createLogger } from '../src/server/logging/logger.ts';
import { GmgnClient } from '../src/server/sources/gmgn/client.ts';
import { ObservationRunner } from '../src/server/observation/runner.ts';
import { ObservationStore } from '../src/server/storage/observationStore.ts';
import { JevMarketJudge } from '../src/server/judgments/jevMarketJudge.ts';
import { readyBatch } from './fixtures/observation.ts';

function capture() {
  const lines: string[] = [];
  const logger = createLogger((_level, line) => lines.push(line));
  return { lines, logger };
}

test('GMGN logs failed requests with safe network diagnostics but no secrets or upstream error text', async () => {
  const { lines, logger } = capture();
  const client = new GmgnClient('local-secret-key', { logger, fetcher: async () => {
    throw new TypeError('unsafe local-secret-key request', { cause: Object.assign(new Error('unsafe URL/header details'), { code: 'ENOTFOUND' }) });
  } });
  await assert.rejects(client.get('/v1/market/rank', { chain: 'sol', address: 'never-log-params' }, new AbortController().signal), /network_unavailable/);
  const output = lines.join('\n');
  assert.match(output, /gmgn.request.start/); assert.match(output, /gmgn.request.failed/);
  assert.match(output, /ENOTFOUND/); assert.match(output, /network_unavailable/);
  assert.match(output, /durationMs/); assert.doesNotMatch(output, /local-secret-key|never-log-params|unsafe URL|X-APIKEY/);
});

test('GMGN logs success and missing-key/rate-limit states without claiming a request was sent', async () => {
  const { lines, logger } = capture();
  const client = new GmgnClient('test', { logger, fetcher: async () => Response.json({ code: 0, data: {} }) });
  await client.get('/v1/token/info', {}, new AbortController().signal);
  assert.match(lines.join('\n'), /gmgn.request.completed/);
  lines.length = 0;
  await assert.rejects(new GmgnClient('', { logger }).get('/v1/token/info', {}, new AbortController().signal), /not_configured/);
  assert.match(lines.join('\n'), /not_configured/); assert.doesNotMatch(lines.join('\n'), /gmgn.request.start/);
  lines.length = 0;
  const limited = new GmgnClient('test', { logger, fetcher: async () => Response.json({ code: 429, reset_at: Math.floor(Date.now()/1000)+60 }) });
  await assert.rejects(limited.get('/v1/token/info', {}, new AbortController().signal), /rate_limited/);
  assert.match(lines.join('\n'), /retryAt/);
});

test('scan logs start, individual source failures and final summary with a shared run id', async () => {
  const { lines, logger } = capture(); const store = new ObservationStore(':memory:');
  const batch = readyBatch(); batch.reports = batch.reports.map((r) => ({...r,state:'failed',errorCode:'network_unavailable'}));
  const runner = new ObservationRunner({ store, logger, source:{collect:async()=>batch}, judge:new JevMarketJudge('') });
  try {
    await runner.runOnce();
    const records = lines.map((line) => JSON.parse(line));
    assert.ok(records.some((r) => r.event === 'agent.event' && typeof r.title === 'string' && typeof r.description === 'string'));
    assert.ok(records.some((r) => r.event === 'scan.started'));
    assert.ok(records.some((r) => r.event === 'source.failed' && r.code === 'network_unavailable'));
    assert.ok(records.some((r) => r.event === 'scan.finished' && r.status === 'failed' && r.candidateCount === 0));
    assert.ok(records.every((r) => r.runId === store.latest()!.id));
  } finally { await runner.stop(); store.close(); }
});

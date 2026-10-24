import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { ObservationRunner } from '../src/server/observation/runner.ts';
import { ObservationStore } from '../src/server/storage/observationStore.ts';
import { JevMarketJudge } from '../src/server/judgments/jevMarketJudge.ts';
import { observedToken } from './fixtures/observation.ts';
import { UpstreamError } from '../src/server/sources/http.ts';

test('scan persists candidates and honest blocked role states without inventing trades', async () => {
  const store = new ObservationStore(':memory:');
  const runner = new ObservationRunner({ store, source: { collect: async () => ({ tokens: [observedToken], warnings: [] }) },
    judge: new JevMarketJudge(''), now: () => Date.parse(observedToken.fetchedAt) });
  try {
    await runner.runOnce();
    const run = store.latest()!;
    assert.equal(run.candidates.length, 1);
    assert.equal(run.candidates[0].status, 'awaiting_review');
    assert.equal(run.decision.status, 'blocked');
    assert.ok(run.events.some((event) => event.role === 'VET' && event.status === 'blocked'));
    assert.ok(run.events.some((event) => event.role === 'SOCIAL' && event.status === 'blocked'));
    assert.equal(run.events.some((event) => event.role === 'FILLS'), false);
    assert.equal(JSON.stringify(run).includes('buy'), false);
  } finally { await runner.stop(); store.close(); }
});

test('overlapping scans are skipped, upstream errors persist, and subsequent scans recover', async () => {
  const store = new ObservationStore(':memory:');
  let calls = 0;
  const runner = new ObservationRunner({ store, source: { collect: async () => {
    calls++; await delay(10);
    if (calls === 1) throw new UpstreamError('rate_limited');
    return { tokens: [], warnings: [] };
  } }, judge: new JevMarketJudge('') });
  try {
    const first = runner.runOnce();
    assert.equal(await runner.runOnce(), false);
    await first;
    assert.equal(store.latest()?.sourceStatus, 'failed');
    assert.equal(store.latest()?.error?.code, 'rate_limited');
    await runner.runOnce();
    assert.equal(store.latest()?.status, 'completed');
    assert.equal(store.latest()?.decision.status, 'no_trade');
    assert.equal(store.list().length, 2);
  } finally { await runner.stop(); store.close(); }
});

test('background cycles run without page requests and stop prevents further recurring work', async () => {
  const store = new ObservationStore(':memory:');
  const runner = new ObservationRunner({ store, source: { collect: async () => ({ tokens: [], warnings: [] }) },
    judge: new JevMarketJudge(''), intervalMs: 10 });
  runner.start();
  for (let index = 0; index < 100 && store.list().length < 2; index++) await delay(5);
  await runner.stop();
  assert.ok(store.list().length >= 2);
  const count = store.list().length;
  await delay(25);
  assert.equal(store.list().length, count);
  store.close();
});

test('stopping an active scan aborts its upstream request and persists an interrupted result', async () => {
  const store = new ObservationStore(':memory:');
  let aborted = false;
  const runner = new ObservationRunner({ store, source: { collect: async (_pools, signal) => {
    await new Promise<void>((_done, reject) => signal.addEventListener('abort', () => {
      aborted = true; reject(new UpstreamError('cancelled'));
    }, { once: true }));
    return { tokens: [], warnings: [] };
  } }, judge: new JevMarketJudge('') });
  const work = runner.runOnce();
  try {
    await Promise.race([runner.stop(), delay(200).then(() => { throw new Error('stop_did_not_abort'); })]);
    await work;
    assert.equal(aborted, true);
    assert.equal(store.latest()?.status, 'interrupted');
    assert.equal(store.latest()?.error?.code, 'cancelled');
  } finally { store.close(); }
});

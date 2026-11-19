import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createApplicationServer } from '../src/server/index.ts';
import { ObservationStore } from '../src/server/storage/observationStore.ts';
import { ObservationRunner } from '../src/server/observation/runner.ts';
import { JevMarketJudge } from '../src/server/judgments/jevMarketJudge.ts';
import { readRuntimeConfig } from '../src/server/config.ts';
import { observedToken, readyBatch } from './fixtures/observation.ts';

test('observation API serves saved runs, rejects writes and validates run identities', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'trading-observation-api-'));
  const store = new ObservationStore(':memory:');
  const runner = new ObservationRunner({ store, source: { collect: async () => readyBatch([observedToken]) },
    judge: new JevMarketJudge('') });
  await runner.runOnce();
  await writeFile(join(directory, 'index.html'), '<h1>office</h1>');
  const server = createApplicationServer(directory, { snapshot: () => runner.snapshot(), getRun: (id) => store.get(id) });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('missing port');
    const origin = `http://127.0.0.1:${address.port}`;
    const response = await fetch(`${origin}/api/observation`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.mode, 'observation');
    assert.equal(body.paperAccount.cashMicros, 1000000000);
    assert.equal(body.paperAccount.autoExecution, false);
    assert.deepEqual(body.paperAccount.fills, []);
    assert.equal((await fetch(`${origin}/api/paper/fill`, { method: 'POST' })).status, 404);
    assert.equal((await fetch(`${origin}/api/observation/paper/fill`, { method: 'POST' })).status, 405);
    assert.equal(body.latestRun.candidates[0].token.id, 'solana:TokenA');
    assert.equal(body.judgeConfigured, false);
    assert.equal(Object.hasOwn(body, 'typesafeKey'), false);
    const saved = await fetch(`${origin}/api/observation/runs/${body.latestRun.id}`);
    assert.equal((await saved.json()).id, body.latestRun.id);
    for (const suffix of ['/runs/not-a-run', '/runs/58210687-93b7-4188-ad55-b74c31e4da69', '/unknown']) {
      assert.equal((await fetch(`${origin}/api/observation${suffix}`)).status, 404);
    }
    assert.equal((await fetch(`${origin}/api/observation`, { method: 'POST' })).status, 405);
    assert.equal((await fetch(`${origin}/data/office.sqlite`)).status, 404);
  } finally {
    await runner.stop(); store.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(directory, { recursive: true, force: true });
  }
});

test('runtime config requires bounded scan intervals and valid ports', () => {
  const config = readRuntimeConfig({}, '/project');
  assert.equal(config.port, 8000);
  assert.equal(config.intervalMs, 600000);
  assert.equal(config.databasePath, '/project/data/office.sqlite');
  assert.throws(() => readRuntimeConfig({ SCAN_INTERVAL_SECONDS: '1' }, '/project'), /SCAN_INTERVAL_SECONDS/);
  assert.throws(() => readRuntimeConfig({ PORT: 'not-a-port' }, '/project'), /PORT/);
});

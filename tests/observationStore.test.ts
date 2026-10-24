import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ObservationStore } from '../src/server/storage/observationStore.ts';
import { evaluateCandidate } from '../src/server/observation/rules.ts';
import { observationRun, observedToken } from './fixtures/observation.ts';

test('SQLite restores interrupted runs, source evidence and due young pools after restart', () => {
  const directory = mkdtempSync(join(tmpdir(), 'trading-observation-'));
  const path = join(directory, 'office.sqlite');
  const run = observationRun();
  run.candidates = [evaluateCandidate(observedToken, Date.parse('2026-10-24T00:05:00Z'))];
  const store = new ObservationStore(path);
  try {
    store.save(run);
    assert.equal(store.list()[0].candidateCount, 1);
    assert.throws(() => new ObservationStore(path), /database_in_use/);
    store.close();
    const reopened = new ObservationStore(path);
    try {
      assert.equal(reopened.latest()?.status, 'interrupted');
      assert.deepEqual(reopened.get(run.id)?.candidates[0].token.sourceSnapshot, observedToken.sourceSnapshot);
      assert.deepEqual(reopened.duePools(Date.parse('2026-10-24T00:16:00Z')), [{ poolAddress: 'PoolA' }]);
      assert.deepEqual(reopened.duePools(Date.parse('2026-10-24T00:10:00Z')), []);
    } finally { reopened.close(); }
  } finally { store.close(); rmSync(directory, { recursive: true, force: true }); }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ObservationStore } from '../src/server/storage/observationStore.ts';
import { evaluateCandidate } from '../src/server/observation/rules.ts';
import { observationRun, observedToken } from './fixtures/observation.ts';

test('SQLite restores interrupted legacy runs and source evidence after restart', () => {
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
      assert.equal(reopened.get(run.id)?.feed, undefined);
      assert.equal(reopened.get(run.id)?.candidates[0].token.source, 'GeckoTerminal');
    } finally { reopened.close(); }
  } finally { store.close(); rmSync(directory, { recursive: true, force: true }); }
});

test('restart keeps AI evidence but clears the proposal of an unfinished run', async () => {
  const { proposedRun } = await import('./fixtures/ai.ts');
  const { isObservationRun } = await import('../src/shared/observationValidation.ts');
  const directory = mkdtempSync(join(tmpdir(), 'trading-ai-restart-'));
  const path = join(directory, 'office.sqlite');
  const run = await proposedRun(); const interrupted = { ...run, status: 'running' as const, finishedAt: null };
  const store = new ObservationStore(path);
  try {
    store.save(interrupted); store.close();
    const reopened = new ObservationStore(path);
    try {
      const saved = reopened.latest()!;
      assert.equal(saved.status, 'interrupted'); assert.equal(saved.decision.status, 'blocked');
      assert.equal('proposal' in saved.decision, false);
      assert.equal(saved.candidates[0].chainJudgment?.passed, true);
      assert.equal(isObservationRun(saved), true);
    } finally { reopened.close(); }
  } finally { store.close(); rmSync(directory, { recursive: true, force: true }); }
});

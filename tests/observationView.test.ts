import test from 'node:test';
import assert from 'node:assert/strict';
import { selectObservedCandidate, observationRoleState } from '../src/client/observation/view.ts';
import { isObservationRun, isObservationSnapshot } from '../src/shared/observationValidation.ts';
import { evaluateCandidate } from '../src/server/observation/rules.ts';
import { observationRun, observedToken } from './fixtures/observation.ts';

test('same-symbol candidates are selected by chain and contract without leaking another candidate evidence', () => {
  const run = observationRun();
  run.candidates = [evaluateCandidate(observedToken, Date.parse(observedToken.fetchedAt)),
    evaluateCandidate({ ...observedToken, id: 'solana:TokenB', address: 'TokenB' }, Date.parse(observedToken.fetchedAt))];
  assert.equal(selectObservedCandidate(run, 'solana:TokenB')?.token.address, 'TokenB');
  assert.equal(selectObservedCandidate(run, 'SAME')?.token.address, 'TokenA');
});

test('office animation stops for completed runs even if an old event was running', () => {
  const run = observationRun();
  run.events = [{ id: 'event', time: run.startedAt, role: 'CRAWLER', status: 'running', title: 'collect', description: 'collect' }];
  assert.equal(observationRoleState(run, 'CRAWLER').active, true);
  run.status = 'interrupted';
  assert.equal(observationRoleState(run, 'CRAWLER').active, false);
  assert.equal(observationRoleState(run, 'FILLS').label, '未启用');
});

test('client rejects malformed nested observation responses before rendering them', () => {
  const run = observationRun();
  run.candidates = [evaluateCandidate(observedToken, Date.parse(observedToken.fetchedAt))];
  assert.equal(isObservationRun(run), true);
  assert.equal(isObservationRun({ ...run, candidates: [null] }), false);
  assert.equal(isObservationRun({ ...run, events: [{ role: 'UNRECOGNIZED' }] }), false);
  const snapshot = { mode: 'observation', chain: 'solana', running: false, intervalSeconds: 900, nextRunAt: null,
    judgeConfigured: false, latestRun: run, runs: [] };
  assert.equal(isObservationSnapshot(snapshot), true);
  assert.equal(isObservationSnapshot({ ...snapshot, intervalSeconds: -1 }), false);
});

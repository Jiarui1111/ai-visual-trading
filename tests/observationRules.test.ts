import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCandidate, RULE_VERSION } from '../src/server/observation/rules.ts';
import { observedToken } from './fixtures/observation.ts';
const now = Date.parse('2026-10-24T00:30:00.000Z');

test('threshold boundaries pass arithmetic but remain subject to evidence review', () => {
  const candidate = evaluateCandidate(observedToken, now);
  assert.equal(candidate.status, 'awaiting_review');
  assert.ok(candidate.checks.every((check) => check.status === 'passed'));
  assert.equal(RULE_VERSION, 'solana-gmgn-evidence-v3');
  assert.equal(candidate.token.id, 'solana:TokenA');
});

test('missing market capitalization stays unknown rather than being inferred', () => {
  const candidate = evaluateCandidate({ ...observedToken, marketCapUsd: null }, now);
  assert.equal(candidate.status, 'incomplete');
  assert.equal(candidate.checks.find((check) => check.code === 'market_cap')?.status, 'unknown');
});

test('young trending pools wait for future rankings without scheduling separate pool discovery', () => {
  const young = evaluateCandidate({ ...observedToken, poolCreatedAt: '2026-10-24T00:25:00.000Z' }, now);
  assert.equal(young.status, 'waiting');
  assert.equal(young.nextReviewAt, null);
  const future = evaluateCandidate({ ...observedToken, poolCreatedAt: '2026-10-25T00:00:00Z' }, now);
  assert.equal(future.checks[0].status, 'unknown');
});

test('low liquidity and non-finite metrics cannot pass the initial cut', () => {
  assert.equal(evaluateCandidate({ ...observedToken, liquidityUsd: 11999 }, now).status, 'rejected');
  assert.equal(evaluateCandidate({ ...observedToken, volume24hUsd: Number.NaN }, now).status, 'incomplete');
});

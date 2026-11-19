import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCandidate, RULE_VERSION } from '../src/server/observation/rules.ts';
import { observedToken } from './fixtures/observation.ts';
const now = Date.parse('2026-10-24T00:30:00.000Z');

test('threshold boundaries pass arithmetic but remain subject to evidence review', () => {
  const candidate = evaluateCandidate(observedToken, now);
  assert.equal(candidate.status, 'awaiting_review');
  assert.ok(candidate.checks.every((check) => check.status === 'passed'));
  assert.equal(RULE_VERSION, 'solana-gmgn-evidence-v4');
  assert.equal(candidate.token.id, 'solana:TokenA');
});

test('missing market capitalization stays unknown rather than being inferred', () => {
  const candidate = evaluateCandidate({ ...observedToken, marketCapUsd: null }, now);
  assert.equal(candidate.status, 'incomplete');
  assert.equal(candidate.checks.find((check) => check.code === 'market_cap')?.status, 'unknown');
});

test('pool age and missing pool timestamps never restrict admission', () => {
  for (const poolCreatedAt of [null, '2020-01-01T00:00:00Z', '2026-10-24T00:29:59Z', '2026-10-25T00:00:00Z']) {
    const c = evaluateCandidate({ ...observedToken, poolCreatedAt }, now);
    assert.equal(c.status, 'awaiting_review');
    assert.equal(c.checks.some(check => check.code === 'pool_age'), false);
  }
});

test('market cap and liquidity use strict lower bounds without a market cap ceiling', () => {
  for (const [marketCapUsd, liquidityUsd, expected] of [
    [10000, 5001, 'rejected'], [10000.01, 5000, 'rejected'],
    [10000.01, 5000.01, 'awaiting_review'], [100000000, 5001, 'awaiting_review']
  ] as const) assert.equal(evaluateCandidate({...observedToken, marketCapUsd, liquidityUsd}, now).status, expected);
});

test('low liquidity and non-finite metrics cannot pass the initial cut', () => {
  assert.equal(evaluateCandidate({ ...observedToken, liquidityUsd: 4999 }, now).status, 'rejected');
  assert.equal(evaluateCandidate({ ...observedToken, volume24hUsd: Number.NaN }, now).status, 'incomplete');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { ObservationRunner } from '../src/server/observation/runner.ts';
import { ObservationStore } from '../src/server/storage/observationStore.ts';
import { JevMarketJudge } from '../src/server/judgments/jevMarketJudge.ts';
import { JevChainJudge } from '../src/server/judgments/jevChainJudge.ts';
import { JevCandidatePicker } from '../src/server/judgments/jevCandidatePicker.ts';
import { UpstreamError } from '../src/server/sources/http.ts';
import { isObservationRun } from '../src/shared/observationValidation.ts';
import { createLogger } from '../src/server/logging/logger.ts';
import { freshCandidate, modelResponse, chainAnswers, reviewNow } from './fixtures/ai.ts';
import { readyBatch } from './fixtures/observation.ts';

const silent = createLogger(() => {});
async function setup(options: { marketFailsAt?: number; marketRejects?: boolean; worth?: number; missingKey?: boolean } = {}) {
  const base = await freshCandidate();
  const tokens = [base.token, { ...base.token, id: 'solana:TokenB', address: 'TokenB' }];
  const calls = { market: 0, chain: 0, pick: 0 };
  const key = options.missingKey ? '' : 'fixture-key';
  const store = new ObservationStore(':memory:');
  const runner = new ObservationRunner({ store, logger: silent, now: () => reviewNow,
    source: { collect: async () => readyBatch(tokens) },
    evidence: { collect: async (token) => ({ ...base.evidence, tokenId: token.id, info: { ...base.evidence.info, raw: { ...base.evidence.info.raw, address: token.address } }, pool: { ...base.evidence.pool, raw: { ...base.evidence.pool.raw, base_address: token.address } } }) },
    judge: new JevMarketJudge(key, { logger: silent, fetcher: async () => {
      calls.market++; if (calls.market === options.marketFailsAt) throw new UpstreamError('unauthorized');
      return modelResponse({ momentum_already_spent: { type: 'noul', noul: options.marketRejects ? 0.95 : 0.2 }, liquidity_fits_ticket: { type: 'noul', noul: 0.9 } });
    } }),
    chainJudge: new JevChainJudge(key, { logger: silent, now: () => reviewNow, fetcher: async () => { calls.chain++; return modelResponse(chainAnswers); } }),
    picker: new JevCandidatePicker(key, { logger: silent, now: () => reviewNow, fetcher: async () => { calls.pick++; return modelResponse({
      best_candidate: { type: 'choice', choice: 'c1', confidence: 0.9, probabilities: { c0: 0.2, c1: 0.8 } }, worth_trading_at_all: { type: 'noul', noul: options.worth ?? 0.9 } });
    } }),
  });
  return { runner, store, calls };
}

test('market and platform-risk review lead to exactly one observation-only proposed selection', async () => {
  const { runner, store, calls } = await setup();
  try {
    await runner.runOnce(); const run = store.latest()!;
    assert.equal(run.status, 'completed'); assert.deepEqual(calls, { market: 2, chain: 2, pick: 1 });
    assert.equal(run.decision.status, 'proposed');
    if (run.decision.status !== 'proposed') throw new Error('missing proposal');
    assert.equal(run.decision.proposal.tokenId, 'solana:TokenB');
    assert.equal(run.decision.proposal.execution, 'disabled');
    assert.equal(isObservationRun(run), true);
    assert.equal(run.decision.proposal.socialStatus, 'unverified'); assert.equal(run.decision.proposal.sizeFactor, 0.6);
    assert.equal(run.candidates.filter((c) => c.status === 'review_passed').length, 2);
    assert.ok(run.events.some((e) => e.role === 'CHIEF' && e.status === 'completed'));
    assert.equal(run.events.some((e) => e.role === 'FILLS'), false);
    assert.equal('amount' in run.decision.proposal, false);
  } finally { await runner.stop(); store.close(); }
});

test('a later model failure prevents choosing an earlier passing candidate', async () => {
  const { runner, store, calls } = await setup({ marketFailsAt: 2 });
  try {
    await runner.runOnce(); const run = store.latest()!;
    assert.equal(run.status, 'partial'); assert.equal(run.decision.status, 'blocked');
    assert.deepEqual(calls, { market: 2, chain: 1, pick: 0 });
    assert.equal(run.candidates[0].chainJudgment?.passed, true);
    assert.equal('proposal' in run.decision, false);
  } finally { await runner.stop(); store.close(); }
});

test('low absolute worth and all rejected reviews are honest no-trade outcomes', async () => {
  for (const options of [{ worth: 0.19 }, { marketRejects: true }]) {
    const { runner, store, calls } = await setup(options);
    try {
      await runner.runOnce(); const run = store.latest()!;
      assert.equal(run.decision.status, 'no_trade'); assert.equal(run.error, null);
      if ('marketRejects' in options) assert.deepEqual(calls, { market: 2, chain: 0, pick: 0 });
    } finally { await runner.stop(); store.close(); }
  }
});

test('missing model credentials block review without any model calls or proposal', async () => {
  const { runner, store, calls } = await setup({ missingKey: true });
  try {
    await runner.runOnce();
    assert.equal(store.latest()!.decision.status, 'blocked'); assert.deepEqual(calls, { market: 0, chain: 0, pick: 0 });
  } finally { await runner.stop(); store.close(); }
});

test('shutdown during chain review preserves market evidence and cannot leave a proposal', async () => {
  const base = await freshCandidate(); const store = new ObservationStore(':memory:');
  let entered!: () => void; const waiting = new Promise<void>((resolve) => { entered = resolve; });
  const runner = new ObservationRunner({ store, logger: silent, now: () => reviewNow,
    source: { collect: async () => readyBatch([base.token]) }, evidence: { collect: async () => base.evidence },
    judge: { configured: true, evaluate: async (token) => ({ model: 'fixture', questionVersion: 'market-observation-v1',
      answers: { momentum_already_spent: 0.2, liquidity_fits_ticket: 0.9 }, passed: true, input: { token_id: token.id }, inputTokens: 10 }) },
    chainJudge: { configured: true, evaluate: async (_candidate, signal) => {
      entered(); return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new UpstreamError('cancelled')), { once: true }));
    } },
    picker: { configured: true, pick: async () => { throw new Error('must not pick'); } },
  });
  const work = runner.runOnce();
  try {
    await waiting; await runner.stop(); await work;
    const run = store.latest()!;
    assert.equal(run.status, 'interrupted'); assert.equal(run.decision.status, 'blocked');
    assert.equal(run.candidates[0].judgment?.passed, true);
    assert.equal('proposal' in run.decision, false);
  } finally { await runner.stop(); store.close(); }
});

test('evidence expiring while CHIEF awaits cannot publish an unreadable stale proposal', async () => {
  const { proposedRun } = await import('./fixtures/ai.ts');
  const { decideObservation } = await import('../src/server/observation/decisionWorkflow.ts');
  const fixture = await proposedRun(); let clock = reviewNow + 1199000;
  const run: import('../src/shared/observation.ts').ObservationRun = { ...fixture, status: 'running', finishedAt: null,
    candidates: [{ ...fixture.candidates[0], status: 'awaiting_review' }], decision: { status: 'blocked', reason: '审查中' } };
  run.decision = await decideObservation(run, { now: () => clock, signal: new AbortController().signal, logger: silent, event: () => {},
    judge: { configured: true, evaluate: async () => fixture.candidates[0].judgment! },
    chainJudge: { configured: true, evaluate: async () => fixture.candidates[0].chainJudgment },
    picker: { configured: true, pick: async () => { clock += 2000; return fixture.decision.judgment; } },
  });
  run.status = 'completed'; run.finishedAt = new Date(clock).toISOString();
  assert.equal(run.decision.status, 'blocked');
  assert.equal('proposal' in run.decision, false);
  assert.equal(isObservationRun(run), true);
});

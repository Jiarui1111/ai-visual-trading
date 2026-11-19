import test from 'node:test';
import assert from 'node:assert/strict';
import { isObservationRun } from '../src/shared/observationValidation.ts';
import { observationRun } from './fixtures/observation.ts';
import { proposedRun } from './fixtures/ai.ts';
import { aiReviewMarkup, decisionMarkup } from '../src/client/observation/decision.ts';

test('old observations and complete proposed decisions validate while unsafe selections are rejected', async () => {
  const run = await proposedRun();
  assert.equal(isObservationRun(observationRun()), true); assert.equal(isObservationRun(run), true);
  const unsafe = [
    { ...run, candidates: [{ ...run.candidates[0], evidence: { ...run.candidates[0].evidence, security: { ...run.candidates[0].evidence.security, raw: {} } } }] },
    { ...run, candidates: [{ ...run.candidates[0], token: { ...run.candidates[0].token, liquidityUsd: 1 } }] },
    { ...run, candidates: [{ ...run.candidates[0], judgment: { ...run.candidates[0].judgment!, input: null } }] },
    { ...run, candidates: [{ ...run.candidates[0], token: { ...run.candidates[0].token, priceUsd: null } }] },
    { ...run, sources: run.sources.map((source) => ({ ...source, state: 'failed' })) },
    { ...run, decision: { ...run.decision, proposal: { ...run.decision.proposal, tokenId: 'solana:Other' } } },
    { ...run, decision: { ...run.decision, proposal: { ...run.decision.proposal, execution: 'enabled' } } },
    { ...run, decision: { ...run.decision, proposal: { ...run.decision.proposal, sizeFactor: 1 } } },
    { ...run, candidates: [{ ...run.candidates[0], status: 'awaiting_review' }] },
    { ...run, candidates: [{ ...run.candidates[0], judgment: { ...run.candidates[0].judgment!, passed: false } }] },
    { ...run, candidates: [{ ...run.candidates[0], chainJudgment: { ...run.candidates[0].chainJudgment, answers: { concentration_is_exit_risk: 0.9, manipulated_activity_risk: 0.1 } } }] },
    { ...run, decision: { ...run.decision, judgment: { ...run.decision.judgment, selectedTokenId: 'solana:Other' } } },
  ];
  for (const value of unsafe) assert.equal(isObservationRun(value), false);
});

test('AI decision display shows evidence gaps, thresholds and observation-only selection with escaped model text', async () => {
  const run = await proposedRun();
  run.candidates[0].chainJudgment.model = '<script>alert(1)</script>';
  const review = aiReviewMarkup(run.candidates[0]); const decision = decisionMarkup(run);
  assert.match(review, /0.8/); assert.match(review, /0.75/); assert.match(review, /&lt;script&gt;/); assert.doesNotMatch(review, /<script>/);
  assert.match(decision, /未下单/); assert.match(decision, /社交/); assert.match(decision, /0.6/);
  assert.equal(decisionMarkup(null), '');
  assert.doesNotMatch(decisionMarkup(observationRun()), /拟交易意向已生成/);
});

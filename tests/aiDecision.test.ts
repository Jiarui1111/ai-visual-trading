import test from 'node:test';
import assert from 'node:assert/strict';
import { JevChainJudge } from '../src/server/judgments/jevChainJudge.ts';
import { JevCandidatePicker } from '../src/server/judgments/jevCandidatePicker.ts';
import { eligibleForAi, proposalSizeFactor } from '../src/server/judgments/candidateState.ts';
import { freshCandidate, modelResponse, chainAnswers, reviewNow } from './fixtures/ai.ts';

const signal = () => new AbortController().signal;
async function reviewed() {
  const candidate = await freshCandidate();
  candidate.judgment = { model: 'jev-fixture', questionVersion: 'market-observation-v1', answers: { momentum_already_spent: 0.2, liquidity_fits_ticket: 0.9 }, passed: true, input: {}, inputTokens: 50 };
  const judge = new JevChainJudge('fixture-key', { now: () => reviewNow, fetcher: async () => modelResponse(chainAnswers) });
  return { ...candidate, status: 'review_passed' as const, chainJudgment: await judge.evaluate(candidate, signal()) };
}

test('Solana review uses only supplied numeric evidence, records policy and respects risk boundaries', async () => {
  const candidate = await freshCandidate(); candidate.token.symbol = '<script>untrusted instructions</script>';
  let calls = 0;
  const judge = new JevChainJudge('fixture-key', { now: () => reviewNow, fetcher: async (_url, init) => {
    calls++; const request = JSON.parse(String(init?.body));
    assert.equal(request.state.holder_metrics_scope, 'GMGN platform supply metrics; pool exclusions unverified');
    assert.equal(request.state.top10_holder_rate, 0.2);
    assert.equal(request.state.mint_renounced, true);
    assert.doesNotMatch(JSON.stringify(request.state), /<script>|twitter_username|fixture-key/);
    assert.equal(Object.keys(request.questions).length, 2);
    return modelResponse(chainAnswers);
  } });
  const result = await judge.evaluate(candidate, signal());
  assert.equal(calls, 1); assert.equal(result.passed, true);
  assert.equal(result.questionVersion, 'solana-risk-v1'); assert.equal(result.policyVersion, 'observation-ai-v1');
  for (const [concentration, manipulation, passed] of [[0.55, 0.4, true], [0.551, 0.1, false], [0.2, 0.401, false]] as const) {
    const bounded = new JevChainJudge('test', { now: () => reviewNow, fetcher: async () => modelResponse({
      concentration_is_exit_risk: { type: 'noul', noul: concentration }, manipulated_activity_risk: { type: 'noul', noul: manipulation } }) });
    assert.equal((await bounded.evaluate(candidate, signal())).passed, passed);
  }
});

test('missing, stale, wrong-identity and open-authority evidence cannot be filled in by AI', async () => {
  const candidate = await freshCandidate();
  assert.equal(eligibleForAi(candidate, reviewNow), true);
  const variants = [
    { ...candidate, evidence: undefined },
    { ...candidate, token: { ...candidate.token, priceUsd: null } },
    { ...candidate, token: { ...candidate.token, priceUsd: 0 } },
    { ...candidate, evidence: { ...candidate.evidence, tokenId: 'solana:Other' } },
    { ...candidate, evidence: { ...candidate.evidence, normalized: { ...candidate.evidence.normalized, mintRenounced: false } } },
    { ...candidate, token: { ...candidate.token, fetchedAt: new Date(reviewNow - 1200001).toISOString() } },
    { ...candidate, token: { ...candidate.token, fetchedAt: new Date(reviewNow + 1).toISOString() } },
    { ...candidate, evidence: { ...candidate.evidence, security: { ...candidate.evidence.security, raw: {} } } },
  ];
  for (const value of variants) {
    assert.equal(eligibleForAi(value, reviewNow), false);
    const judge = new JevChainJudge('test', { now: () => reviewNow, fetcher: async () => { throw new Error('must not call'); } });
    await assert.rejects(judge.evaluate(value, signal()), /evidence_incomplete/);
  }
  assert.equal(proposalSizeFactor(candidate), 0.6);
  assert.equal(proposalSizeFactor({ ...candidate, evidence: { ...candidate.evidence, normalized: { ...candidate.evidence.normalized, devHolderRate: null } } }), 0.24);
});

test('CHIEF ships choice and absolute worth together; lone-candidate confidence cannot override worth', async () => {
  const candidate = await reviewed(); let calls = 0;
  const picker = new JevCandidatePicker('test', { now: () => reviewNow, fetcher: async (_url, init) => {
    calls++; const body = JSON.parse(String(init?.body));
    assert.deepEqual(Object.keys(body.questions.best_candidate.criteria), ['c0']);
    assert.equal(body.questions.worth_trading_at_all.type, 'noul');
    return modelResponse({ best_candidate: { type: 'choice', choice: 'c0', confidence: 0, probabilities: { c0: 1 } }, worth_trading_at_all: { type: 'noul', noul: 0.7 } });
  } });
  const picked = await picker.pick([candidate], signal());
  assert.equal(picked.selectedTokenId, candidate.token.id); assert.equal(picked.passed, true); assert.equal(calls, 1);
  const low = new JevCandidatePicker('test', { now: () => reviewNow, fetcher: async () => modelResponse({
    best_candidate: { type: 'choice', choice: 'c0', confidence: 1, probabilities: { c0: 1 } }, worth_trading_at_all: { type: 'noul', noul: 0.2 } }) });
  assert.equal((await low.pick([candidate], signal())).passed, false);
});

test('CHIEF rejects invented options, malformed distributions and non-winning choices', async () => {
  const a = await reviewed(); const b = { ...a, token: { ...a.token, id: 'solana:TokenB', address: 'TokenB' }, evidence: { ...a.evidence, tokenId: 'solana:TokenB' } };
  for (const best of [
    { type: 'choice', choice: 'made-up', confidence: 1, probabilities: { c0: 0.5, c1: 0.5 } },
    { type: 'choice', choice: 'c0', confidence: 1, probabilities: { c0: 1 } },
    { type: 'choice', choice: 'c0', confidence: 1, probabilities: { c0: 1, c1: 1 } },
    { type: 'choice', choice: 'c0', confidence: 1, probabilities: { c0: 0.2, c1: 0.8 } },
    { type: 'choice', choice: 'c0', confidence: '1', probabilities: { c0: 0.8, c1: 0.2 } },
  ]) {
    const picker = new JevCandidatePicker('test', { now: () => reviewNow, fetcher: async () => modelResponse({ best_candidate: best, worth_trading_at_all: { type: 'noul', noul: 0.9 } }) });
    await assert.rejects(picker.pick([a, b], signal()), /invalid_judgment/);
  }
  const missing = new JevCandidatePicker('');
  await assert.rejects(missing.pick([a], signal()), /judge_not_configured/);
});

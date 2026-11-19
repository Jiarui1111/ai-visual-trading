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
  for (const [concentration, manipulation, passed] of [[0.80, 0.75, true], [0.801, 0.1, false], [0.2, 0.751, false]] as const) {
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
    best_candidate: { type: 'choice', choice: 'c0', confidence: 1, probabilities: { c0: 1 } }, worth_trading_at_all: { type: 'noul', noul: 0.19 } }) });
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

test('all twenty reviewed candidates reach CHIEF and its result remains valid for the client', async () => {
  const { decideObservation } = await import('../src/server/observation/decisionWorkflow.ts');
  const { proposedRun } = await import('./fixtures/ai.ts');
  const { validPickJudgment } = await import('../src/shared/aiDecisionValidation.ts');
  const run: import('../src/shared/observation.ts').ObservationRun = await proposedRun();
  const base = run.candidates[0];
  run.candidates = Array.from({ length: 20 }, (_, i) => {
    const c = structuredClone(base);
    c.token.id = `solana:Review${i}`; c.token.address = `Review${i}`;
    c.evidence!.tokenId = c.token.id;
    c.judgment!.input.token_id = c.token.id;
    c.chainJudgment!.input.token_id = c.token.id;
    c.status = 'awaiting_review';
    return c;
  });
  let marketCalls = 0, riskCalls = 0;
  const picker = new JevCandidatePicker('fixture', { now: () => reviewNow, fetcher: async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    assert.equal(body.state.candidates.length, 20);
    return modelResponse({best_candidate: {type: 'choice', choice: 'c19', confidence: 0.9,
      probabilities: Object.fromEntries(Array.from({length:20}, (_,i)=>[`c${i}`,i===19?1:0]))},
      worth_trading_at_all: {type:'noul',noul:0.8}});
  }});
  const decision = await decideObservation(run, {
    judge: { configured:true, evaluate:async token=>{marketCalls++;return {...base.judgment!,input:{...base.judgment!.input,token_id:token.id}};} },
    chainJudge: {configured:true,evaluate:async c=>{riskCalls++;return {...base.chainJudgment!,input:{...base.chainJudgment!.input,token_id:c.token.id}};}},
    picker, signal:signal(), now:()=>reviewNow, event:()=>{}, logger:{log:()=>{}}
  });
  assert.equal(marketCalls,20); assert.equal(riskCalls,20);
  assert.equal(decision.status,'proposed');
  assert.ok('judgment' in decision && validPickJudgment(decision.judgment,run.candidates));
  assert.equal(decision.judgment?.selectedTokenId,'solana:Review19');
  await assert.rejects(picker.pick([...run.candidates, run.candidates[0]], signal()), /evidence_incomplete/);
});

test('CHIEF accepts worth at least 0.20 while historical decisions retain their recorded threshold', async () => {
  const { validPickJudgment } = await import('../src/shared/aiDecisionValidation.ts');
  const { proposedRun } = await import('./fixtures/ai.ts');
  const run = await proposedRun(); const candidate = run.candidates[0];
  for (const [worth, expected] of [[0.1999,false],[0.20,true],[0.3,true],[0.42,true]] as const) {
    const picker = new JevCandidatePicker('fixture', {now:()=>reviewNow,fetcher:async()=>modelResponse({
      best_candidate:{type:'choice',choice:'c0',confidence:0.9,probabilities:{c0:1}},worth_trading_at_all:{type:'noul',noul:worth}
    })});
    const result = await picker.pick([candidate],signal());
    assert.equal(result.passed,expected);
    assert.equal(validPickJudgment(result,[candidate]),true);
    const historical = structuredClone(result);
    delete historical.input.selection_policy;
    historical.passed = false;
    assert.equal(validPickJudgment(historical,[candidate]),true);
  }
});

test('AI evidence uses the same relaxed market rules without requiring pool age', async () => {
  const { evaluateCandidate } = await import('../src/server/observation/rules.ts');
  const c = await freshCandidate();
  const token = {...c.token, poolCreatedAt:null, marketCapUsd:5000.01,liquidityUsd:5000.01};
  assert.equal(eligibleForAi({...c,...evaluateCandidate(token,reviewNow)},reviewNow),true);
  assert.equal(eligibleForAi({...c,token:{...token,marketCapUsd:5000}},reviewNow),false);
  assert.equal(eligibleForAi({...c,token:{...token,liquidityUsd:5000}},reviewNow),false);
});

test('relaxed scores are consistent across live judgments and persisted review validation', async () => {
  const { JevMarketJudge } = await import('../src/server/judgments/jevMarketJudge.ts');
  const { hasValidReview, validChainJudgment } = await import('../src/shared/aiDecisionValidation.ts');
  const candidate = await freshCandidate();
  candidate.judgment = await new JevMarketJudge('fixture',{fetcher:async()=>modelResponse({
    momentum_already_spent:{type:'noul',noul:0.9},liquidity_fits_ticket:{type:'noul',noul:0.3}
  })}).evaluate(candidate.token,signal());
  const chainJudgment = await new JevChainJudge('fixture',{now:()=>reviewNow,fetcher:async()=>modelResponse({
    concentration_is_exit_risk:{type:'noul',noul:0.8},manipulated_activity_risk:{type:'noul',noul:0.75}
  })}).evaluate(candidate,signal());
  const reviewed = {...candidate,status:'review_passed' as const,chainJudgment};
  assert.equal(hasValidReview(reviewed),true);
  const legacy = structuredClone(reviewed);
  delete legacy.chainJudgment.input.review_policy;
  legacy.chainJudgment.passed=false;
  assert.equal(validChainJudgment(legacy.chainJudgment,legacy),true);
  assert.equal(hasValidReview(legacy),false);
  const unknownChain=structuredClone(reviewed.chainJudgment);
  unknownChain.input.review_policy='unknown-policy'; unknownChain.passed=false;
  assert.equal(validChainJudgment(unknownChain,reviewed),false);
  const unknown=structuredClone(reviewed);
  unknown.judgment!.input.review_policy='unknown-policy';
  assert.equal(hasValidReview(unknown),false);
});

test('multi-candidate confidence accepts 0.30 and retains old confidence and worth policies', async () => {
  const {passesSelection}=await import('../src/shared/aiPolicy.ts');
  assert.equal(passesSelection(0.2,0.3,2,{selection_policy:'market-selection-v3'}),true);
  assert.equal(passesSelection(0.2,0.2999,2,{selection_policy:'market-selection-v3'}),false);
  assert.equal(passesSelection(0.3,0.9,1,{selection_policy:'market-selection-v2'}),false);
  assert.equal(passesSelection(0.3001,0.6,2,{selection_policy:'market-selection-v2'}),true);
  assert.equal(passesSelection(0.65,0.59,2,{}),false);
  assert.equal(passesSelection(0.65,0.6,2,{}),true);
  assert.equal(passesSelection(1,1,1,{selection_policy:'unknown'}),false);
});

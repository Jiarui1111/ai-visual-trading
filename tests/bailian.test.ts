import test from 'node:test';
import assert from 'node:assert/strict';
import { readRuntimeConfig } from '../src/server/config.ts';
import { createJudges } from '../src/server/judgments/factory.ts';
import { BailianClient } from '../src/server/judgments/bailianClient.ts';
import { decideObservation } from '../src/server/observation/decisionWorkflow.ts';
import { createLogger } from '../src/server/logging/logger.ts';
import type { ObservationRun } from '../src/shared/observation.ts';
import { isObservationRun } from '../src/shared/observationValidation.ts';
import { aiReviewMarkup, decisionMarkup } from '../src/client/observation/decision.ts';
import { freshCandidate, reviewNow } from './fixtures/ai.ts';
import { observationRun, readyBatch } from './fixtures/observation.ts';

const signal = () => new AbortController().signal;
const silent = createLogger(() => {});
function completion(answers: unknown, extra: Record<string, unknown> = {}) {
  return Response.json({ model: 'qwen3.5-flash', choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify({ answers }) } }],
    usage: { prompt_tokens: 100, completion_tokens: 40, total_tokens: 140 }, ...extra });
}
const market = { momentum_already_spent: { type: 'noul', noul: 0.2 }, liquidity_fits_ticket: { type: 'noul', noul: 0.9 } };
const risk = { concentration_is_exit_risk: { type: 'noul', noul: 0.1 }, manipulated_activity_risk: { type: 'noul', noul: 0.2 } };
const pick = { best_candidate: { type: 'choice', choice: 'c0', confidence: 1, probabilities: { c0: 1 } }, worth_trading_at_all: { type: 'noul', noul: 0.8 } };

test('provider configuration selects Bailian only when configured and rejects unsupported providers/models', () => {
  assert.equal(readRuntimeConfig({}, '/project').aiProvider, 'jev');
  const c = readRuntimeConfig({ DASHSCOPE_API_KEY: 'fixture' }, '/project');
  assert.equal(c.aiProvider, 'bailian'); assert.equal(c.bailianModel, 'qwen3.5-122b-a10b');
  assert.equal(readRuntimeConfig({ DASHSCOPE_API_KEY: 'fixture', AI_PROVIDER: 'jev' }, '/project').aiProvider, 'jev');
  assert.throws(() => readRuntimeConfig({ AI_PROVIDER: 'typo' }, '/project'), /AI_PROVIDER/);
  assert.throws(() => readRuntimeConfig({ DASHSCOPE_MODEL: 'unverified-model' }, '/project'), /DASHSCOPE_MODEL/);
});

test('Bailian drives market/risk/CHIEF with audited estimates and persists a readable proposal without execution', async () => {
  const candidate = await freshCandidate();
  const calls: string[] = [], lines: string[] = [];
  const judges = createJudges(readRuntimeConfig({ DASHSCOPE_API_KEY: 'never-expose-key' }, '/project'), { now: () => reviewNow,
    logger: createLogger((_level, line) => lines.push(line)), fetcher: async (url, init) => {
      assert.equal(String(url), 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions');
      const body = JSON.parse(String(init?.body));
      assert.equal(body.enable_thinking, false); assert.equal(body.response_format.type, 'json_object');
      assert.ok(body.max_tokens <= 1024); assert.equal(body.model, 'qwen3.5-flash');
      const request = JSON.parse(body.messages[1].content); calls.push(request.question_version);
      return completion(request.question_version === 'market-observation-v1' ? market : request.question_version === 'solana-risk-v1' ? risk : pick);
    } });
  const run: ObservationRun = { ...observationRun(), candidates: [candidate], sourceStatus: 'ready' as const, feed: 'trending-1h' as const,
    sources: readyBatch([candidate.token]).reports.filter((s) => s.source === 'GMGN') };
  run.decision = await decideObservation(run, { ...judges, logger: silent, now: () => reviewNow, signal: signal(), event: () => {} });
  assert.deepEqual(calls, ['market-observation-v1', 'solana-risk-v1', 'pick-v1']);
  assert.equal(run.decision.status, 'proposed');
  if (run.decision.status !== 'proposed') throw new Error('expected proposal');
  assert.equal(run.decision.proposal.execution, 'disabled');
  assert.equal(run.decision.proposal.policyVersion, 'observation-qwen-v1');
  assert.equal(run.candidates[0].judgment?.assessment?.scoreKind, 'model_estimate');
  assert.deepEqual(run.decision.judgment.assessment?.usage, { inputTokens: 100, outputTokens: 40, totalTokens: 140 });
  assert.equal(isObservationRun(JSON.parse(JSON.stringify(run))), true);
  assert.match(decisionMarkup(run), /模型估计/); assert.match(aiReviewMarkup(run.candidates[0]), /模型估计/);
  assert.match(lines.join('\n'), /bailian.request.completed/); assert.match(lines.join('\n'), /"totalTokens":140/);
  assert.doesNotMatch(lines.join('\n'), /never-expose-key|Bearer|messages/);
  const forged = structuredClone(run); if (forged.decision.status !== 'proposed') throw new Error('expected proposal'); forged.decision.proposal.policyVersion = 'observation-ai-v1';
  assert.equal(isObservationRun(forged), false);
  const missing = structuredClone(run); delete missing.candidates[0].judgment!.assessment;
  assert.equal(isObservationRun(missing), false);
  const wrongModel = structuredClone(run); wrongModel.candidates[0].judgment!.model = 'jev-fixture-version';
  assert.equal(isObservationRun(wrongModel), false);
});

test('missing Bailian key cannot fall back to Jev or issue any request', async () => {
  const judges = createJudges(readRuntimeConfig({ AI_PROVIDER: 'bailian', TYPESAFE_API_KEY: 'different-key' }, '/project'), {
    logger: silent, fetcher: async () => { throw new Error('must not call'); } });
  assert.equal(judges.judge.configured, false);
  await assert.rejects(judges.judge.evaluate((await freshCandidate()).token, signal()), /judge_not_configured/);
});

test('invalid/truncated/ambiguous JSON, invalid usage and out-of-range scores are rejected', async () => {
  const questions = { test: { type: 'noul', instructions: 'test evidence' } };
  const malformed = [
    completion([{ type: 'noul', noul: 0.25 }]),
    completion({ test: { type: 'noul', noul: 1.1 } }), completion({}),
    completion({ test: { type: 'noul', noul: 0.5 }, extra: {} }),
    completion({ test: { type: 'noul', noul: 0.5 } }, { usage: { prompt_tokens: -1, completion_tokens: 1, total_tokens: 0 } }),
    completion({}, { choices: [{ finish_reason: 'length', message: { content: '{"answers":{}}' } }] }),
    completion({}, { choices: [{ finish_reason: 'stop', message: { content: '```json\n{}\n```' } }] }),
  ];
  for (const response of malformed) {
    const client = new BailianClient('fixture', 'qwen3.5-flash', { logger: silent, fetcher: async () => response });
    await assert.rejects(client.ask({}, questions, 'market-observation-v1', signal()), /invalid_judgment/);
  }
});

test('quota errors stay distinct from model rejection and never leak upstream text', async () => {
  const lines: string[] = [];
  const client = new BailianClient('secret-fixture', 'qwen3.5-flash', { logger: createLogger((_l, line) => lines.push(line)),
    fetcher: async () => Response.json({ error: { code: 'AllocationQuota.FreeTierOnly', message: 'unsafe secret-fixture' } }, { status: 403 }) });
  await assert.rejects(client.ask({}, market, 'market-observation-v1', signal()), /free_quota_exhausted/);
  assert.match(lines.join('\n'), /free_quota_exhausted/); assert.doesNotMatch(lines.join('\n'), /secret-fixture|unsafe/);
});

const eighteenScores = {c0:0.035,c1:0.042,c2:0.028,c3:0.018,c4:0.022,c5:0.048,c6:0.015,c7:0.025,c8:0.012,c9:0.01,c10:0.032,c11:0.038,c12:0.02,c13:0.014,c14:0.028,c15:0.036,c16:0.024,c17:0.071};
const eighteenQuestions = {best_candidate:{type:'choice',criteria:Object.fromEntries(Object.keys(eighteenScores).map(k=>[k,k]))},worth_trading_at_all:{type:'noul'}};

test('Bailian preserves and normalizes the reproduced eighteen-candidate score sum of 0.518', async()=>{
  const {validChoice}=await import('../src/shared/judgmentValidation.ts');
  const lines:string[]=[];
  const client=new BailianClient('secret-fixture','qwen3.5-flash',{logger:createLogger((_l,line)=>lines.push(line)),fetcher:async()=>completion({
    best_candidate:{type:'choice',choice:'c17',confidence:0.62,probabilities:eighteenScores},worth_trading_at_all:{type:'noul',noul:0.35}
  })});
  const result=await client.ask({},eighteenQuestions,'pick-v1',signal());
  const answer=result.answers.best_candidate as import('../src/shared/aiDecision.ts').ChoiceAnswer;
  assert.equal(validChoice(answer,Object.keys(eighteenScores)),true);
  assert.equal(answer.choice,'c17'); assert.equal(answer.confidence,0.62);
  assert.ok(Math.abs(Object.values(answer.probabilities).reduce((a,b)=>a+b,0)-1)<1e-12);
  assert.deepEqual(answer.normalization?.rawProbabilities,eighteenScores);
  assert.match(lines.join('\n'),/bailian.choice.normalized/);
  assert.doesNotMatch(lines.join('\n'),/secret-fixture|Bearer|messages/);
  const forged=structuredClone(answer);forged.normalization!.rawProbabilities.c0=0.9;
  assert.equal(validChoice(forged,Object.keys(eighteenScores)),false);
});

test('Bailian refuses malformed choices and logs a specific validation reason without response text', async()=>{
  const options={c0:'a',c1:'b'};
  const bad=[
    {choice:'c0',probabilities:{c0:0,c1:0}},
    {choice:'c0',probabilities:{c0:0.2}},
    {choice:'c0',probabilities:{c0:0.2,c1:0.3}},
    {choice:'c0',probabilities:{c0:1.1,c1:0.1}},
    {choice:'c2',probabilities:{c0:0.2,c1:0.1}},
    {choice:'c0',probabilities:{c0:0.2,c1:0.1,extra:0.1}},
    {choice:'c0',probabilities:{c0:0.2,c1:-0.1}},
    {choice:'c0',probabilities:{c0:0.2,c1:0.1},normalization:{method:'sum',rawProbabilities:{c0:0.2,c1:0.1}}},
  ];
  for(const value of bad){
    const lines:string[]=[];
    const client=new BailianClient('secret-fixture','qwen3.5-flash',{logger:createLogger((_l,line)=>lines.push(line)),fetcher:async()=>completion({best_candidate:{type:'choice',confidence:0.6,...value}})});
    await assert.rejects(client.ask({}, {best_candidate:{type:'choice',criteria:options}},'pick-v1',signal()),/invalid_judgment/);
    assert.match(lines.join('\n'),/validationReason/);
    assert.doesNotMatch(lines.join('\n'),/secret-fixture|Bearer|messages/);
  }
});

test('eighteen-candidate CHIEF normalization survives full workflow and persisted record validation', async()=>{
  const base=await freshCandidate();
  const candidates=Array.from({length:18},(_,i)=>{
    const c=structuredClone(base);c.token.id=`solana:Choice${i}`;c.token.address=`Choice${i}`;c.evidence.tokenId=c.token.id;return c;
  });
  const judges=createJudges(readRuntimeConfig({DASHSCOPE_API_KEY:'fixture'},'/project'),{
    now:()=>reviewNow,logger:silent,fetcher:async(_url,init)=>{
      const q=JSON.parse(JSON.parse(String(init?.body)).messages[1].content).question_version;
      return completion(q==='market-observation-v1'?market:q==='solana-risk-v1'?risk:{
        best_candidate:{type:'choice',choice:'c17',confidence:0.62,probabilities:eighteenScores},
        worth_trading_at_all:{type:'noul',noul:0.35}});
    }});
  const run:ObservationRun={...observationRun(),candidates,sourceStatus:'ready',feed:'trending-1h',
    sources:readyBatch(candidates.map(c=>c.token)).reports.filter(r=>r.source==='GMGN')};
  run.decision=await decideObservation(run,{...judges,logger:silent,now:()=>reviewNow,signal:signal(),event:()=>{}});
  assert.equal(run.decision.status,'proposed');
  if(run.decision.status!=='proposed')throw Error('expected proposal');
  assert.equal(run.decision.proposal.tokenId,'solana:Choice17');
  assert.equal(run.decision.judgment.answers.best_candidate.normalization?.method,'sum');
  assert.equal(isObservationRun(JSON.parse(JSON.stringify(run))),true);
  const forged=structuredClone(run);
  forged.decision.judgment!.answers.best_candidate.normalization!.rawProbabilities.c0=0.9;
  assert.equal(isObservationRun(forged),false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { JevMarketJudge } from '../src/server/judgments/jevMarketJudge.ts';
import { observedToken } from './fixtures/observation.ts';

test('Jev adapter sends one structured market request and keeps the actual model version', async () => {
  let requests = 0;
  let sent: { url: string; init?: RequestInit } | null = null;
  const judge = new JevMarketJudge('test-local-key', { fetcher: async (url, init) => {
    requests++;
    sent = { url: String(url), init };
    return Response.json({ model: 'jev-version-for-test', answers: {
      momentum_already_spent: { type: 'noul', noul: 0.2 }, liquidity_fits_ticket: { type: 'noul', noul: 0.7 },
    }, usage: { input_tokens: 150 } });
  } });
  const result = await judge.evaluate({ ...observedToken, sourceSnapshot: { price_change_percentage: { h1: '-12.5' } } }, new AbortController().signal);
  assert.equal(requests, 1);
  const requestInfo = sent as unknown as { url: string; init: RequestInit };
  assert.equal(requestInfo.url, 'https://api.typesafe.ai/v1/systemone');
  assert.equal((requestInfo.init.headers as Record<string, string>).Authorization, 'Bearer test-local-key');
  const request = JSON.parse(String(requestInfo.init.body));
  assert.equal(request.state.token_id, observedToken.id);
  assert.equal(Object.keys(request.questions).length, 2);
  assert.equal(request.state.volume_to_market_cap, 40000 / 60000);
  assert.equal(request.state.price_change_h1_percent, -12.5);
  assert.equal(result.model, 'jev-version-for-test');
  assert.equal(result.passed, true);
  assert.equal(JSON.stringify(result).includes('test-local-key'), false);
});

test('missing credentials, malformed numbers and unknown question types cannot pass', async () => {
  const absent = new JevMarketJudge('');
  assert.equal(absent.configured, false);
  await assert.rejects(absent.evaluate(observedToken, new AbortController().signal), /judge_not_configured/);
  for (const invalid of [1.1, null, '0.9', 'wrong-type']) {
    const judge = new JevMarketJudge('test', { fetcher: async () => Response.json({ model: 'test', answers: {
      momentum_already_spent: { type: invalid === 'wrong-type' ? 'choice' : 'noul', noul: invalid === 'wrong-type' ? 0.3 : invalid }, liquidity_fits_ticket: { type: 'noul', noul: 0.8 },
    } }) });
    await assert.rejects(judge.evaluate(observedToken, new AbortController().signal), /invalid_judgment/);
  }
});

test('GMGN normalized change and interval evidence drive market inputs without legacy source assumptions', async () => {
  const judge = new JevMarketJudge('test', { fetcher: async (_url, init) => {
    const request = JSON.parse(String(init?.body));
    assert.equal(request.state.price_change_h1_percent, -5);
    assert.equal(request.state.volume_24h_usd, null);
    assert.equal(request.state.market_data_scope, 'token');
    assert.match(request.state.evidence_limitations, /social.*not verified/i);
    assert.doesNotMatch(request.state.evidence_limitations, /Pool metrics only/);
    return Response.json({ model: 'test', answers: { momentum_already_spent: { type: 'noul', noul: 0.2 }, liquidity_fits_ticket: { type: 'noul', noul: 0.7 } } });
  } });
  await judge.evaluate({ ...observedToken, source: 'GMGN', priceChange1hPercent: -5, volume24hUsd: null, sourceSnapshot: {} }, new AbortController().signal);
});

test('market scoring accepts broader momentum and liquidity fit while retaining explicit boundaries', async () => {
  for (const [momentum, fit, passed] of [[0.9,0.3,true],[0.9001,0.3,false],[0.9,0.2999,false]] as const) {
    const judge = new JevMarketJudge('fixture',{fetcher:async()=>Response.json({model:'test',answers:{
      momentum_already_spent:{type:'noul',noul:momentum},liquidity_fits_ticket:{type:'noul',noul:fit}
    }})});
    assert.equal((await judge.evaluate(observedToken,new AbortController().signal)).passed,passed);
  }
});

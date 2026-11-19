import test from 'node:test';
import assert from 'node:assert/strict';
import { GmgnClient } from '../src/server/sources/gmgn/client.ts';
import { GmgnEvidenceSource } from '../src/server/sources/gmgn/evidence.ts';
import { applyEvidence, reviewEvidence } from '../src/server/observation/evidenceReview.ts';
import { evaluateCandidate } from '../src/server/observation/rules.ts';
import { observedToken } from './fixtures/observation.ts';

import { gmgnToken, evidenceSource } from './fixtures/gmgn.ts';

test('GMGN evidence keeps interval and creation scopes distinct and never implies full safety', async () => {
  const evidence = await evidenceSource().collect(gmgnToken, new AbortController().signal);
  assert.equal(evidence.normalized.volume24hUsd, 50000);
  assert.equal(evidence.normalized.trades24h, 200);
  assert.equal(evidence.normalized.poolCreatedAt, observedToken.poolCreatedAt);
  assert.equal(evidence.normalized.top10HolderRate, 0.2);
  const token = applyEvidence(gmgnToken, evidence);
  assert.equal(token.volume1hUsd, 5000); assert.equal(token.volume24hUsd, 50000);
  assert.deepEqual(token.sourceSnapshot, gmgnToken.sourceSnapshot);
  assert.equal(evaluateCandidate(token, Date.parse(observedToken.fetchedAt)).status, 'awaiting_review');
  assert.equal(reviewEvidence(evidence), 'awaiting_review');
  assert.equal(evidence.normalized.projectX, '<script>bad</script>');
});

test('wrong identities and missing pool timestamps cannot become passing evidence', async () => {
  for (const info of [{ address: 'OtherToken' }, { address: 'TokenA', chain: 'bsc' }, {}]) {
    const evidence = await evidenceSource({ '/v1/token/info': info }).collect(gmgnToken, new AbortController().signal);
    assert.equal(evidence.info.state, 'failed'); assert.equal(reviewEvidence(evidence), 'incomplete');
  }
  const evidence = await evidenceSource({ '/v1/token/pool_info': { base_address: 'OtherToken', address: 'PoolA', creation_timestamp: 1 } }).collect(gmgnToken, new AbortController().signal);
  assert.equal(evidence.pool.state, 'failed'); assert.equal(evidence.normalized.poolCreatedAt, null);
  const missing = await evidenceSource({ '/v1/token/pool_info': { base_address: 'TokenA', address: 'PoolA' } }).collect(gmgnToken, new AbortController().signal);
  assert.equal(missing.normalized.poolCreatedAt, null);
});

test('Solana authority facts block before AI and unknown authorities stay incomplete', async () => {
  for (const [security, expected] of [[{ renounced_mint: false, renounced_freeze_account: true }, 'rejected'], [{ is_honeypot: '' }, 'incomplete']] as const) {
    const evidence = await evidenceSource({ '/v1/token/security': security }).collect(gmgnToken, new AbortController().signal);
    assert.equal(reviewEvidence(evidence), expected);
  }
  const evidence = await evidenceSource({ '/v1/token/security': { renounced_mint: true, renounced_freeze_account: true, top_10_holder_rate: 2 } }).collect(gmgnToken, new AbortController().signal);
  assert.equal(evidence.normalized.top10HolderRate, null);
});

test('authentication and rate limiting retain prior evidence and stop remaining token requests', async () => {
  for (const code of [401, 429]) {
    let calls = 0;
    const source = new GmgnEvidenceSource(new GmgnClient('test', { sleep: async () => {}, fetcher: async () => {
      calls++; return Response.json(calls === 1 ? { code: 0, data: { address: 'TokenA' } } : { code, message: 'private-detail' });
    } }));
    const evidence = await source.collect(gmgnToken, new AbortController().signal);
    assert.equal(calls, 2); assert.equal(evidence.info.state, 'ready');
    assert.equal(evidence.security.state, 'failed'); assert.equal(evidence.pool.state, 'skipped');
    assert.equal(JSON.stringify(evidence).includes('private-detail'), false);
  }
});

test('pool_info uses pool_address when address identifies the token', async () => {
  const e=await evidenceSource({'/v1/token/pool_info':{
    base_address:'TokenA',address:'TokenA',pool_address:'PoolA',creation_timestamp:1
  }}).collect(gmgnToken,new AbortController().signal);
  assert.equal(e.normalized.poolAddress,'PoolA');
  assert.equal(applyEvidence(gmgnToken,e).poolAddress,'PoolA');
});

test('missing or invalid explicit pool identities cannot fall back to the token address', async () => {
  for(const row of [
    {base_address:'TokenA',address:'TokenA'},
    {base_address:'TokenA',address:'PoolA',pool_address:''},
    {base_address:'TokenA',address:'PoolA',pool_address:'TokenA'},
  ]){
    const e=await evidenceSource({'/v1/token/pool_info':row}).collect(gmgnToken,new AbortController().signal);
    assert.equal(e.normalized.poolAddress,null);
    assert.equal(reviewEvidence(e),'incomplete');
  }
  const legacy=await evidenceSource({'/v1/token/pool_info':{base_address:'TokenA',address:'PoolA'}}).collect(gmgnToken,new AbortController().signal);
  assert.equal(legacy.normalized.poolAddress,'PoolA');
});

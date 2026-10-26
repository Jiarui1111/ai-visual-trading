import test from 'node:test';
import assert from 'node:assert/strict';
import { evidenceSource, gmgnToken } from './fixtures/gmgn.ts';
import { observationRun } from './fixtures/observation.ts';
import { evaluateCandidate } from '../src/server/observation/rules.ts';
import { isObservationRun } from '../src/shared/observationValidation.ts';
import { gmgnEvidenceMarkup } from '../src/client/observation/evidence.ts';
import { sourceCards } from '../src/client/observation/sources.ts';

test('GMGN evidence validates alongside old records and rejects malformed nested fields', async () => {
  const evidence = await evidenceSource().collect(gmgnToken, new AbortController().signal);
  const candidate = { ...evaluateCandidate(gmgnToken, Date.now()), evidence };
  const run = { ...observationRun(), candidates: [candidate] };
  assert.equal(isObservationRun(run), true); assert.equal(isObservationRun(observationRun()), true);
  for (const normalized of [{ ...evidence.normalized, mintRenounced: 'true' }, { ...evidence.normalized, top10HolderRate: 2 }]) {
    assert.equal(isObservationRun({ ...run, candidates: [{ ...candidate, evidence: { ...evidence, normalized } }] }), false);
  }
  assert.equal(isObservationRun({ ...run, candidates: [{ ...candidate, evidence: { ...evidence, tokenId: 'solana:Other' } }] }), false);
  assert.equal(isObservationRun({ ...run, candidates: [{ ...candidate, evidence: { ...evidence, pool: { ...evidence.pool, state: 'fake' } } }] }), false);
});

test('evidence display escapes external content and marks social content as unverified', async () => {
  const evidence = await evidenceSource().collect(gmgnToken, new AbortController().signal);
  const html = gmgnEvidenceMarkup(evidence);
  assert.match(html, /&lt;script&gt;/); assert.doesNotMatch(html, /<script>/);
  assert.match(html, /社交内容未核验/); assert.match(html, /GMGN 平台口径/);
  assert.match(html, /\/v1\/token\/security/);
  const cards = sourceCards(null);
  assert.match(cards, /GMGN/); assert.doesNotMatch(cards, /GeckoTerminal|OKX/);
});

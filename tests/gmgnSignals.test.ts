import test from 'node:test';
import assert from 'node:assert/strict';
import { aiEvidenceIssues } from '../src/shared/aiEvidence.ts';
import { freshCandidate, reviewNow, modelResponse, chainAnswers } from './fixtures/ai.ts';
import { evidenceSource, gmgnToken } from './fixtures/gmgn.ts';
import { eligibleForAi, chainInput, proposalSizeFactor } from '../src/server/judgments/candidateState.ts';
import { JevChainJudge } from '../src/server/judgments/jevChainJudge.ts';
import { createLogger } from '../src/server/logging/logger.ts';

const silent = createLogger(() => {});
function solanaEvidence(candidate: Awaited<ReturnType<typeof freshCandidate>>, stat: Record<string, unknown>) {
  const evidence = candidate.evidence;
  return { ...candidate, evidence: { ...evidence,
    info: { ...evidence.info, raw: { ...evidence.info.raw, address: candidate.token.address, stat } },
    security: { ...evidence.security, raw: { address: candidate.token.address, renounced_mint: true, renounced_freeze_account: true, top_10_holder_rate: 0.2 } } } };
}

test('live-shaped Solana info.stat activity enables review without inventing wash/rug or insider holdings', async () => {
  const candidate = solanaEvidence(await freshCandidate(), {
    top_rat_trader_percentage: '0', top_bundler_trader_percentage: '0.1151', bot_degen_rate: '0.5741', dev_team_hold_rate: '0',
  });
  assert.equal(eligibleForAi(candidate, reviewNow), true);
  const input = chainInput(candidate);
  assert.equal(input.rat_trader_volume_rate, 0);
  assert.equal(input.bundler_trader_volume_rate, 0.1151);
  assert.equal(input.bot_wallet_rate, 0.5741);
  assert.equal(input.insider_holder_rate, null);
  assert.equal(input.wash_trading, null); assert.equal(input.rug_risk, null);
  assert.deepEqual(input.activity_signal_sources, {
    wash_trading: null, rug_risk: null, insider_holder_rate: null,
    rat_trader_volume_rate: 'info.stat.top_rat_trader_percentage',
    bundler_trader_volume_rate: 'info.stat.top_bundler_trader_percentage',
    bot_wallet_rate: 'info.stat.bot_degen_rate',
  });
  const judge = new JevChainJudge('fixture', { logger: silent, now: () => reviewNow, fetcher: async () => modelResponse(chainAnswers) });
  assert.equal((await judge.evaluate(candidate, new AbortController().signal)).passed, true);
});

test('missing/malformed/out-of-range or wrong-token nested signals never become clean evidence', async () => {
  const base = await freshCandidate();
  for (const stat of [{}, { top_bundler_trader_percentage: '' }, { top_rat_trader_percentage: null },
    { bot_degen_rate: false }, { top_bundler_trader_percentage: '115.1' }, { bot_degen_rate: -0.1 },
    { top_rat_trader_percentage: {} }, { top_bundler_trader_percentage: 'NaN' }]) {
    assert.equal(eligibleForAi(solanaEvidence(base, stat), reviewNow), false);
    assert.deepEqual(aiEvidenceIssues(solanaEvidence(base, stat), reviewNow), ['activity_signals_missing']);
  }
  const zero = solanaEvidence(base, { top_rat_trader_percentage: '0' });
  assert.equal(eligibleForAi(zero, reviewNow), true);
  zero.evidence.info.raw.address = 'OtherToken';
  assert.equal(eligibleForAi(zero, reviewNow), false);
});

test('developer holding ratio falls back to info.stat preserving zero and unknown separately', async () => {
  for (const [value, expected] of [['0', 0], ['0.02', 0.02], ['', null], [false, null], [2, null]] as const) {
    const evidence = await evidenceSource({
      '/v1/token/info': { address: 'TokenA', price: { volume_24h: 50000, swaps_24h: 200 }, stat: { dev_team_hold_rate: value } },
      '/v1/token/security': { renounced_mint: true, renounced_freeze_account: true, top_10_holder_rate: 0.2 },
    }).collect(gmgnToken, new AbortController().signal);
    assert.equal(evidence.normalized.devHolderRate, expected);
    assert.equal(proposalSizeFactor({ ...(await freshCandidate()), evidence }), expected === null ? 0.24 : 0.6);
  }
});

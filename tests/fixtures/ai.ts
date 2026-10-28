import { gmgnToken, evidenceSource } from './gmgn.ts';
import { applyEvidence } from '../../src/server/observation/evidenceReview.ts';
import { evaluateCandidate } from '../../src/server/observation/rules.ts';
export const reviewNow = Date.parse('2026-10-28T08:00:00.000Z');
export async function freshCandidate(now = reviewNow) {
  const evidence = await evidenceSource({ '/v1/token/security': { renounced_mint: true, renounced_freeze_account: true,
    top_10_holder_rate: 0.2, dev_team_hold_rate: 0.02, is_wash_trading: false, rug_ratio: 0.1 } }).collect(gmgnToken, new AbortController().signal);
  for (const part of [evidence.info, evidence.security, evidence.pool]) part.fetchedAt = new Date(now).toISOString();
  evidence.normalized.poolCreatedAt = new Date(now - 30 * 60000).toISOString();
  const token = applyEvidence({ ...gmgnToken, fetchedAt: new Date(now).toISOString() }, evidence);
  return { ...evaluateCandidate(token, now), evidence };
}
export function modelResponse(answers: Record<string, unknown>) {
  return Response.json({ model: 'jev-fixture-version', answers, usage: { input_tokens: 150, output_tokens: 15 } });
}
export const chainAnswers = { concentration_is_exit_risk: { type: 'noul', noul: 0.2 }, manipulated_activity_risk: { type: 'noul', noul: 0.1 } };

export async function proposedRun() {
  const { JevMarketJudge } = await import('../../src/server/judgments/jevMarketJudge.ts');
  const { JevChainJudge } = await import('../../src/server/judgments/jevChainJudge.ts');
  const { JevCandidatePicker } = await import('../../src/server/judgments/jevCandidatePicker.ts');
  const { observationRun } = await import('./observation.ts');
  const { proposalSizeFactor } = await import('../../src/server/judgments/candidateState.ts');
  const candidate = await freshCandidate();
  candidate.judgment = await new JevMarketJudge('fixture', { fetcher: async () => modelResponse({
    momentum_already_spent: { type: 'noul', noul: 0.2 }, liquidity_fits_ticket: { type: 'noul', noul: 0.9 } }) }).evaluate(candidate.token, new AbortController().signal);
  const chainJudgment = await new JevChainJudge('fixture', { now: () => reviewNow, fetcher: async () => modelResponse(chainAnswers) }).evaluate(candidate, new AbortController().signal);
  const reviewed = { ...candidate, status: 'review_passed' as const, chainJudgment };
  const judgment = await new JevCandidatePicker('fixture', { now: () => reviewNow, fetcher: async () => modelResponse({
    best_candidate: { type: 'choice', choice: 'c0', confidence: 1, probabilities: { c0: 1 } }, worth_trading_at_all: { type: 'noul', noul: 0.8 } }) }).pick([reviewed], new AbortController().signal);
  const { readyBatch } = await import('./observation.ts');
  return { ...observationRun(), sourceStatus: 'ready' as const, feed: 'trending-1h' as const, sources: readyBatch([reviewed.token]).reports.filter((report) => report.source === 'GMGN'), startedAt: new Date(reviewNow).toISOString(), finishedAt: new Date(reviewNow).toISOString(), status: 'completed' as const,
    candidates: [reviewed], decision: { status: 'proposed' as const, reason: '拟交易意向（未下单）', judgment,
      proposal: { id: 'fixture-proposal', tokenId: reviewed.token.id, createdAt: new Date(reviewNow).toISOString(), policyVersion: 'observation-ai-v1' as const,
        sizeFactor: proposalSizeFactor(reviewed), socialStatus: 'unverified' as const, execution: 'disabled' as const, limitations: ['社交未核验', '未下单'] } } };
}

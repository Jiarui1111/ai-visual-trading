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

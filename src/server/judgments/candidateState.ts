import type { CandidateObservation } from '../../shared/observation.ts';
import { number } from '../sources/http.ts';
import { evaluateCandidate } from '../observation/rules.ts';
import { AI_LIMITS } from './policy.ts';

function signals(candidate: CandidateObservation) {
  const raw = candidate.evidence?.security.raw ?? {};
  const ratio = (value: unknown) => { const n = number(value); return n !== null && n <= 1 ? n : null; };
  return { wash_trading: typeof raw.is_wash_trading === 'boolean' ? raw.is_wash_trading : null,
    rug_risk: ratio(raw.rug_ratio), insider_holder_rate: ratio(raw.suspected_insider_hold_rate) };
}
export function eligibleForAi(candidate: CandidateObservation, now: number): boolean {
  const e = candidate.evidence, t = candidate.token;
  if (!e || e.source !== 'GMGN' || t.source !== 'GMGN' || e.tokenId !== t.id || t.id !== `solana:${t.address}`
    || e.normalized.mintRenounced !== true || e.normalized.freezeRenounced !== true
    || e.normalized.top10HolderRate === null || !Number.isFinite(e.normalized.top10HolderRate)
    || e.normalized.top10HolderRate < 0 || e.normalized.top10HolderRate > 1
    || t.priceUsd === null || !Number.isFinite(t.priceUsd) || t.priceUsd <= 0
    || evaluateCandidate(t, now).status !== 'awaiting_review' || t.priceChange1hPercent == null || !Number.isFinite(t.priceChange1hPercent)) return false;
  if ([e.info, e.security, e.pool].some((p) => p.state !== 'ready')) return false;
  const times = [t.fetchedAt, e.info.fetchedAt, e.security.fetchedAt, e.pool.fetchedAt];
  if (!times.every((time) => time !== null && Number.isFinite(Date.parse(time)) && Date.parse(time) <= now && now - Date.parse(time) <= AI_LIMITS.evidenceAgeMs)) return false;
  return Object.values(signals(candidate)).some((value) => value !== null);
}
export function chainInput(candidate: CandidateObservation): Record<string, unknown> {
  const n = candidate.evidence!.normalized;
  return { token_id: candidate.token.id, source: 'GMGN',
    holder_metrics_scope: 'GMGN platform supply metrics; pool exclusions unverified',
    security_fetched_at: candidate.evidence!.security.fetchedAt,
    mint_renounced: n.mintRenounced, freeze_renounced: n.freezeRenounced,
    top10_holder_rate: n.top10HolderRate, dev_holder_rate: n.devHolderRate,
    liquidity_usd: candidate.token.liquidityUsd, ...signals(candidate), social_status: 'unverified' };
}
export function proposalSizeFactor(candidate: CandidateObservation): number {
  return AI_LIMITS.socialFactor * (candidate.evidence?.normalized.devHolderRate == null ? AI_LIMITS.partialDataFactor : 1);
}

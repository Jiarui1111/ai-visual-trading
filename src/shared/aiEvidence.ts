import { readActivitySignals } from './gmgnSignals.ts';
import type { CandidateObservation } from './observation.ts';
import { AI_LIMITS } from './aiPolicy.ts';
import { thresholds } from './observationPolicy.ts';
import { isGmgnEvidence } from './gmgnEvidenceValidation.ts';

function passesMarketFacts(candidate: CandidateObservation, now: number): boolean {
  const t = candidate.token;
  const created = t.poolCreatedAt ? Date.parse(t.poolCreatedAt) : NaN;
  const values = { poolAgeMinutes: (now - created) / 60000, liquidityUsd: t.liquidityUsd,
    volume24hUsd: t.volume24hUsd, marketCapUsd: t.marketCapUsd, trades24h: t.trades24h };
  return (Object.keys(values) as (keyof typeof values)[]).every((key) => {
    const value = values[key], limit = thresholds[key];
    return value !== null && Number.isFinite(value) && value >= limit.minimum && (limit.maximum === null || value <= limit.maximum);
  });
}

export function activitySignals(candidate: CandidateObservation) {
  return readActivitySignals(candidate.evidence).values;
}
export function aiEvidenceIssues(candidate: CandidateObservation, now: number): string[] {
  const e = candidate.evidence, t = candidate.token;
  if (!e || !isGmgnEvidence(e, t.id) || e.source !== 'GMGN' || t.source !== 'GMGN'
    || e.tokenId !== t.id || t.id !== `solana:${t.address}`) return ['evidence_identity_or_schema'];
  if (!Number.isFinite(now)) return ['invalid_review_time'];
  const issues: string[] = [];
  if (e.normalized.mintRenounced !== true || e.normalized.freezeRenounced !== true) issues.push('authorities_not_renounced');
  if (e.normalized.top10HolderRate === null || !Number.isFinite(e.normalized.top10HolderRate)
    || e.normalized.top10HolderRate < 0 || e.normalized.top10HolderRate > 1) issues.push('holder_concentration_missing');
  if (t.priceUsd === null || !Number.isFinite(t.priceUsd) || t.priceUsd <= 0) issues.push('price_missing');
  if (!passesMarketFacts(candidate, now)) issues.push('market_thresholds_not_met');
  if (t.priceChange1hPercent == null || !Number.isFinite(t.priceChange1hPercent)) issues.push('price_change_1h_missing');
  if ([e.info, e.security, e.pool].some((p) => p.state !== 'ready')) issues.push('evidence_not_ready');
  const times = [t.fetchedAt, e.info.fetchedAt, e.security.fetchedAt, e.pool.fetchedAt];
  if (!times.every((time) => time !== null && Number.isFinite(Date.parse(time)) && Date.parse(time) <= now && now - Date.parse(time) <= AI_LIMITS.evidenceAgeMs)) issues.push('evidence_stale_or_future');
  if (!Object.values(activitySignals(candidate)).some((value) => value !== null)) issues.push('activity_signals_missing');
  return issues;
}
export function mandatoryEvidence(candidate: CandidateObservation, now: number): boolean {
  return aiEvidenceIssues(candidate, now).length === 0;
}

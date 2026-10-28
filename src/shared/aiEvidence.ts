import type { CandidateObservation } from './observation.ts';
import { AI_LIMITS } from './aiPolicy.ts';
import { thresholds } from './observationPolicy.ts';
import { isGmgnEvidence } from './gmgnEvidenceValidation.ts';

function number(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string' || typeof value === 'string' && !value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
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
  const raw = candidate.evidence?.security.raw ?? {};
  const ratio = (value: unknown) => { const n = number(value); return n !== null && n <= 1 ? n : null; };
  return { wash_trading: typeof raw.is_wash_trading === 'boolean' ? raw.is_wash_trading : null,
    rug_risk: ratio(raw.rug_ratio), insider_holder_rate: ratio(raw.suspected_insider_hold_rate) };
}
export function mandatoryEvidence(candidate: CandidateObservation, now: number): boolean {
  const e = candidate.evidence, t = candidate.token;
  if (!e || !isGmgnEvidence(e, t.id) || !Number.isFinite(now) || e.source !== 'GMGN' || t.source !== 'GMGN' || e.tokenId !== t.id || t.id !== `solana:${t.address}`
    || e.normalized.mintRenounced !== true || e.normalized.freezeRenounced !== true
    || e.normalized.top10HolderRate === null || !Number.isFinite(e.normalized.top10HolderRate)
    || e.normalized.top10HolderRate < 0 || e.normalized.top10HolderRate > 1
    || t.priceUsd === null || !Number.isFinite(t.priceUsd) || t.priceUsd <= 0
    || !passesMarketFacts(candidate, now) || t.priceChange1hPercent == null || !Number.isFinite(t.priceChange1hPercent)) return false;
  if ([e.info, e.security, e.pool].some((p) => p.state !== 'ready')) return false;
  const times = [t.fetchedAt, e.info.fetchedAt, e.security.fetchedAt, e.pool.fetchedAt];
  if (!times.every((time) => time !== null && Number.isFinite(Date.parse(time)) && Date.parse(time) <= now && now - Date.parse(time) <= AI_LIMITS.evidenceAgeMs)) return false;
  return Object.values(activitySignals(candidate)).some((value) => value !== null);
}

import type { CandidateObservation } from '../../shared/observation.ts';
import { AI_LIMITS } from './policy.ts';
import { readActivitySignals } from '../../shared/gmgnSignals.ts';
export { mandatoryEvidence as eligibleForAi } from '../../shared/aiEvidence.ts';

export function chainInput(candidate: CandidateObservation): Record<string, unknown> {
  const n = candidate.evidence!.normalized;
  const signals = readActivitySignals(candidate.evidence);
  return { token_id: candidate.token.id, source: 'GMGN',
    holder_metrics_scope: 'GMGN platform supply metrics; pool exclusions unverified',
    security_fetched_at: candidate.evidence!.security.fetchedAt,
    mint_renounced: n.mintRenounced, freeze_renounced: n.freezeRenounced,
    top10_holder_rate: n.top10HolderRate, dev_holder_rate: n.devHolderRate,
    liquidity_usd: candidate.token.liquidityUsd, ...signals.values, activity_signal_sources: signals.sources,
    info_fetched_at: candidate.evidence!.info.fetchedAt,
    activity_metrics_scope: 'rat/bundler are platform volume ratios; bot is wallet ratio; none proves wash trading or insider holdings', social_status: 'unverified' };
}
export function proposalSizeFactor(candidate: CandidateObservation): number {
  return AI_LIMITS.socialFactor * (candidate.evidence?.normalized.devHolderRate == null ? AI_LIMITS.partialDataFactor : 1);
}

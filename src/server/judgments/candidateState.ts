import type { CandidateObservation } from '../../shared/observation.ts';
import { AI_LIMITS } from './policy.ts';
import { activitySignals as signals } from '../../shared/aiEvidence.ts';
export { mandatoryEvidence as eligibleForAi } from '../../shared/aiEvidence.ts';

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

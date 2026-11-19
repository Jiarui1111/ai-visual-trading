import type { GmgnEvidence } from '../../shared/gmgnEvidence.ts';
import type { CandidateObservation, ObservedToken } from '../../shared/observation.ts';

/** New evidence fills only its own documented fields; the ranking snapshot stays unchanged. */
export function applyEvidence(token: ObservedToken, evidence: GmgnEvidence): ObservedToken {
  if (token.id !== evidence.tokenId) throw new Error('evidence_identity_mismatch');
  return { ...token, volume24hUsd: evidence.normalized.volume24hUsd, trades24h: evidence.normalized.trades24h,
    poolAddress: evidence.normalized.poolAddress, poolCreatedAt: evidence.normalized.poolCreatedAt };
}

export function reviewEvidence(evidence: GmgnEvidence): CandidateObservation['status'] {
  const { mintRenounced, freezeRenounced } = evidence.normalized;
  if (mintRenounced === false || freezeRenounced === false) return 'rejected';
  if (evidence.normalized.poolAddress === null || [evidence.info, evidence.security, evidence.pool].some((part) => part.state !== 'ready')
    || mintRenounced === null || freezeRenounced === null) return 'incomplete';
  return 'awaiting_review';
}

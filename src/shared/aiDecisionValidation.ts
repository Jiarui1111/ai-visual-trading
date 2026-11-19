import { policyForAssessment, validAssessmentFor } from './modelAssessment.ts';
import { mandatoryEvidence } from './aiEvidence.ts';
import type { CandidateObservation } from './observation.ts';
import type { ChainJudgment, PickJudgment } from './aiDecision.ts';
import { AI_LIMITS, SELECTION_POLICY, passesWorth } from './aiPolicy.ts';
import { isRecord, modelId, probability, validChoice } from './judgmentValidation.ts';
const date = (v: unknown): v is string => typeof v === 'string' && Number.isFinite(Date.parse(v));
const usage = (v: unknown) => v === null || typeof v === 'number' && Number.isFinite(v) && v >= 0;

export function validChainJudgment(v: unknown, candidate: CandidateObservation): v is ChainJudgment {
  if (!isRecord(v) || !modelId(v.model) || v.questionVersion !== 'solana-risk-v1' || !validAssessmentFor(v.model, v.assessment, v.inputTokens) || v.policyVersion !== policyForAssessment(v.assessment as import('./modelAssessment.ts').ModelAssessment | undefined)
    || !usage(v.inputTokens) || !isRecord(v.input) || v.input.token_id !== candidate.token.id
    || v.input.source !== 'GMGN' || !isRecord(v.answers)) return false;
  const a = v.answers;
  return probability(a.concentration_is_exit_risk) && probability(a.manipulated_activity_risk)
    && v.passed === (a.concentration_is_exit_risk <= AI_LIMITS.concentrationMax && a.manipulated_activity_risk <= AI_LIMITS.manipulationMax);
}
export function hasValidReview(candidate: CandidateObservation): boolean {
  const m = candidate.judgment, e = candidate.evidence;
  // Historical records are checked at their recorded evidence time, never against the current wall clock.
  const recordedAt = Math.max(...[candidate.token.fetchedAt, e?.info.fetchedAt, e?.security.fetchedAt, e?.pool.fetchedAt].map((time) => time ? Date.parse(time) : NaN));
  return mandatoryEvidence(candidate, recordedAt) && candidate.status === 'review_passed' && !!m && modelId(m.model) && m.questionVersion === 'market-observation-v1'
    && validAssessmentFor(m.model, m.assessment, m.inputTokens) && policyForAssessment(m.assessment) === candidate.chainJudgment?.policyVersion
    && isRecord(m.answers) && isRecord(m.input) && m.passed === true && probability(m.answers.momentum_already_spent) && m.answers.momentum_already_spent <= 0.6
    && probability(m.answers.liquidity_fits_ticket) && m.answers.liquidity_fits_ticket >= 0.6 && m.input.token_id === candidate.token.id
    && candidate.token.priceUsd !== null && Number.isFinite(candidate.token.priceUsd) && candidate.token.priceUsd > 0
    && !!e && e.tokenId === candidate.token.id && candidate.token.source === 'GMGN'
    && [e.info, e.security, e.pool].every((part) => part.state === 'ready')
    && e.normalized.mintRenounced === true && e.normalized.freezeRenounced === true && probability(e.normalized.top10HolderRate)
    && candidate.checks.length >= 4 && candidate.checks.every((check) => check.status === 'passed')
    && validChainJudgment(candidate.chainJudgment, candidate) && candidate.chainJudgment.passed;
}
export function validPickJudgment(v: unknown, candidates: CandidateObservation[]): v is PickJudgment {
  if (!isRecord(v) || !modelId(v.model) || v.questionVersion !== 'pick-v1' || !validAssessmentFor(v.model, v.assessment, v.inputTokens) || v.policyVersion !== policyForAssessment(v.assessment as import('./modelAssessment.ts').ModelAssessment | undefined) || !usage(v.inputTokens)
    || !Array.isArray(v.candidateIds) || !v.candidateIds.length || v.candidateIds.length > AI_LIMITS.candidateLimit || new Set(v.candidateIds).size !== v.candidateIds.length
    || !v.candidateIds.every((id) => typeof id === 'string' && candidates.some((c) => c.token.id === id && hasValidReview(c) && c.chainJudgment?.policyVersion === v.policyVersion))
    || !isRecord(v.input) || !Array.isArray(v.input.candidates) || v.input.candidates.length !== v.candidateIds.length || !isRecord(v.answers)) return false;
  if (v.input.selection_policy !== undefined && v.input.selection_policy !== SELECTION_POLICY) return false;
  const options = v.candidateIds.map((_id, i) => `c${i}`);
  if (!v.input.candidates.every((entry, i) => isRecord(entry) && entry.option_id === options[i] && entry.token_id === (v.candidateIds as string[])[i])) return false;
  const a = v.answers;
  if (!validChoice(a.best_candidate, options) || !probability(a.worth_trading_at_all)) return false;
  return v.selectedTokenId === v.candidateIds[options.indexOf(a.best_candidate.choice)]
    && v.passed === ((v.input.selection_policy === SELECTION_POLICY ? passesWorth(a.worth_trading_at_all) : a.worth_trading_at_all >= 0.65) && (options.length === 1 || a.best_candidate.confidence >= AI_LIMITS.confidenceMin));
}
export function validDecision(v: unknown, candidates: CandidateObservation[]): boolean {
  if (!isRecord(v) || typeof v.reason !== 'string') return false;
  if (v.status === 'blocked' || v.status === 'no_trade') return v.judgment === undefined || validPickJudgment(v.judgment, candidates) && (v.status === 'blocked' || !v.judgment.passed);
  if (v.status !== 'proposed' || !validPickJudgment(v.judgment, candidates) || !v.judgment.passed || !isRecord(v.proposal)) return false;
  const p = v.proposal, selected = candidates.find((c) => c.token.id === p.tokenId);
  if (!selected || !hasValidReview(selected) || p.tokenId !== v.judgment.selectedTokenId || !date(p.createdAt)) return false;
  const created = Date.parse(p.createdAt);
  return mandatoryEvidence(selected, created)
    && typeof p.id === 'string' && p.id.length > 0 && p.id.length <= 100 && p.policyVersion === v.judgment.policyVersion
    && p.socialStatus === 'unverified' && p.execution === 'disabled'
    && p.sizeFactor === AI_LIMITS.socialFactor * (selected.evidence!.normalized.devHolderRate === null ? AI_LIMITS.partialDataFactor : 1)
    && Array.isArray(p.limitations) && p.limitations.length > 0 && p.limitations.length <= 20 && p.limitations.every((item) => typeof item === 'string' && item.length <= 2000);
}

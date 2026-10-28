import type { PickJudgment } from '../../shared/aiDecision.ts';
import type { CandidateObservation } from '../../shared/observation.ts';
import { validChoice } from '../../shared/judgmentValidation.ts';
import { UpstreamError } from '../sources/http.ts';
import { eligibleForAi } from './candidateState.ts';
import { JevClient, noul, type JevOptions } from './jevClient.ts';
import { AI_LIMITS, AI_POLICY_VERSION, pickQuestions } from './policy.ts';
export interface CandidatePicker {
  readonly configured: boolean;
  pick(candidates: CandidateObservation[], signal: AbortSignal): Promise<PickJudgment>;
}
export class JevCandidatePicker implements CandidatePicker {
  readonly configured: boolean;
  private client: JevClient;
  private now: () => number;
  constructor(key: string, options: JevOptions = {}) { this.client = new JevClient(key, options); this.configured = this.client.configured; this.now = options.now ?? Date.now; }
  async pick(candidates: CandidateObservation[], signal: AbortSignal): Promise<PickJudgment> {
    if (!this.configured) throw new UpstreamError('judge_not_configured');
    if (!candidates.length || candidates.length > 3 || new Set(candidates.map((c) => c.token.id)).size !== candidates.length
      || candidates.some((c) => c.status !== 'review_passed' || !eligibleForAi(c, this.now()) || !c.judgment?.passed || !c.chainJudgment?.passed)) throw new UpstreamError('evidence_incomplete');
    const options = candidates.map((_c, i) => `c${i}`);
    const input = { candidates: candidates.map((candidate, i) => ({ option_id: options[i], token_id: candidate.token.id,
      liquidity_usd: candidate.token.liquidityUsd, volume_24h_usd: candidate.token.volume24hUsd,
      market_cap_usd: candidate.token.marketCapUsd, change_1h_percent: candidate.token.priceChange1hPercent,
      market_answers: candidate.judgment!.answers, platform_risk_answers: candidate.chainJudgment!.answers,
      social_status: 'unverified', developer_holdings_known: candidate.evidence!.normalized.devHolderRate !== null })),
      purpose: 'Observation-only proposal, no order amount or execution authorization' };
    const result = await this.client.ask(input, pickQuestions(options), 'pick-v1', signal);
    const choice = result.answers.best_candidate;
    if (!validChoice(choice, options)) throw new UpstreamError('invalid_judgment');
    const worth = noul(result.answers, 'worth_trading_at_all');
    return { model: result.model, inputTokens: result.inputTokens, questionVersion: 'pick-v1', policyVersion: AI_POLICY_VERSION,
      candidateIds: candidates.map((c) => c.token.id), selectedTokenId: candidates[options.indexOf(choice.choice)].token.id,
      input, answers: { best_candidate: choice, worth_trading_at_all: worth },
      passed: worth >= AI_LIMITS.worthMin && (candidates.length === 1 || choice.confidence >= AI_LIMITS.confidenceMin) };
  }
}

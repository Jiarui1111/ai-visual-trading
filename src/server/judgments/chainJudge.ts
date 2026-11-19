import { REVIEW_POLICY, passesPlatformReview } from '../../shared/aiPolicy.ts';
import type { ChainJudgment } from '../../shared/aiDecision.ts';
import type { CandidateObservation } from '../../shared/observation.ts';
import { UpstreamError } from '../sources/http.ts';
import { chainInput, eligibleForAi } from './candidateState.ts';
import { JevClient } from './jevClient.ts';
import { noul, type JudgmentClient, type JudgeOptions } from './client.ts';
import { policyForAssessment } from '../../shared/modelAssessment.ts';
import { solanaQuestions } from './policy.ts';
export interface ChainJudge {
  readonly configured: boolean;
  evaluate(candidate: CandidateObservation, signal: AbortSignal): Promise<ChainJudgment>;
}
export class PlatformRiskJudge implements ChainJudge {
  readonly configured: boolean;
  private client: JudgmentClient;
  private now: () => number;
  constructor(key: string, options: JudgeOptions = {}) { this.client = options.client ?? new JevClient(key, options); this.configured = this.client.configured; this.now = options.now ?? Date.now; }
  async evaluate(candidate: CandidateObservation, signal: AbortSignal): Promise<ChainJudgment> {
    if (!this.configured) throw new UpstreamError('judge_not_configured');
    if (!eligibleForAi(candidate, this.now())) throw new UpstreamError('evidence_incomplete');
    const input = { ...chainInput(candidate), review_policy: REVIEW_POLICY };
    const result = await this.client.ask(input, solanaQuestions, 'solana-risk-v1', signal);
    const answers = { concentration_is_exit_risk: noul(result.answers, 'concentration_is_exit_risk'), manipulated_activity_risk: noul(result.answers, 'manipulated_activity_risk') };
    return { ...(result.assessment ? { assessment: result.assessment } : {}), model: result.model, inputTokens: result.inputTokens, questionVersion: 'solana-risk-v1', policyVersion: policyForAssessment(result.assessment), input, answers,
      passed: passesPlatformReview(answers, input) };
  }
}

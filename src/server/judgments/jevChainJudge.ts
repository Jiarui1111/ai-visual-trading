import type { ChainJudgment } from '../../shared/aiDecision.ts';
import type { CandidateObservation } from '../../shared/observation.ts';
import { UpstreamError } from '../sources/http.ts';
import { chainInput, eligibleForAi } from './candidateState.ts';
import { JevClient, noul, type JevOptions } from './jevClient.ts';
import { AI_LIMITS, AI_POLICY_VERSION, solanaQuestions } from './policy.ts';
export interface ChainJudge {
  readonly configured: boolean;
  evaluate(candidate: CandidateObservation, signal: AbortSignal): Promise<ChainJudgment>;
}
export class JevChainJudge implements ChainJudge {
  readonly configured: boolean;
  private client: JevClient;
  private now: () => number;
  constructor(key: string, options: JevOptions = {}) { this.client = new JevClient(key, options); this.configured = this.client.configured; this.now = options.now ?? Date.now; }
  async evaluate(candidate: CandidateObservation, signal: AbortSignal): Promise<ChainJudgment> {
    if (!this.configured) throw new UpstreamError('judge_not_configured');
    if (!eligibleForAi(candidate, this.now())) throw new UpstreamError('evidence_incomplete');
    const input = chainInput(candidate);
    const result = await this.client.ask(input, solanaQuestions, 'solana-risk-v1', signal);
    const answers = { concentration_is_exit_risk: noul(result.answers, 'concentration_is_exit_risk'), manipulated_activity_risk: noul(result.answers, 'manipulated_activity_risk') };
    return { model: result.model, inputTokens: result.inputTokens, questionVersion: 'solana-risk-v1', policyVersion: AI_POLICY_VERSION, input, answers,
      passed: answers.concentration_is_exit_risk <= AI_LIMITS.concentrationMax && answers.manipulated_activity_risk <= AI_LIMITS.manipulationMax };
  }
}

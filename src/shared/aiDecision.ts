import type { ModelAssessment, ObservationPolicyVersion } from './modelAssessment.ts';
export interface ChainJudgment {
  model: string;
  assessment?: ModelAssessment;
  questionVersion: 'solana-risk-v1';
  policyVersion: ObservationPolicyVersion;
  answers: { concentration_is_exit_risk: number; manipulated_activity_risk: number };
  passed: boolean;
  input: Record<string, unknown>;
  inputTokens: number | null;
}
export interface ChoiceAnswer {
  type: 'choice'; choice: string; confidence: number; probabilities: Record<string, number>;
  normalization?: {method: 'sum'; rawProbabilities: Record<string, number>};
}
export interface PickJudgment {
  model: string;
  assessment?: ModelAssessment;
  questionVersion: 'pick-v1';
  policyVersion: ObservationPolicyVersion;
  candidateIds: string[];
  selectedTokenId: string;
  answers: { best_candidate: ChoiceAnswer; worth_trading_at_all: number };
  passed: boolean;
  input: Record<string, unknown>;
  inputTokens: number | null;
}
export interface SelectionProposal {
  id: string; tokenId: string; createdAt: string;
  policyVersion: ObservationPolicyVersion; sizeFactor: number;
  socialStatus: 'unverified'; execution: 'disabled'; limitations: string[];
}
export type ObservationDecision =
  | { status: 'blocked' | 'no_trade'; reason: string; judgment?: PickJudgment }
  | { status: 'proposed'; reason: string; judgment: PickJudgment; proposal: SelectionProposal };

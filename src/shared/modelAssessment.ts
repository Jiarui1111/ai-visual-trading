import { isRecord } from './judgmentValidation.ts';
import { isSupportedBailianModel } from './aiModels.ts';

/** General LLM scores are self-reported estimates, not calibrated probabilities. */
export interface ModelAssessment {
  provider: 'bailian';
  scoreKind: 'model_estimate';
  promptVersion: 'qwen-observation-v1';
  usage: { inputTokens: number; outputTokens: number; totalTokens: number };
}
export type ObservationPolicyVersion = 'observation-ai-v1' | 'observation-qwen-v1';
export const policyForAssessment = (assessment?: ModelAssessment): ObservationPolicyVersion => assessment ? 'observation-qwen-v1' : 'observation-ai-v1';
export function validAssessment(value: unknown): value is ModelAssessment | undefined {
  if (value === undefined) return true; // Existing Jev history predates provider metadata.
  if (!isRecord(value) || value.provider !== 'bailian' || value.scoreKind !== 'model_estimate'
    || value.promptVersion !== 'qwen-observation-v1' || !isRecord(value.usage)) return false;
  const u = value.usage;
  return [u.inputTokens, u.outputTokens, u.totalTokens].every((n) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0)
    && u.totalTokens === (u.inputTokens as number) + (u.outputTokens as number);
}
export function validAssessmentFor(model: string, assessment: unknown, inputTokens: unknown): boolean {
  return validAssessment(assessment) && (assessment === undefined ? !model.startsWith('qwen')
    : isSupportedBailianModel(model) && assessment.usage.inputTokens === inputTokens);
}

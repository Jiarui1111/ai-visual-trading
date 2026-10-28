import type { ModelAssessment } from '../../shared/modelAssessment.ts';
import { object, UpstreamError } from '../sources/http.ts';
import { probability } from '../../shared/judgmentValidation.ts';
import type { Logger } from '../logging/logger.ts';
export interface JudgmentResult { model: string; answers: Record<string, unknown>; inputTokens: number | null; assessment?: ModelAssessment; }
export interface JudgmentClient {
  readonly configured: boolean;
  ask(input: Record<string, unknown>, questions: Record<string, unknown>, questionVersion: string, signal: AbortSignal): Promise<JudgmentResult>;
}
export interface JudgeOptions { fetcher?: typeof fetch; logger?: Logger; now?: () => number; client?: JudgmentClient; }
export function noul(answers: Record<string, unknown>, name: string): number {
  const answer = object(answers[name]);
  if (answer.type !== 'noul' || !probability(answer.noul)) throw new UpstreamError('invalid_judgment');
  return answer.noul;
}

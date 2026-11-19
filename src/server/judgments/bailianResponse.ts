import type { ChoiceAnswer } from '../../shared/aiDecision.ts';
import { isRecord, probability, validChoice } from '../../shared/judgmentValidation.ts';
import { UpstreamError } from '../sources/http.ts';

export class JudgmentResponseError extends UpstreamError {
  readonly validationReason: string;
  constructor(reason: string) { super('invalid_judgment'); this.validationReason = reason; }
}

/** Convert complete relative scores to a distribution; never invent missing scores or a choice. */
export function normalizeChoice(answer: unknown, options: string[]): {answer: ChoiceAnswer; originalSum?: number} {
  if (!isRecord(answer) || answer.type !== 'choice' || typeof answer.choice !== 'string'
    || !options.includes(answer.choice) || !probability(answer.confidence) || !isRecord(answer.probabilities)
    || answer.normalization !== undefined) throw new JudgmentResponseError('choice_shape');
  const scores = answer.probabilities;
  if (!options.length || Object.keys(scores).length !== options.length || !options.every(k => Object.hasOwn(scores,k)))
    throw new JudgmentResponseError('choice_options');
  if (!options.every(k => probability(scores[k]))) throw new JudgmentResponseError('choice_score_range');
  const raw = Object.fromEntries(options.map(k => [k,scores[k] as number]));
  const total = options.reduce((sum,k) => sum+raw[k],0);
  if (!Number.isFinite(total) || total<=0) throw new JudgmentResponseError('choice_zero_sum');
  if (raw[answer.choice] < Math.max(...Object.values(raw))) throw new JudgmentResponseError('choice_not_highest');
  if (validChoice(answer,options)) return {answer};
  const normalized: ChoiceAnswer = {type:'choice',choice:answer.choice,confidence:answer.confidence,
    probabilities:Object.fromEntries(options.map(k=>[k,raw[k]/total])),
    normalization:{method:'sum',rawProbabilities:raw}};
  if (!validChoice(normalized,options)) throw new JudgmentResponseError('choice_normalization');
  return {answer:normalized,originalSum:total};
}

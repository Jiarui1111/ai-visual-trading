import type { ChoiceAnswer } from './aiDecision.ts';
export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const probability = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
export const modelId = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= 100;
export function validChoice(v: unknown, options: string[]): v is ChoiceAnswer {
  if (!isRecord(v) || v.type !== 'choice' || typeof v.choice !== 'string' || !options.includes(v.choice)
    || !probability(v.confidence) || !isRecord(v.probabilities)) return false;
  const p = v.probabilities;
  if (Object.keys(p).length !== options.length || !options.every((k) => Object.hasOwn(p, k) && probability(p[k]))) return false;
  if (v.normalization !== undefined) {
    const n=v.normalization;
    if (!isRecord(n) || n.method!=='sum' || !isRecord(n.rawProbabilities) || Object.keys(n).length!==2) return false;
    const raw=n.rawProbabilities;
    if (Object.keys(raw).length!==options.length || !options.every(k=>Object.hasOwn(raw,k) && probability(raw[k]))) return false;
    const total=options.reduce((sum,k)=>sum+(raw[k] as number),0);
    if (!Number.isFinite(total) || total<=0 || !options.every(k=>Math.abs((p[k] as number)-(raw[k] as number)/total)<=1e-12)) return false;
  }
  const numbers = options.map((k) => p[k] as number);
  return Math.abs(numbers.reduce((sum, value) => sum + value, 0) - 1) <= 0.001
    && (p[v.choice] as number) >= Math.max(...numbers);
}

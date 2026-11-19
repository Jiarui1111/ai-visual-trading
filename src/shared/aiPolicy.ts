export const AI_POLICY_VERSION = 'observation-ai-v1' as const;
export const AI_LIMITS = {
  candidateLimit: 20,
  evidenceAgeMs: 20 * 60000,
  momentumMax: 0.90,
  liquidityFitMin: 0.30,
  concentrationMax: 0.80,
  manipulationMax: 0.75,
  worthMin: 0.20,
  confidenceMin: 0.30,
  socialFactor: 0.6,
  partialDataFactor: 0.4,
} as const;

export const REVIEW_POLICY = 'market-review-v2' as const;
export const SELECTION_POLICY = 'market-selection-v3' as const;
const legacyReviewLimits = {momentumMax:0.6,liquidityFitMin:0.6,concentrationMax:0.55,manipulationMax:0.4};

/** Historical judgments use their recorded policy, never today's relaxed limits. */
export function reviewLimitsFor(input: Record<string, unknown>) {
  return input.review_policy === undefined ? legacyReviewLimits
    : input.review_policy === REVIEW_POLICY ? AI_LIMITS : null;
}
export function selectionLimitsFor(input: Record<string, unknown>) {
  if (input.selection_policy === undefined) return {worthMin:0.65,exclusive:false,confidenceMin:0.6};
  if (input.selection_policy === 'market-selection-v2') return {worthMin:0.3,exclusive:true,confidenceMin:0.6};
  return input.selection_policy === SELECTION_POLICY
    ? {worthMin:AI_LIMITS.worthMin,exclusive:false,confidenceMin:AI_LIMITS.confidenceMin} : null;
}
export function passesSelection(worth: number, confidence: number, count: number, input: Record<string, unknown>): boolean {
  const limits = selectionLimitsFor(input);
  return limits !== null && Number.isFinite(worth)
    && (limits.exclusive ? worth > limits.worthMin : worth >= limits.worthMin)
    && (count === 1 || confidence >= limits.confidenceMin);
}
export function passesMarketReview(answers: {momentum_already_spent:number;liquidity_fits_ticket:number}, input: Record<string, unknown>): boolean {
  const limits=reviewLimitsFor(input);
  return limits!==null && answers.momentum_already_spent<=limits.momentumMax && answers.liquidity_fits_ticket>=limits.liquidityFitMin;
}
export function passesPlatformReview(answers: {concentration_is_exit_risk:number;manipulated_activity_risk:number}, input: Record<string, unknown>): boolean {
  const limits=reviewLimitsFor(input);
  return limits!==null && answers.concentration_is_exit_risk<=limits.concentrationMax && answers.manipulated_activity_risk<=limits.manipulationMax;
}

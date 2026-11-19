export const AI_POLICY_VERSION = 'observation-ai-v1' as const;
export const AI_LIMITS = {
  candidateLimit: 20,
  evidenceAgeMs: 20 * 60000,
  concentrationMax: 0.55,
  manipulationMax: 0.4,
  worthMin: 0.65,
  confidenceMin: 0.6,
  socialFactor: 0.6,
  partialDataFactor: 0.4,
} as const;

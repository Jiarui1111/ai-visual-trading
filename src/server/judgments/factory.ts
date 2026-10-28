import type { readRuntimeConfig } from '../config.ts';
import { BailianClient } from './bailianClient.ts';
import { MarketReviewJudge } from './marketJudge.ts';
import { PlatformRiskJudge } from './chainJudge.ts';
import { ReviewedCandidatePicker } from './candidatePicker.ts';
import type { JudgeOptions } from './client.ts';

export function createJudges(config: ReturnType<typeof readRuntimeConfig>, options: Omit<JudgeOptions, 'client'> = {}) {
  const key = config.aiProvider === 'bailian' ? config.bailianKey : config.typesafeKey;
  const client = config.aiProvider === 'bailian' ? new BailianClient(key, config.bailianModel, options) : undefined;
  const settings = { ...options, client };
  return { judge: new MarketReviewJudge(key, settings), chainJudge: new PlatformRiskJudge(key, settings), picker: new ReviewedCandidatePicker(key, settings) };
}

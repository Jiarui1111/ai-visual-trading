import type { CandidateObservation, ObservedToken, RuleCheck } from '../../shared/observation.ts';

// Pool age is observable here. Token launch age is not provided by the pool feed.
export const RULE_VERSION = 'solana-gmgn-evidence-v3';
export const thresholds = {
  poolAgeMinutes: { minimum: 15, maximum: 72 * 60 },
  liquidityUsd: { minimum: 12000, maximum: null },
  volume24hUsd: { minimum: 40000, maximum: null },
  marketCapUsd: { minimum: 60000, maximum: 8000000 },
  trades24h: { minimum: 150, maximum: null },
} as const;

function check(code: string, label: string, raw: number | null, minimum: number, maximum: number | null, unit: string): RuleCheck {
  const value = raw !== null && Number.isFinite(raw) && raw >= 0 ? raw : null;
  return { code, label, value, minimum, maximum, unit,
    status: value === null ? 'unknown' : value < minimum || (maximum !== null && value > maximum) ? 'rejected' : 'passed' };
}

export function evaluateCandidate(token: ObservedToken, now: number): CandidateObservation {
  const created = token.poolCreatedAt ? Date.parse(token.poolCreatedAt) : Number.NaN;
  const age = Number.isFinite(created) && created <= now ? (now - created) / 60000 : null;
  const scope = token.listings?.find((listing) => listing.source === token.source && listing.poolAddress === token.poolAddress)?.scope;
  const metricScope = scope === 'token' || token.source === 'GMGN' ? '代币汇总' : '池';
  const checks = [
    check('pool_age', '交易池年龄（非代币发行年龄）', age, thresholds.poolAgeMinutes.minimum, thresholds.poolAgeMinutes.maximum, '分钟'),
    check('liquidity', `${metricScope}流动性`, token.liquidityUsd, thresholds.liquidityUsd.minimum, null, 'USD'),
    check('volume', `${metricScope} 24h 成交量`, token.volume24hUsd, thresholds.volume24hUsd.minimum, null, 'USD'),
    check('market_cap', '代币市值（不使用 FDV 替代）', token.marketCapUsd, thresholds.marketCapUsd.minimum, thresholds.marketCapUsd.maximum, 'USD'),
    check('trades', `${metricScope} 24h 交易次数`, token.trades24h, thresholds.trades24h.minimum, null, '笔'),
  ];
  const young = age !== null && age < thresholds.poolAgeMinutes.minimum;
  const rejected = checks.find((item) => item.status === 'rejected' && !(young && item.code === 'pool_age'));
  const unknown = checks.find((item) => item.status === 'unknown');
  const status = rejected ? 'rejected' : young ? 'waiting' : unknown ? 'incomplete' : 'awaiting_review';
  const reason = rejected ? `${rejected.label}未达到观察阈值` : young ? '交易池过年轻，等待后续热门榜再次出现'
    : unknown ? `${unknown.label}数据缺失` : '初筛通过；等待链上安全与社交审查';
  return { token, checks, status, reason, judgment: null,
    nextReviewAt: null };
}

export function evaluateBasicCandidate(token: ObservedToken): RuleCheck[] {
  return [check('liquidity', '代币汇总流动性', token.liquidityUsd, thresholds.liquidityUsd.minimum, null, 'USD'),
    check('market_cap', '代币市值（不使用 FDV 替代）', token.marketCapUsd, thresholds.marketCapUsd.minimum, thresholds.marketCapUsd.maximum, 'USD')];
}

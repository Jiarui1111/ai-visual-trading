import type { CandidateObservation, ObservedToken, RuleCheck } from '../../shared/observation.ts';

// Pool age is informational and does not restrict admission.
export const RULE_VERSION = 'solana-gmgn-evidence-v4';
export { thresholds } from '../../shared/observationPolicy.ts';
import { thresholds, passesThreshold } from '../../shared/observationPolicy.ts';

function check(code: string, label: string, raw: number | null, minimum: number, maximum: number | null, unit: string): RuleCheck {
  const value = raw !== null && Number.isFinite(raw) && raw >= 0 ? raw : null;
  return { code, label, value, minimum, maximum, unit,
    status: value === null ? 'unknown' : !passesThreshold(value, { minimum, maximum, exclusiveMinimum: code === 'liquidity' || code === 'market_cap' }) ? 'rejected' : 'passed' };
}

export function evaluateCandidate(token: ObservedToken, _now: number): CandidateObservation {
  const scope = token.listings?.find((listing) => listing.source === token.source && listing.poolAddress === token.poolAddress)?.scope;
  const metricScope = scope === 'token' || token.source === 'GMGN' ? '代币汇总' : '池';
  const checks = [
    check('liquidity', `${metricScope}流动性`, token.liquidityUsd, thresholds.liquidityUsd.minimum, null, 'USD'),
    check('volume', `${metricScope} 24h 成交量`, token.volume24hUsd, thresholds.volume24hUsd.minimum, null, 'USD'),
    check('market_cap', '代币市值（不使用 FDV 替代）', token.marketCapUsd, thresholds.marketCapUsd.minimum, thresholds.marketCapUsd.maximum, 'USD'),
    check('trades', `${metricScope} 24h 交易次数`, token.trades24h, thresholds.trades24h.minimum, null, '笔'),
  ];
  const rejected = checks.find(item => item.status === 'rejected');
  const unknown = checks.find(item => item.status === 'unknown');
  const status = rejected ? 'rejected' : unknown ? 'incomplete' : 'awaiting_review';
  const reason = rejected ? `${rejected.label}未达到观察阈值`
    : unknown ? `${unknown.label}数据缺失` : '初筛通过；等待链上安全与社交审查';
  return { token, checks, status, reason, judgment: null,
    nextReviewAt: null };
}

export function evaluateBasicCandidate(token: ObservedToken): RuleCheck[] {
  return [check('liquidity', '代币汇总流动性', token.liquidityUsd, thresholds.liquidityUsd.minimum, null, 'USD'),
    check('market_cap', '代币市值（不使用 FDV 替代）', token.marketCapUsd, thresholds.marketCapUsd.minimum, thresholds.marketCapUsd.maximum, 'USD')];
}

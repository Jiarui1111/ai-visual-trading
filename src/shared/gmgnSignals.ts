import type { GmgnEvidence } from './gmgnEvidence.ts';
import { isRecord } from './judgmentValidation.ts';

export function platformRatio(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string' || typeof value === 'string' && !value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : null;
}
function infoStatistics(evidence?: GmgnEvidence): Record<string, unknown> {
  const raw = evidence?.info.raw;
  // The nested metrics must belong to the requested token, not another token's info response.
  return evidence?.info.state === 'ready' && raw?.address === evidence.tokenId.slice('solana:'.length) && isRecord(raw.stat) ? raw.stat : {};
}
export function developerHoldingRate(evidence: GmgnEvidence): number | null {
  const security = evidence.security.raw ?? {};
  return platformRatio(security.dev_team_hold_rate ?? infoStatistics(evidence).dev_team_hold_rate);
}

/** Rat/bundler metrics are volume ratios; bot_degen_rate is a wallet ratio, never an insider holding ratio. */
export function readActivitySignals(evidence?: GmgnEvidence) {
  const security = evidence?.security.raw ?? {}, stat = infoStatistics(evidence);
  function ratioMetric(primary: string, fallback?: string) {
    const useSecurity = security[primary] !== undefined && security[primary] !== null;
    const value = platformRatio(useSecurity ? security[primary] : fallback ? stat[fallback] : undefined);
    return { value, source: value === null ? null : useSecurity ? `security.${primary}` : `info.stat.${fallback}` };
  }
  const rug = ratioMetric('rug_ratio'), insider = ratioMetric('suspected_insider_hold_rate');
  const rat = ratioMetric('rat_trader_amount_rate', 'top_rat_trader_percentage');
  const bundler = ratioMetric('bundler_trader_amount_rate', 'top_bundler_trader_percentage');
  const bot = platformRatio(stat.bot_degen_rate);
  const wash = typeof security.is_wash_trading === 'boolean' ? security.is_wash_trading : null;
  return { values: { wash_trading: wash, rug_risk: rug.value, insider_holder_rate: insider.value,
    rat_trader_volume_rate: rat.value, bundler_trader_volume_rate: bundler.value, bot_wallet_rate: bot },
    sources: { wash_trading: wash === null ? null : 'security.is_wash_trading', rug_risk: rug.source, insider_holder_rate: insider.source,
      rat_trader_volume_rate: rat.source, bundler_trader_volume_rate: bundler.source, bot_wallet_rate: bot === null ? null : 'info.stat.bot_degen_rate' } };
}

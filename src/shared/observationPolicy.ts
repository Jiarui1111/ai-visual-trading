export const thresholds = {
  poolAgeMinutes: { minimum: 15, maximum: 72 * 60 },
  liquidityUsd: { minimum: 12000, maximum: null },
  volume24hUsd: { minimum: 40000, maximum: null },
  marketCapUsd: { minimum: 60000, maximum: 8000000 },
  trades24h: { minimum: 150, maximum: null },
} as const;

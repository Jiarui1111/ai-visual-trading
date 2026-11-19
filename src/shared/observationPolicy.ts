export const thresholds = {
  liquidityUsd: { minimum: 5000, maximum: null, exclusiveMinimum: true },
  volume24hUsd: { minimum: 40000, maximum: null },
  marketCapUsd: { minimum: 10000, maximum: null, exclusiveMinimum: true },
  trades24h: { minimum: 150, maximum: null },
} as const;

export function passesThreshold(value: number | null, limit: { minimum: number; maximum: number | null; exclusiveMinimum?: boolean }): boolean {
  return value !== null && Number.isFinite(value) && value >= 0
    && (limit.exclusiveMinimum ? value > limit.minimum : value >= limit.minimum)
    && (limit.maximum === null || value <= limit.maximum);
}

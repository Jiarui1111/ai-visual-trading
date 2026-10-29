import { PaperTradingError } from './policy.ts';

/** Parse decimal API strings without treating null/empty/boolean as zero. */
export function decimalUnits(value: unknown, decimals: number, roundUp = false): bigint {
  if (typeof value !== 'number' && typeof value !== 'string' || typeof value === 'number' && !Number.isFinite(value)) throw new PaperTradingError('paper_invalid_quote');
  const text = String(value).trim();
  if (text.length > 100) throw new PaperTradingError('paper_invalid_quote');
  const match = /^\+?(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text);
  if (!match) throw new PaperTradingError('paper_invalid_quote');
  const exponent = Number(match[3] ?? 0);
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 100) throw new PaperTradingError('paper_invalid_quote');
  const digits = BigInt(match[1] + (match[2] ?? ''));
  const shift = decimals + exponent - (match[2]?.length ?? 0);
  if (shift >= 0) return digits * 10n ** BigInt(shift);
  const divisor = 10n ** BigInt(-shift);
  return (digits + (roundUp && digits > 0n ? divisor - 1n : 0n)) / divisor;
}
export function safeInteger(value: bigint): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new PaperTradingError('paper_amount_out_of_range');
  return Number(value);
}
export const ceilDivide = (a: bigint, b: bigint) => (a + b - 1n) / b;

import {isRecord} from './judgmentValidation.ts';

export const PAPER_LEDGER_LIMIT = 50;
export interface PaperLedgerEntry {
  id: string;
  kind: 'deposit' | 'buy' | 'sell';
  deltaMicros: number;
  feeMicros: number;
  balanceAfterMicros: number;
  orderId: string | null;
  createdAt: string | null;
}
const money = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 300;
/** Validate the newest-first, bounded window without treating it as the complete ledger. */
export function isPaperLedger(value: unknown, cash: number, initial: number): value is PaperLedgerEntry[] {
  if (!Array.isArray(value) || !value.length || value.length > PAPER_LEDGER_LIMIT) return false;
  const ids = new Set<string>();
  for (let i = 0; i < value.length; i++) {
    const row: unknown = value[i];
    if (!isRecord(row) || !text(row.id) || ids.has(row.id) || !money(row.feeMicros) || !money(row.balanceAfterMicros)
      || typeof row.deltaMicros !== 'number' || !Number.isSafeInteger(row.deltaMicros)) return false;
    ids.add(row.id);
    if (row.kind === 'deposit') {
      if (i !== value.length - 1 || row.id !== 'initial-deposit' || row.orderId !== null || row.createdAt !== null
        || row.deltaMicros !== initial || row.balanceAfterMicros !== initial || row.feeMicros !== 0) return false;
    } else {
      if (!['buy', 'sell'].includes(String(row.kind)) || row.orderId !== row.id || !text(row.createdAt)
        || !Number.isFinite(Date.parse(row.createdAt)) || row.feeMicros > Math.abs(row.deltaMicros)
        || (row.kind === 'buy' ? row.deltaMicros >= 0 : row.deltaMicros <= 0)) return false;
    }
    if (i === 0 && row.balanceAfterMicros !== cash) return false;
    if (i > 0) {
      const newer = value[i - 1] as PaperLedgerEntry;
      if (BigInt(newer.balanceAfterMicros) - BigInt(newer.deltaMicros) !== BigInt(row.balanceAfterMicros)) return false;
    }
  }
  return value.length === PAPER_LEDGER_LIMIT || value.at(-1).kind === 'deposit';
}

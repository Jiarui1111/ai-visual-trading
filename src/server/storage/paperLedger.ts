import type {DatabaseSync} from 'node:sqlite';
import {PAPER_LEDGER_LIMIT, isPaperLedger, type PaperLedgerEntry} from '../../shared/paperLedger.ts';
import {PaperTradingError} from '../trading/policy.ts';

/** Audit all persisted balances; expose only a bounded recent window to the client. */
export function readPaperLedger(db: DatabaseSync, cash: number, initial: number): PaperLedgerEntry[] {
  const invalid = db.prepare(`WITH balances AS (
    SELECT balance_after_micros, SUM(delta_micros) OVER (ORDER BY rowid ROWS UNBOUNDED PRECEDING) AS expected
    FROM paper_ledger)
    SELECT COUNT(*) AS n FROM balances WHERE balance_after_micros <> expected`).get()!;
  if (Number(invalid.n)) throw new PaperTradingError('paper_ledger_inconsistent');
  const rows = db.prepare(`SELECT l.*, COALESCE(json_extract(f.payload,'$.createdAt'),json_extract(s.payload,'$.createdAt')) AS created_at
    FROM paper_ledger l LEFT JOIN paper_fills f ON f.id=l.order_id LEFT JOIN paper_sales s ON s.id=l.order_id
    ORDER BY l.rowid DESC LIMIT ?`).all(PAPER_LEDGER_LIMIT);
  const ledger: PaperLedgerEntry[] = rows.map(row => ({id: String(row.id), kind: row.kind as PaperLedgerEntry['kind'],
    deltaMicros: Number(row.delta_micros), feeMicros: Number(row.fee_micros), balanceAfterMicros: Number(row.balance_after_micros),
    orderId: row.order_id === null ? null : String(row.order_id), createdAt: row.created_at === null ? null : String(row.created_at)}));
  if (!isPaperLedger(ledger,cash,initial)) throw new PaperTradingError('paper_ledger_inconsistent');
  return ledger;
}

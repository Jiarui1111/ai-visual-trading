import {accountCompatibility} from '../../shared/tradingAccount.ts';
import {entryIntent} from '../../shared/batchTrading.ts';
import {readPaperLedger} from './paperLedger.ts';
import {PaperExitStore} from './paperExitStore.ts';
import type { DatabaseSync } from 'node:sqlite';
import type { ObservationRun } from '../../shared/observation.ts';
import type { PaperAccountSnapshot, PaperBuyPlan, PaperFill, PaperPosition, PaperQuote } from '../../shared/paperTrading.ts';
import { buildBuyPlan } from '../trading/amounts.ts';
import { PAPER_POLICY, PaperTradingError } from '../trading/policy.ts';
import {DEFAULT_EXIT_POLICY,type ExitPolicySnapshot} from '../../shared/exitPolicy.ts';

interface SavedPreview { plan: PaperBuyPlan; run: ObservationRun; quote: PaperQuote; }
export class PaperAccountStore {
  private db: DatabaseSync;
  readonly exits:PaperExitStore;
  constructor(db: DatabaseSync, initialCashMicros:number=PAPER_POLICY.initialCashMicros,exitPolicy:ExitPolicySnapshot=DEFAULT_EXIT_POLICY) {
    if(!Number.isSafeInteger(initialCashMicros)||initialCashMicros<=0)throw new PaperTradingError('paper_invalid_initial_cash');
    this.db = db;
    db.exec(`CREATE TABLE IF NOT EXISTS paper_accounts (
      id INTEGER PRIMARY KEY CHECK(id=1), initial_cash_micros INTEGER NOT NULL CHECK(initial_cash_micros>=0),
      cash_micros INTEGER NOT NULL CHECK(cash_micros>=0), version INTEGER NOT NULL CHECK(version>=0));
      CREATE TABLE IF NOT EXISTS paper_plans (id TEXT PRIMARY KEY, proposal_id TEXT NOT NULL UNIQUE, payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS paper_fills (id TEXT PRIMARY KEY, plan_id TEXT NOT NULL UNIQUE, proposal_id TEXT NOT NULL UNIQUE, payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS paper_positions (id TEXT PRIMARY KEY, state TEXT NOT NULL CHECK(state IN ('open','closed')), payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS paper_ledger (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('deposit','buy')),
        delta_micros INTEGER NOT NULL, fee_micros INTEGER NOT NULL CHECK(fee_micros>=0),
        balance_after_micros INTEGER NOT NULL CHECK(balance_after_micros>=0), order_id TEXT UNIQUE);`);
    this.transaction(() => {
      if (!db.prepare('SELECT id FROM paper_accounts WHERE id=1').get()) {
        const cash = initialCashMicros;
        db.prepare('INSERT INTO paper_accounts(id,initial_cash_micros,cash_micros,version) VALUES(1,?,?,0)').run(cash,cash);
        db.prepare("INSERT INTO paper_ledger(id,kind,delta_micros,fee_micros,balance_after_micros,order_id) VALUES('initial-deposit','deposit',?,0,?,NULL)").run(cash,cash);
      }
    });
    this.exits=new PaperExitStore(db,exitPolicy);
  }
  private transaction<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = work(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  snapshot(): PaperAccountSnapshot {
    const row = this.db.prepare('SELECT initial_cash_micros,cash_micros,version FROM paper_accounts WHERE id=1').get()!;
    const cash = Number(row.cash_micros), initial = Number(row.initial_cash_micros), version = Number(row.version);
    const ledger = Number(this.db.prepare('SELECT COALESCE(SUM(delta_micros),0) AS balance FROM paper_ledger').get()!.balance);
    if (![cash,initial,version].every((n) => Number.isSafeInteger(n) && n >= 0) || cash !== ledger) throw new PaperTradingError('paper_ledger_inconsistent');
    const positions = this.db.prepare("SELECT payload FROM paper_positions WHERE state='open' ORDER BY rowid").all().map(r=>JSON.parse(String(r.payload)) as PaperPosition);
    const fills = this.db.prepare('SELECT payload FROM paper_fills ORDER BY rowid DESC').all();
    return accountCompatibility({ ...this.exits.snapshot(), mode:'paper', policyVersion:PAPER_POLICY.version, autoExecution:false, executionBlockedReason:'exit_monitoring_unavailable',
      initialCashMicros:initial, cashMicros:cash, ledger:readPaperLedger(this.db,cash,initial), version, positions,
      fills:fills.map((r) => JSON.parse(String(r.payload)) as PaperFill) });
  }
  getPreview(id: string): PaperBuyPlan | null {
    const row = this.db.prepare('SELECT payload FROM paper_plans WHERE id=?').get(id);
    return row ? (JSON.parse(String(row.payload)) as SavedPreview).plan : null;
  }
  savePreview(run: ObservationRun, quote: PaperQuote, now: number): PaperBuyPlan {
    return this.transaction(() => {
      const plan = buildBuyPlan(run, quote, this.snapshot(), now);
      const existing = this.getPreview(plan.id);
      if (existing) {
        if (existing.runId !== plan.runId || existing.tokenId !== plan.tokenId || existing.proposalId !== plan.proposalId) throw new PaperTradingError('paper_plan_mismatch');
        return existing;
      }
      this.db.prepare('INSERT INTO paper_plans(id,proposal_id,payload) VALUES(?,?,?)').run(plan.id,plan.proposalId,JSON.stringify({ plan,run,quote }));
      return structuredClone(plan);
    });
  }
  /** Paper-only transaction; the runtime gates calls on a running exit monitor. */
  fill(planId: string, now: number): PaperFill {
    return this.transaction(() => {
      const prior = this.db.prepare('SELECT payload FROM paper_fills WHERE plan_id=?').get(planId);
      if (prior) return JSON.parse(String(prior.payload)) as PaperFill;
      const row = this.db.prepare('SELECT payload FROM paper_plans WHERE id=?').get(planId);
      if (!row) throw new PaperTradingError('paper_plan_not_found');
      const saved = JSON.parse(String(row.payload)) as SavedPreview, account = this.snapshot();
      if (account.version !== saved.plan.accountVersion || account.cashMicros !== saved.plan.cashBeforeMicros) throw new PaperTradingError('paper_account_changed');
      // If the source scan was later interrupted, its unfinished proposal cannot be filled.
      const hasRuns = this.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='observation_runs'").get();
      const current = hasRuns ? this.db.prepare('SELECT payload FROM observation_runs WHERE id=?').get(saved.plan.runId) : undefined;
      const run = current ? JSON.parse(String(current.payload)) as ObservationRun : saved.run;
      if (run.status !== 'completed' || entryIntent(run,saved.plan.tokenId)?.proposal.id !== saved.plan.proposalId) throw new PaperTradingError('paper_invalid_proposal');
      const plan = buildBuyPlan(run, saved.quote, account, now);
      const { createdAt: _freshTime, ...fresh } = plan, { createdAt: _savedTime, ...original } = saved.plan;
      if (JSON.stringify(fresh) !== JSON.stringify(original)) throw new PaperTradingError('paper_plan_mismatch');
      const cashAfter = account.cashMicros - plan.debitMicros;
      const fill: PaperFill = { id:`paper-buy:${plan.proposalId}`,planId:plan.id,runId:plan.runId,proposalId:plan.proposalId,
        tokenId:plan.tokenId,symbol:plan.symbol,...(plan.imageUrl?{imageUrl:plan.imageUrl}:{}),policyVersion:plan.policyVersion,createdAt:new Date(now).toISOString(),
        quantityAtoms:plan.quantityAtoms,executionPricePicoUsd:plan.executionPricePicoUsd,
        notionalMicros:plan.notionalMicros,feeMicros:plan.feeMicros,debitMicros:plan.debitMicros,cashAfterMicros:cashAfter };
      const position: PaperPosition = { id:fill.id,tokenId:fill.tokenId,symbol:fill.symbol,...(fill.imageUrl?{imageUrl:fill.imageUrl}:{}),openedAt:fill.createdAt,
        quantityAtoms:fill.quantityAtoms,executionPricePicoUsd:fill.executionPricePicoUsd,costMicros:fill.debitMicros };
      this.db.prepare('INSERT INTO paper_fills(id,plan_id,proposal_id,payload) VALUES(?,?,?,?)').run(fill.id,plan.id,plan.proposalId,JSON.stringify(fill));
      this.db.prepare("INSERT INTO paper_positions(id,state,payload) VALUES(?,'open',?)").run(fill.id,JSON.stringify(position));
      const update = this.db.prepare('UPDATE paper_accounts SET cash_micros=?,version=version+1 WHERE id=1 AND version=? AND cash_micros=?').run(cashAfter,account.version,account.cashMicros);
      if (Number(update.changes) !== 1) throw new PaperTradingError('paper_account_changed');
      this.db.prepare("INSERT INTO paper_ledger(id,kind,delta_micros,fee_micros,balance_after_micros,order_id) VALUES(?,'buy',?,?,?,?)").run(fill.id,-fill.debitMicros,fill.feeMicros,cashAfter,fill.id);
      if(current) {
        const entry={status:'filled' as const,reason:'已成交，持仓交由 RISK 监控',plan:saved.plan,fill};
        const result=run.candidateResults?.find(r=>r.tokenId===fill.tokenId);if(result){result.entry=entry;result.status='filled';result.positionId=fill.id;}else run.paperEntry=entry;
        this.db.prepare('UPDATE observation_runs SET payload=? WHERE id=?').run(JSON.stringify(run),run.id);
      }
      this.exits.setRisk({status:'blocked',checkedAt:fill.createdAt,code:'awaiting_first_quote'},position.id);
      return fill;
    });
  }
}

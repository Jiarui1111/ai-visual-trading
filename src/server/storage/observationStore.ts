import {recoverBatch} from './batchRecovery.ts';
import type {TradingAccountRepository} from '../trading/repository.ts';
import { PaperAccountStore } from './paperAccountStore.ts';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';
import type { ObservationRun, RunSummary } from '../../shared/observation.ts';
import {DEFAULT_EXIT_POLICY,type ExitPolicySnapshot} from '../../shared/exitPolicy.ts';

export class ObservationStore {
  private db: DatabaseSync;
  readonly paper: TradingAccountRepository;
  private owner = randomUUID();
  private closed = false;

  constructor(path: string, initialCashMicros?:number, repository?:TradingAccountRepository,exitPolicy:ExitPolicySnapshot=DEFAULT_EXIT_POLICY) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(path);
    try {
      if (path !== ':memory:') chmodSync(path, 0o600);
      this.db.exec(`PRAGMA busy_timeout=2000; PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS runtime_lock (id INTEGER PRIMARY KEY CHECK(id=1), pid INTEGER NOT NULL, owner TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS observation_runs (id TEXT PRIMARY KEY, started_at TEXT NOT NULL, status TEXT NOT NULL, payload TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS run_time ON observation_runs(started_at DESC);`);
      this.db.exec('BEGIN IMMEDIATE');
      try {
        const lock = this.db.prepare('SELECT pid FROM runtime_lock WHERE id=1').get() as { pid: number } | undefined;
        if (lock) {
          let alive = true;
          try { process.kill(lock.pid, 0); } catch (error) { alive = (error as NodeJS.ErrnoException).code !== 'ESRCH'; }
          if (alive) throw new Error('database_in_use');
        }
        this.db.prepare('INSERT OR REPLACE INTO runtime_lock(id,pid,owner) VALUES(1,?,?)').run(process.pid, this.owner);
        this.db.exec('COMMIT');
      } catch (error) { this.db.exec('ROLLBACK'); throw error; }
      this.paper = repository??new PaperAccountStore(this.db,initialCashMicros,exitPolicy);
      for(const row of this.db.prepare("SELECT payload FROM observation_runs WHERE json_extract(payload,'$.decision.status')='batch'").all()){
       const run=JSON.parse(String(row.payload)) as ObservationRun;if(recoverBatch(run,this.paper))this.save(run);
      }
      for (const row of this.db.prepare("SELECT payload FROM observation_runs WHERE status='running'").all()) {
        const run = JSON.parse(String(row.payload)) as ObservationRun;
        run.status = 'interrupted';
        run.finishedAt = new Date().toISOString();
        run.error = { code: 'service_restarted', message: '上次服务中断；该轮记录保留，等待下一轮扫描。' };
        run.decision = { status: 'blocked', reason: '服务中断，本轮未完成' };
        if (run.paperEntry) run.paperEntry = {status:'blocked',code:'service_restarted',reason:'服务中断，原仓位预览不再有效'};
        run.events.push({ id: randomUUID(), time: run.finishedAt, role: 'CRAWLER', status: 'error',
          title: '上次扫描中断', description: run.error.message });
        this.save(run);
      }
    } catch (error) { try{this.db.prepare('DELETE FROM runtime_lock WHERE owner=?').run(this.owner);}catch{}this.db.close(); throw error; }
  }

  save(run: ObservationRun): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare(`INSERT INTO observation_runs(id,started_at,status,payload) VALUES(?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET status=excluded.status,payload=excluded.payload`).run(run.id, run.startedAt, run.status, JSON.stringify(run));
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  get(id: string): ObservationRun | null {
    const row = this.db.prepare('SELECT payload FROM observation_runs WHERE id=?').get(id);
    return row ? JSON.parse(String(row.payload)) as ObservationRun : null;
  }

  latest(): ObservationRun | null {
    const row = this.db.prepare('SELECT payload FROM observation_runs ORDER BY started_at DESC,rowid DESC LIMIT 1').get();
    return row ? JSON.parse(String(row.payload)) as ObservationRun : null;
  }

  list(): RunSummary[] {
    return this.db.prepare('SELECT payload FROM observation_runs ORDER BY started_at DESC,rowid DESC LIMIT 20').all().map((row) => {
      const run = JSON.parse(String(row.payload)) as ObservationRun;
      return { id: run.id, startedAt: run.startedAt, finishedAt: run.finishedAt, status: run.status, candidateCount: run.candidates.length };
    });
  }

  close(): void {
    if (this.closed) return;
    this.db.prepare('DELETE FROM runtime_lock WHERE owner=?').run(this.owner);
    this.db.close();
    this.closed = true;
  }
}

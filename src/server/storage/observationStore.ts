import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';
import type { ObservationRun, RunSummary } from '../../shared/observation.ts';
import type { PoolReference } from '../sources/geckoTerminal.ts';

export class ObservationStore {
  private db: DatabaseSync;
  private owner = randomUUID();
  private closed = false;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(path);
    try {
      if (path !== ':memory:') chmodSync(path, 0o600);
      this.db.exec(`PRAGMA busy_timeout=2000; PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS runtime_lock (id INTEGER PRIMARY KEY CHECK(id=1), pid INTEGER NOT NULL, owner TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS observation_runs (id TEXT PRIMARY KEY, started_at TEXT NOT NULL, status TEXT NOT NULL, payload TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS run_time ON observation_runs(started_at DESC);
        CREATE TABLE IF NOT EXISTS rechecks (token_id TEXT PRIMARY KEY, pool_address TEXT NOT NULL, due_at TEXT NOT NULL, last_attempt TEXT NOT NULL DEFAULT '');`);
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
      for (const row of this.db.prepare("SELECT payload FROM observation_runs WHERE status='running'").all()) {
        const run = JSON.parse(String(row.payload)) as ObservationRun;
        run.status = 'interrupted';
        run.finishedAt = new Date().toISOString();
        run.error = { code: 'service_restarted', message: '上次服务中断；该轮记录保留，等待下一轮扫描。' };
        run.decision = { status: 'blocked', reason: '服务中断，本轮未完成' };
        run.events.push({ id: randomUUID(), time: run.finishedAt, role: 'CRAWLER', status: 'error',
          title: '上次扫描中断', description: run.error.message });
        this.save(run);
      }
    } catch (error) { this.db.close(); throw error; }
  }

  save(run: ObservationRun): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare(`INSERT INTO observation_runs(id,started_at,status,payload) VALUES(?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET status=excluded.status,payload=excluded.payload`).run(run.id, run.startedAt, run.status, JSON.stringify(run));
      for (const candidate of run.candidates) {
        if (candidate.nextReviewAt) {
          this.db.prepare(`INSERT INTO rechecks(token_id,pool_address,due_at) VALUES(?,?,?)
            ON CONFLICT(token_id) DO UPDATE SET pool_address=excluded.pool_address,due_at=excluded.due_at`)
            .run(candidate.token.id, candidate.token.poolAddress, candidate.nextReviewAt);
        } else this.db.prepare('DELETE FROM rechecks WHERE token_id=?').run(candidate.token.id);
      }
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

  duePools(now: number): PoolReference[] {
    this.db.prepare('DELETE FROM rechecks WHERE due_at<?').run(new Date(now - 72 * 3600000).toISOString());
    const rows = this.db.prepare('SELECT token_id,pool_address FROM rechecks WHERE due_at<=? ORDER BY last_attempt,due_at LIMIT 3')
      .all(new Date(now).toISOString());
    for (const row of rows) this.db.prepare('UPDATE rechecks SET last_attempt=? WHERE token_id=?').run(new Date(now).toISOString(), String(row.token_id));
    return rows.map((row) => ({ poolAddress: String(row.pool_address) }));
  }

  close(): void {
    if (this.closed) return;
    this.db.prepare('DELETE FROM runtime_lock WHERE owner=?').run(this.owner);
    this.db.close();
    this.closed = true;
  }
}

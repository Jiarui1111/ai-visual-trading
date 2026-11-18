import type {DatabaseSync} from 'node:sqlite';
export function fundedSchema(db:DatabaseSync):void{
 db.exec(`CREATE TABLE IF NOT EXISTS funded_tasks(id TEXT PRIMARY KEY,owner TEXT NOT NULL,state TEXT NOT NULL,key TEXT NOT NULL,payload TEXT NOT NULL,UNIQUE(owner,key));
 CREATE UNIQUE INDEX IF NOT EXISTS funded_one_active ON funded_tasks(owner) WHERE state NOT IN ('stopped','failed');
 CREATE TABLE IF NOT EXISTS funded_events(id TEXT PRIMARY KEY,task_id TEXT NOT NULL,kind TEXT NOT NULL,cash_delta TEXT NOT NULL,cost_delta TEXT NOT NULL,pnl_delta TEXT NOT NULL,released_delta TEXT NOT NULL,payload TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS funded_events_task ON funded_events(task_id);
 CREATE TABLE IF NOT EXISTS funded_plans(task_id TEXT NOT NULL,id TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(task_id,id));
 CREATE TABLE IF NOT EXISTS funded_positions(task_id TEXT NOT NULL,id TEXT NOT NULL,state TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(task_id,id));
 CREATE UNIQUE INDEX IF NOT EXISTS funded_one_position ON funded_positions(task_id) WHERE state='open';
 CREATE TABLE IF NOT EXISTS funded_risk(task_id TEXT PRIMARY KEY,payload TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS funded_equity(task_id TEXT NOT NULL,time INTEGER NOT NULL,equity INTEGER NOT NULL,PRIMARY KEY(task_id,time));
 CREATE TABLE IF NOT EXISTS funded_controls(owner TEXT NOT NULL,key TEXT NOT NULL,task_id TEXT NOT NULL,control TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(owner,key));`);
}
export function transaction<T>(db:DatabaseSync,work:()=>T):T{db.exec('BEGIN IMMEDIATE');try{const r=work();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}

import {DatabaseSync} from 'node:sqlite';import {mkdirSync,chmodSync,existsSync} from 'node:fs';import {dirname,join,basename} from 'node:path';import {randomUUID} from 'node:crypto';import {FundedLedger} from './ledger.ts';
function backup(db:DatabaseSync,index:string):void{
 if(!db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name=?").get(index))return;
 const row=db.prepare('PRAGMA database_list').all().find(r=>r.name==='main');const file=String(row?.file??'');if(!file)return;
 const directory=join(dirname(file),'backups');mkdirSync(directory,{recursive:true,mode:0o700});
 const target=join(directory,basename(file)+'.multi-position-'+randomUUID()+'.sqlite');db.prepare('VACUUM INTO ?').run(target);chmodSync(target,0o600);
}
export function migrateMultiPosition(db:DatabaseSync):void{
 db.exec('CREATE TABLE IF NOT EXISTS funded_schema_versions(version TEXT PRIMARY KEY)');
 if(db.prepare("SELECT version FROM funded_schema_versions WHERE version='multi-position-v1'").get())return;
 for(const row of db.prepare('SELECT id FROM funded_tasks').all())new FundedLedger(db).reconcile(String(row.id));
 const file=String(db.prepare('PRAGMA database_list').all().find(r=>r.name==='main')?.file??'');
 if(file)for(const task of db.prepare('SELECT id FROM funded_tasks').all()){
  const id=String(task.id);if(!/^[a-f0-9-]{36}$/.test(id))throw Error('funded_ledger_inconsistent');
  const path=join(dirname(file),'strategies',id,'office.sqlite');if(!existsSync(path))continue;
  const office=new DatabaseSync(path,{readOnly:true});try{
   if(!office.prepare("SELECT name FROM sqlite_master WHERE name='runtime_lock'").get())continue;
   const lock=office.prepare('SELECT pid FROM runtime_lock WHERE id=1').get();if(!lock)continue;
   let alive=true;try{process.kill(Number(lock.pid),0);}catch(e){alive=(e as NodeJS.ErrnoException).code!=='ESRCH';}
   if(alive)throw Error('database_in_use');
  }finally{office.close();}
 }
 backup(db,'funded_one_position');db.exec('BEGIN IMMEDIATE');try{
 db.exec(`DROP INDEX IF EXISTS funded_one_position;
 CREATE UNIQUE INDEX IF NOT EXISTS funded_open_contract ON funded_positions(task_id,json_extract(payload,'$.tokenId')) WHERE state='open';
 CREATE TABLE IF NOT EXISTS funded_position_risk(task_id TEXT NOT NULL,position_id TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(task_id,position_id));
 CREATE TABLE IF NOT EXISTS funded_pending_sells(task_id TEXT NOT NULL,position_id TEXT NOT NULL,status TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(task_id,position_id));
 INSERT OR IGNORE INTO funded_position_risk SELECT task_id,json_extract(payload,'$.assessment.positionId'),payload FROM funded_risk WHERE json_extract(payload,'$.assessment.positionId') IS NOT NULL;`);
 for(const row of db.prepare("SELECT id,payload FROM funded_tasks WHERE json_extract(payload,'$.control')='sell'").all()){
 const t=JSON.parse(String(row.payload));for(const p of db.prepare("SELECT id FROM funded_positions WHERE task_id=? AND state='open'").all(String(row.id)))db.prepare("INSERT OR IGNORE INTO funded_pending_sells VALUES(?,?,'pending',?)").run(row.id!,p.id!,Date.now());
 t.control='run';db.prepare('UPDATE funded_tasks SET payload=? WHERE id=?').run(JSON.stringify(t),row.id!);
 }
 db.prepare('INSERT INTO funded_schema_versions VALUES(?)').run('multi-position-v1');db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e;}
}
export function migratePaperMultiPosition(db:DatabaseSync):void{
 backup(db,'paper_one_open_position');db.exec('BEGIN IMMEDIATE');try{db.exec(`DROP INDEX IF EXISTS paper_one_open_position;
 CREATE UNIQUE INDEX IF NOT EXISTS paper_open_contract ON paper_positions(json_extract(payload,'$.tokenId')) WHERE state='open';
 CREATE TABLE IF NOT EXISTS paper_position_risk(position_id TEXT PRIMARY KEY,payload TEXT NOT NULL);
 INSERT OR IGNORE INTO paper_position_risk SELECT json_extract(payload,'$.assessment.positionId'),payload FROM paper_risk WHERE json_extract(payload,'$.assessment.positionId') IS NOT NULL;`);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
}

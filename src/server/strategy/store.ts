import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdirSync,chmodSync} from 'node:fs';
import {dirname} from 'node:path';
import {AccountError} from '../../shared/account.ts';
import type {StrategyTask,StrategyState,EquitySample} from '../../shared/strategy.ts';
import {DEFAULT_EXIT_POLICY,isExitPolicySnapshot,parseExitPolicy,type ExitPolicySnapshot} from '../../shared/exitPolicy.ts';
export class StrategyStore {
 private db:DatabaseSync;private lock=randomUUID();private closed=false;
 constructor(path:string){
  if(path!==':memory:')mkdirSync(dirname(path),{recursive:true,mode:0o700});this.db=new DatabaseSync(path);
  try{
   if(path!==':memory:')chmodSync(path,0o600);
   this.db.exec(`PRAGMA busy_timeout=2000; PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS strategy_lock(id INTEGER PRIMARY KEY CHECK(id=1),pid INTEGER NOT NULL,owner TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS strategy_tasks(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,amount_micros INTEGER NOT NULL,
      state TEXT NOT NULL CHECK(state IN ('starting','running','blocked','stopping','stopped','failed')),created_at INTEGER NOT NULL,finished_at INTEGER,error TEXT,idempotency TEXT NOT NULL,UNIQUE(owner_id,idempotency));
    CREATE UNIQUE INDEX IF NOT EXISTS one_active_user_strategy ON strategy_tasks(owner_id) WHERE state NOT IN ('stopped','failed');
    CREATE TABLE IF NOT EXISTS strategy_equity(task_id TEXT NOT NULL,time INTEGER NOT NULL,equity INTEGER NOT NULL,PRIMARY KEY(task_id,time));`);
   if(!this.db.prepare('PRAGMA table_info(strategy_tasks)').all().some(row=>row.name==='exit_policy_json'))this.db.exec('ALTER TABLE strategy_tasks ADD COLUMN exit_policy_json TEXT');
   this.transaction(()=>{const prior=this.db.prepare('SELECT pid FROM strategy_lock WHERE id=1').get();if(prior){let alive=true;try{process.kill(Number(prior.pid),0);}catch(e){alive=(e as NodeJS.ErrnoException).code!=='ESRCH';}if(alive)throw Error('database_in_use');}
    this.db.prepare('INSERT OR REPLACE INTO strategy_lock VALUES(1,?,?)').run(process.pid,this.lock);});
  }catch(e){this.db.close();throw e;}
 }
 private transaction<T>(work:()=>T):T{this.db.exec('BEGIN IMMEDIATE');try{const r=work();this.db.exec('COMMIT');return r;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 private task(row:Record<string,unknown>):StrategyTask{
  let exitPolicy={...DEFAULT_EXIT_POLICY};if(row.exit_policy_json!==null&&row.exit_policy_json!==undefined){const saved=JSON.parse(String(row.exit_policy_json));if(!isExitPolicySnapshot(saved))throw Error('strategy_policy_invalid');exitPolicy=saved;}
  return {id:String(row.id),ownerId:String(row.owner_id),amountMicros:Number(row.amount_micros),exitPolicy,state:row.state as StrategyState,createdAt:new Date(Number(row.created_at)).toISOString(),finishedAt:row.finished_at===null?null:new Date(Number(row.finished_at)).toISOString(),error:row.error===null?null:String(row.error)};
 }
 create(owner:string,amount:number,key:string,now:number,requestedPolicy:ExitPolicySnapshot=DEFAULT_EXIT_POLICY):{task:StrategyTask;created:boolean}{
  const exitPolicy=parseExitPolicy(requestedPolicy);
  if(!/^[a-zA-Z0-9_-]{12,100}$/.test(key))throw new AccountError('invalid_idempotency_key');
  return this.transaction(()=>{
   const prior=this.db.prepare('SELECT * FROM strategy_tasks WHERE owner_id=? AND idempotency=?').get(owner,key);
   if(prior){const task=this.task(prior);if(Number(prior.amount_micros)!==amount||JSON.stringify(task.exitPolicy)!==JSON.stringify(exitPolicy))throw new AccountError('idempotency_conflict',409);return {task,created:false};}
   if(this.db.prepare("SELECT id FROM strategy_tasks WHERE owner_id=? AND state NOT IN ('stopped','failed')").get(owner))throw new AccountError('strategy_already_running',409);
   const recent=this.db.prepare('SELECT COUNT(*) AS n FROM strategy_tasks WHERE owner_id=? AND created_at>?').get(owner,now-3600000)!;
   if(Number(recent.n)>=10)throw new AccountError('rate_limited',429);
   if(this.unfinished().length>=10)throw new AccountError('strategy_capacity',503);
   const id=randomUUID();this.db.prepare("INSERT INTO strategy_tasks(id,owner_id,amount_micros,state,created_at,idempotency,exit_policy_json) VALUES(?,?,?,'starting',?,?,?)").run(id,owner,amount,now,key,JSON.stringify(exitPolicy));
   this.sample(id,amount,now);return {task:this.get(owner,id),created:true};
  });
 }
 get(owner:string,id:string):StrategyTask{const row=this.db.prepare('SELECT * FROM strategy_tasks WHERE owner_id=? AND id=?').get(owner,id);if(!row)throw new AccountError('strategy_not_found',404);return this.task(row);}
 list(owner:string):StrategyTask[]{return this.db.prepare('SELECT * FROM strategy_tasks WHERE owner_id=? ORDER BY created_at DESC,rowid DESC LIMIT 30').all(owner).map(r=>this.task(r));}
 unfinished():StrategyTask[]{return this.db.prepare("SELECT * FROM strategy_tasks WHERE state NOT IN ('stopped','failed') ORDER BY created_at").all().map(r=>this.task(r));}
 update(task:StrategyTask,state:StrategyState,now:number,error:string|null=null):StrategyTask{
  this.db.prepare('UPDATE strategy_tasks SET state=?,finished_at=?,error=? WHERE id=? AND owner_id=?').run(state,['stopped','failed'].includes(state)?now:null,error,task.id,task.ownerId);return this.get(task.ownerId,task.id);
 }
 sample(id:string,equity:number,now:number):void{
  this.db.prepare('INSERT OR IGNORE INTO strategy_equity VALUES(?,?,?)').run(id,now,equity);
  this.db.prepare('DELETE FROM strategy_equity WHERE task_id=? AND time NOT IN (SELECT time FROM strategy_equity WHERE task_id=? ORDER BY time DESC LIMIT 240)').run(id,id);
 }
 equity(id:string):EquitySample[]{return this.db.prepare('SELECT time,equity FROM strategy_equity WHERE task_id=? ORDER BY time').all(id).map(r=>({time:new Date(Number(r.time)).toISOString(),equityMicros:Number(r.equity)}));}
 close():void{if(this.closed)return;this.db.prepare('DELETE FROM strategy_lock WHERE owner=?').run(this.lock);this.db.close();this.closed=true;}
}

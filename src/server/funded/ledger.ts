import type {DatabaseSync} from 'node:sqlite';
export interface StrategyBalance {cash:bigint;cost:bigint;pnl:bigint;released:bigint;version:number;}
/** Called inside the owning funded transaction. All values are micro-units. */
export class FundedLedger {
 private db:DatabaseSync;
 constructor(db:DatabaseSync){this.db=db;}
 balance(taskId:string):StrategyBalance{
  const result={cash:0n,cost:0n,pnl:0n,released:0n,version:0};
  for(const row of this.db.prepare('SELECT * FROM funded_events WHERE task_id=? ORDER BY rowid').all(taskId)){
   for(const [name,column] of [['cash','cash_delta'],['cost','cost_delta'],['pnl','pnl_delta'],['released','released_delta']] as const){
    const s=String(row[column]);if(!/^-?\d{1,78}$/.test(s))throw Error('funded_ledger_inconsistent');result[name]+=BigInt(s);
   }
   if(result.cash<0n||result.cost<0n||result.released<0n||[result.cash,result.cost,result.pnl,result.released].some(v=>v>BigInt(Number.MAX_SAFE_INTEGER)||v< -BigInt(Number.MAX_SAFE_INTEGER)))throw Error('funded_ledger_inconsistent');
   result.version++;
  }return result;
 }
 move(taskId:string,id:string,kind:string,cash:bigint,cost:bigint,pnl:bigint,released:bigint,payload:unknown,now:number):void{
  const values=[taskId,kind,cash.toString(),cost.toString(),pnl.toString(),released.toString(),JSON.stringify(payload)];
  const prior=this.db.prepare('SELECT * FROM funded_events WHERE id=?').get(taskId+':'+id);
  if(prior){if(JSON.stringify([prior.task_id,prior.kind,prior.cash_delta,prior.cost_delta,prior.pnl_delta,prior.released_delta,prior.payload])!==JSON.stringify(values))throw Error('funded_event_conflict');return;}
  this.db.prepare('INSERT INTO funded_events VALUES(?,?,?,?,?,?,?,?,?)').run(taskId+':'+id,...values,now);this.balance(taskId);
 }
 reconcile(taskId:string):void{
  const t=this.db.prepare('SELECT payload FROM funded_tasks WHERE id=?').get(taskId);if(!t)throw Error('funded_task_missing');
  const task=JSON.parse(String(t.payload)),b=this.balance(taskId);
  if(b.cash+b.cost+b.released!==BigInt(task.amountMicros)+b.pnl)throw Error('funded_ledger_inconsistent');
  const rows=this.db.prepare("SELECT payload FROM funded_positions WHERE task_id=? AND state='open'").all(taskId);
  if(rows.length>1||rows.reduce((s,r)=>s+BigInt(JSON.parse(String(r.payload)).costMicros),0n)!==b.cost)throw Error('funded_ledger_inconsistent');
 }
}

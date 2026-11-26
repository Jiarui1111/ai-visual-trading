import {randomUUID} from 'node:crypto';
import {AccountError} from '../../shared/account.ts';
import {isNetwork,isSymbol} from '../../shared/funding/types.ts';
import {parseStrategyAmount,type StrategyState,type StrategyTask,type EquitySample} from '../../shared/strategy.ts';
import type {FundedTask,FundedStartInput} from '../../shared/fundedStrategy.ts';
import type {FundingStore} from '../funding/store.ts';
import {fundedSchema,transaction} from './schema.ts';
import {microsToUnits} from './amounts.ts';
import {FundedLedger} from './ledger.ts';
import {parseExitPolicy} from '../../shared/exitPolicy.ts';
export class FundedStrategyStore {
 readonly ledger:FundedLedger;readonly funding:FundingStore;
 constructor(funding:FundingStore){this.funding=funding;fundedSchema(funding.db);this.ledger=new FundedLedger(funding.db,funding.ledger);}
 create(_owner:string,_amount:number,_key:string,_now:number):{task:FundedTask;created:boolean}{throw new AccountError('funded_asset_required');}
 private decode(payload:unknown):FundedTask{const task=JSON.parse(String(payload)) as FundedTask;task.exitPolicy=parseExitPolicy(task.exitPolicy);return task;}
 start(owner:string,input:FundedStartInput,now:number):{task:FundedTask;created:boolean}{
  if(!isNetwork(input.network)||!isSymbol(input.symbol))throw new AccountError('funded_invalid_asset');
  const amount=parseStrategyAmount(input.amount),key=input.idempotencyKey,exitPolicy=parseExitPolicy(input.exitPolicy);
  if(typeof key!=='string'||!/^[a-zA-Z0-9_-]{12,100}$/.test(key))throw new AccountError('invalid_idempotency_key');
  return transaction(this.funding.db,()=>{
   const prior=this.funding.db.prepare('SELECT payload FROM funded_tasks WHERE owner=? AND key=?').get(owner,key);
   if(prior){const t=this.decode(prior.payload);if(t.amountMicros!==amount||t.funding.network!==input.network||t.funding.symbol!==input.symbol||JSON.stringify(t.exitPolicy)!==JSON.stringify(exitPolicy))throw new AccountError('idempotency_conflict',409);return {task:t,created:false};}
   if(this.unfinished().some(t=>t.ownerId===owner))throw new AccountError('strategy_already_running',409);
   if(this.unfinished().length>=10)throw new AccountError('strategy_capacity',503);
   if(this.list(owner).filter(t=>now-Date.parse(t.createdAt)<3600000).length>=10)throw new AccountError('rate_limited',429);
   const asset=this.funding.db.prepare('SELECT decimals FROM funding_assets WHERE network=? AND symbol=?').get(input.network,input.symbol);
   if(!asset)throw new AccountError('funded_asset_unavailable',503);
   const decimals=Number(asset.decimals) as 6|18,units=microsToUnits(BigInt(amount),decimals),id=randomUUID();
   if(BigInt(this.funding.balance(owner,input.network,input.symbol))<BigInt(units))throw new AccountError('funded_insufficient_balance',409);
   const task:FundedTask={id,ownerId:owner,amountMicros:amount,exitPolicy,state:'starting',createdAt:new Date(now).toISOString(),finishedAt:null,error:null,funding:{network:input.network,symbol:input.symbol,decimals},control:'run',settledAt:null};
   this.funding.ledger.move('strategy:allocate:'+id,owner,input.network,input.symbol,-BigInt(units),0n,0n);
   this.funding.db.prepare('INSERT INTO funded_tasks VALUES(?,?,?,?,?)').run(id,owner,task.state,key,JSON.stringify(task));
   this.ledger.move(id,'allocate','allocate',BigInt(amount),0n,0n,0n,{units},now);this.ledger.reconcile(id);this.sample(id,amount,now);
   return {task,created:true};
  });
 }
 get(owner:string,id:string):FundedTask{const row=this.funding.db.prepare('SELECT payload FROM funded_tasks WHERE id=? AND owner=?').get(id,owner);if(!row)throw new AccountError('strategy_not_found',404);return this.decode(row.payload);}
 list(owner:string):FundedTask[]{return this.funding.db.prepare('SELECT payload FROM funded_tasks WHERE owner=? ORDER BY rowid DESC LIMIT 30').all(owner).map(r=>this.decode(r.payload));}
 unfinished():FundedTask[]{return this.funding.db.prepare("SELECT payload FROM funded_tasks WHERE state NOT IN ('stopped','failed') ORDER BY rowid").all().map(r=>this.decode(r.payload));}
 private save(t:FundedTask):FundedTask{this.funding.db.prepare('UPDATE funded_tasks SET state=?,payload=? WHERE id=? AND owner=?').run(t.state,JSON.stringify(t),t.id,t.ownerId);return t;}
 update(task:StrategyTask,state:StrategyState,_now:number,error:string|null=null):FundedTask{
  return transaction(this.funding.db,()=>{const current=this.get(task.ownerId,task.id);if(current.settledAt)return current;
  if(state==='stopped'||state==='failed')throw new AccountError('funded_settlement_required',409);
  return this.save({...current,state:current.control==='stop'?'stopping':state,error});});
 }
 requestControl(owner:string,id:string,control:'sell'|'stop',key:string,now:number,positionId?:string):FundedTask{
  if(!/^[a-zA-Z0-9_-]{12,100}$/.test(key))throw new AccountError('invalid_idempotency_key');
  if(control==='stop')key='system:stop:'+id;
  if(control==='sell'&&(typeof positionId!=='string'||!positionId||positionId.length>300))throw new AccountError('funded_position_required');
  return transaction(this.funding.db,()=>{
   const task=this.get(owner,id),old=this.funding.db.prepare('SELECT * FROM funded_controls WHERE owner=? AND key=?').get(owner,key);
   if(old){if(old.task_id!==id||old.control!==control||control==='sell'&&JSON.parse(String(old.payload)).positionId!==positionId)throw new AccountError('idempotency_conflict',409);return task;}
   if(task.settledAt||task.control==='stop')return task;
   if(control==='sell'&&Number(this.funding.db.prepare("SELECT COUNT(*) AS n FROM funded_controls WHERE owner=? AND control='sell' AND json_extract(payload,'$.createdAt')>?").get(owner,now-60000)!.n)>=30)throw new AccountError('rate_limited',429);
   const position=control==='sell'?this.funding.db.prepare("SELECT id FROM funded_positions WHERE task_id=? AND id=? AND state='open'").get(id,positionId!):undefined;
   if(control==='sell'&&!position)throw new AccountError('funded_position_changed',409);
   const next={...task,control:control==='stop'?'stop' as const:'run' as const,state:control==='stop'?'stopping' as const:task.state};
   this.funding.db.prepare('INSERT INTO funded_controls VALUES(?,?,?,?,?)').run(owner,key,id,control,JSON.stringify({positionId:position?.id??null,createdAt:now}));
   if(control==='sell')this.funding.db.prepare("INSERT INTO funded_pending_sells VALUES(?,?,'pending',?) ON CONFLICT(task_id,position_id) DO UPDATE SET status='pending',created=excluded.created").run(id,positionId!,now);
   return this.save(next);
  });
 }
 pendingSells(owner:string,id:string):string[]{this.get(owner,id);return this.funding.db.prepare("SELECT position_id FROM funded_pending_sells WHERE task_id=? AND status='pending' ORDER BY created").all(id).map(r=>String(r.position_id));}
 completeSell(id:string,positionId:string,_now:number):void{this.funding.db.prepare("UPDATE funded_pending_sells SET status='completed' WHERE task_id=? AND position_id=?").run(id,positionId);}
 settle(owner:string,id:string,now:number):FundedTask{
  return transaction(this.funding.db,()=>{
   const t=this.get(owner,id);this.ledger.reconcile(id);if(t.settledAt)return t;const b=this.ledger.balance(id);
   if(t.control!=='stop'||b.cost!==0n||this.funding.db.prepare("SELECT id FROM funded_positions WHERE task_id=? AND state='open'").get(id))throw new AccountError('funded_settlement_blocked',409);
   const units=microsToUnits(b.cash,t.funding.decimals);
   this.funding.ledger.move('strategy:release:'+id,owner,t.funding.network,t.funding.symbol,BigInt(units),0n,0n);
   this.ledger.move(id,'release','release',-b.cash,0n,0n,b.cash,{units},now);
   const settled=this.save({...t,state:'stopped',finishedAt:new Date(now).toISOString(),settledAt:new Date(now).toISOString(),error:null});this.ledger.reconcile(id);return settled;
  });
 }
 sample(id:string,equity:number,now:number):void{this.funding.db.prepare('INSERT OR IGNORE INTO funded_equity VALUES(?,?,?)').run(id,now,equity);this.funding.db.prepare('DELETE FROM funded_equity WHERE task_id=? AND time NOT IN (SELECT time FROM funded_equity WHERE task_id=? ORDER BY time DESC LIMIT 240)').run(id,id);}
 equity(id:string):EquitySample[]{return this.funding.db.prepare('SELECT time,equity FROM funded_equity WHERE task_id=? ORDER BY time').all(id).map(r=>({time:new Date(Number(r.time)).toISOString(),equityMicros:Number(r.equity)}));}
}

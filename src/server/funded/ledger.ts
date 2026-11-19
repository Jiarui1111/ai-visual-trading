import {auditFundedEvents} from './eventReplay.ts';
import type {FundingLedger} from '../funding/ledger.ts';
import {microsToUnits} from './amounts.ts';
import type {DatabaseSync} from 'node:sqlite';
export interface StrategyBalance {cash:bigint;cost:bigint;pnl:bigint;released:bigint;version:number;}
/** Called inside the owning funded transaction. All values are micro-units. */
export class FundedLedger {
 private db:DatabaseSync;private wallet?:Pick<FundingLedger,'balance'>;
 constructor(db:DatabaseSync,wallet?:Pick<FundingLedger,'balance'>){this.db=db;this.wallet=wallet;}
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
 reconcile(taskId:string):StrategyBalance{
  const t=this.db.prepare('SELECT payload,state,owner FROM funded_tasks WHERE id=?').get(taskId);if(!t)throw Error('funded_task_missing');
  const task=JSON.parse(String(t.payload)),b=this.balance(taskId);auditFundedEvents(this.db,task);
  const checkWallet=(id:string,delta:string)=>{const r=this.db.prepare('SELECT * FROM funding_entries WHERE id=?').get(id);if(!r||r.owner!==task.ownerId||r.network!==task.funding.network||r.symbol!==task.funding.symbol||r.available_delta!==delta||r.frozen_delta!=='0'||r.spent_delta!=='0')throw Error('funded_ledger_inconsistent');};
  checkWallet('strategy:allocate:'+taskId,'-'+microsToUnits(BigInt(task.amountMicros),task.funding.decimals));
  if(this.db.prepare("SELECT id FROM funded_events WHERE task_id=? AND kind='release'").get(taskId))checkWallet('strategy:release:'+taskId,microsToUnits(b.released,task.funding.decimals));
  this.wallet?.balance(task.ownerId,task.funding.network,task.funding.symbol);
  if(b.cash+b.cost+b.released!==BigInt(task.amountMicros)+b.pnl)throw Error('funded_ledger_inconsistent');
  if(t.owner!==task.ownerId||t.state!==task.state)throw Error('funded_ledger_inconsistent');
  const releases=this.db.prepare("SELECT id FROM funded_events WHERE task_id=? AND kind='release'").all(taskId);
  const releaseWallet=this.db.prepare('SELECT id FROM funding_entries WHERE id=?').get('strategy:release:'+taskId);
  const settled=task.settledAt!==null;
  if(releases.length>1||Boolean(releases.length)!==settled||Boolean(releaseWallet)!==settled||settled&&(task.state!=='stopped'||task.control!=='stop'||b.cash!==0n||b.cost!==0n)||!settled&&(b.released!==0n||['stopped','failed'].includes(task.state)))throw Error('funded_ledger_inconsistent');
  const buys=this.db.prepare("SELECT payload FROM funded_events WHERE task_id=? AND kind='buy'").all(taskId).map(r=>JSON.parse(String(r.payload)));
  const sales=this.db.prepare("SELECT payload FROM funded_events WHERE task_id=? AND kind='sell'").all(taskId).map(r=>JSON.parse(String(r.payload)));
  const positions=this.db.prepare('SELECT id,state,payload FROM funded_positions WHERE task_id=?').all(taskId);
  if(positions.length!==buys.length)throw Error('funded_ledger_inconsistent');let openCost=0n,openCount=0;const tokens=new Set<string>();
  for(const row of positions){const position=JSON.parse(String(row.payload)),fill=buys.find(f=>f.id===row.id),sale=sales.find(s=>s.positionId===row.id);
   if(!fill||position.id!==row.id||position.tokenId!==fill.tokenId||position.symbol!==fill.symbol||position.quantityAtoms!==fill.quantityAtoms||position.executionPricePicoUsd!==fill.executionPricePicoUsd||position.costMicros!==fill.debitMicros||position.openedAt!==fill.createdAt)throw Error('funded_ledger_inconsistent');
   if(row.state==='open'){if(tokens.has(position.tokenId))throw Error('funded_ledger_inconsistent');tokens.add(position.tokenId);if(sale)throw Error('funded_ledger_inconsistent');openCount++;openCost+=BigInt(position.costMicros);}
   else if(row.state!=='closed'||!sale||sale.quantityAtoms!==position.quantityAtoms||sale.tokenId!==position.tokenId||sale.costMicros!==position.costMicros)throw Error('funded_ledger_inconsistent');
  }
  if(openCost!==b.cost||sales.length!==positions.length-openCount)throw Error('funded_ledger_inconsistent');
  return b;
 }
}

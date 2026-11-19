import type {DatabaseSync} from 'node:sqlite';import {isPaperFill} from '../../shared/paperTradingValidation.ts';import {isPaperSale} from '../../shared/paperExitValidation.ts';import type {PaperFill} from '../../shared/paperTrading.ts';import {microsToUnits} from './amounts.ts';
/** Reconcile economic deltas against immutable order payloads, not just their aggregate sum. */
export function auditFundedEvents(db:DatabaseSync,task:{id:string;amountMicros:number;funding:{decimals:6|18}}):void{
 let cash=0n,cost=0n,pnl=0n,released=0n,allocated=false,closed=false;
 const active=new Map<string,PaperFill>();const tokens=new Set<string>();
 const bad=():never=>{throw Error('funded_ledger_inconsistent');};
 for(const row of db.prepare('SELECT * FROM funded_events WHERE task_id=? ORDER BY rowid').all(task.id)){
  const payload=JSON.parse(String(row.payload));let c=0n,k=0n,p=0n,r=0n;
  if(closed)bad();
  if(row.kind==='allocate'){
   if(allocated||row.id!==task.id+':allocate'||payload.units!==microsToUnits(BigInt(task.amountMicros),task.funding.decimals))bad();
   c=BigInt(task.amountMicros);allocated=true;
  }else if(row.kind==='buy'){
   if(!allocated||!isPaperFill(payload)||row.id!==task.id+':'+payload.id||tokens.has(payload.tokenId)||active.has(payload.id)||Date.parse(payload.createdAt)!==row.created)bad();
   c=-BigInt(payload.debitMicros);k=BigInt(payload.debitMicros);
   if(payload.cashAfterMicros!==Number(cash+c))bad();active.set(payload.id,payload);tokens.add(payload.tokenId);
  }else if(row.kind==='sell'){
   if(!allocated||!isPaperSale(payload)||row.id!==task.id+':'+payload.id||Date.parse(payload.createdAt)!==row.created)bad();
   const buy=active.get(payload.positionId);if(!buy||buy.tokenId!==payload.tokenId||buy.symbol!==payload.symbol||buy.quantityAtoms!==payload.quantityAtoms||buy.debitMicros!==payload.costMicros)bad();
   c=BigInt(payload.creditMicros);k=-BigInt(payload.costMicros);p=BigInt(payload.pnlMicros);
   if(payload.cashAfterMicros!==Number(cash+c))bad();active.delete(payload.positionId);tokens.delete(payload.tokenId);
  }else if(row.kind==='release'){
   if(!allocated||active.size||cost!==0n||row.id!==task.id+':release'||payload.units!==microsToUnits(cash,task.funding.decimals))bad();
   c=-cash;r=cash;closed=true;
  }else bad();
  if(row.cash_delta!==c.toString()||row.cost_delta!==k.toString()||row.pnl_delta!==p.toString()||row.released_delta!==r.toString())bad();
  cash+=c;cost+=k;pnl+=p;released+=r;
  if(cash<0n||cost<0n||cash+cost+released!==BigInt(task.amountMicros)+pnl)bad();
 }
 if(!allocated)bad();
}

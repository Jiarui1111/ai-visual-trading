import type {DatabaseSync} from 'node:sqlite';import {isPaperFill,isPaperAccount} from '../../shared/paperTradingValidation.ts';import {isPaperSale} from '../../shared/paperExitValidation.ts';
/** Read-only preflight for old account schema; migrations may never repair cash by guessing. */
export function verifyPaperAccount(db:DatabaseSync):void{
 const bad=():never=>{throw Error('paper_ledger_inconsistent');};
 const account=db.prepare('SELECT * FROM paper_accounts WHERE id=1').get();if(!account)bad();
 const fills=db.prepare('SELECT payload FROM paper_fills ORDER BY rowid DESC').all().map(r=>JSON.parse(String(r.payload)));
 const sales=db.prepare('SELECT payload FROM paper_sales ORDER BY rowid DESC').all().map(r=>JSON.parse(String(r.payload)));
 const rows=db.prepare('SELECT state,payload FROM paper_positions').all();const positions=rows.filter(r=>r.state==='open').map(r=>JSON.parse(String(r.payload)));
 const realized=sales.reduce((sum,s)=>sum+s.pnlMicros,0);
 if(!isPaperAccount({mode:'paper',policyVersion:'paper-entry-v1',initialCashMicros:account!.initial_cash_micros,cashMicros:account!.cash_micros,version:account!.version,positions,positionRisks:{},fills,sales,realizedPnlMicros:realized,autoExecution:false,executionBlockedReason:'exit_monitoring_unavailable'}))bad();
 let cash=0,deposit=false;const seenBuys=new Set<string>(),seenSales=new Set<string>();
 for(const row of db.prepare('SELECT * FROM paper_ledger ORDER BY rowid').all()){
  if(row.kind==='deposit'){
   if(deposit||row.id!=='initial-deposit'||row.order_id!==null||row.delta_micros!==account!.initial_cash_micros||row.fee_micros!==0)bad();deposit=true;
  }else if(row.kind==='buy'){
   const fill=fills.find(f=>f.id===row.order_id);if(!isPaperFill(fill)||row.id!==fill.id||row.delta_micros!==-fill.debitMicros||row.fee_micros!==fill.feeMicros||row.balance_after_micros!==fill.cashAfterMicros||seenBuys.has(fill.id))bad();seenBuys.add(fill.id);
  }else if(row.kind==='sell'){
   const sale=sales.find(s=>s.id===row.order_id);if(!isPaperSale(sale)||row.id!==sale.id||row.delta_micros!==sale.creditMicros||row.fee_micros!==sale.feeMicros||row.balance_after_micros!==sale.cashAfterMicros||seenSales.has(sale.id))bad();seenSales.add(sale.id);
  }else bad();
  cash+=Number(row.delta_micros);if(cash<0||cash!==row.balance_after_micros)bad();
 }
 if(!deposit||cash!==account!.cash_micros||seenBuys.size!==fills.length||seenSales.size!==sales.length||rows.length!==fills.length||account!.version!==fills.length+sales.length)bad();
 for(const row of rows){const p=JSON.parse(String(row.payload)),fill=fills.find(f=>f.id===p.id),sale=sales.find(s=>s.positionId===p.id);
  if(!fill||p.tokenId!==fill.tokenId||p.costMicros!==fill.debitMicros||p.quantityAtoms!==fill.quantityAtoms||p.executionPricePicoUsd!==fill.executionPricePicoUsd||p.openedAt!==fill.createdAt||p.symbol!==fill.symbol)bad();
  if(row.state==='open'?!!sale:row.state!=='closed'||!sale||sale.tokenId!==p.tokenId||sale.quantityAtoms!==p.quantityAtoms||sale.costMicros!==p.costMicros)bad();
 }
}

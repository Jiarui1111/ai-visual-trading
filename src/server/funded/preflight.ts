import {DatabaseSync} from 'node:sqlite';
import {FundedLedger} from './ledger.ts';
export function inspectFundedMigration(legacyPath:string,fundingPath:string):{ready:boolean;activeLegacy:number;activeFunded:number;issues:string[]}{
 const legacy=new DatabaseSync(legacyPath,{readOnly:true});let funds:DatabaseSync|undefined;
 try{funds=new DatabaseSync(fundingPath,{readOnly:true});const activeLegacy=Number(legacy.prepare("SELECT COUNT(*) AS n FROM strategy_tasks WHERE state NOT IN ('stopped','failed')").get()!.n),issues:string[]=[];
  if(activeLegacy)issues.push('legacy_tasks_active');
  const hasFunded=Boolean(funds.prepare("SELECT name FROM sqlite_master WHERE name='funded_tasks' AND type='table'").get());
  const activeFunded=hasFunded?Number(funds.prepare("SELECT COUNT(*) AS n FROM funded_tasks WHERE state NOT IN ('stopped','failed')").get()!.n):0;
  if(hasFunded)for(const row of funds.prepare('SELECT id FROM funded_tasks').all()){try{new FundedLedger(funds).reconcile(String(row.id));}catch{issues.push('funded_ledger_inconsistent');break;}}
  // Replay wallet movements read-only, including signed strategy allocations/releases.
  for(const row of funds.prepare('SELECT * FROM funding_cash').all()){
   let a=0n,f=0n,s=0n;for(const e of funds.prepare('SELECT * FROM funding_entries WHERE owner=? AND network=? AND symbol=? ORDER BY rowid').all(row.owner!,row.network!,row.symbol!)){a+=BigInt(String(e.available_delta));f+=BigInt(String(e.frozen_delta));s+=BigInt(String(e.spent_delta));if(a<0n||f<0n||s<0n||a.toString()!==e.available_after||f.toString()!==e.frozen_after||s.toString()!==e.spent_after)throw Error('funding_ledger_inconsistent');}
   if(a.toString()!==row.available||f.toString()!==row.frozen||s.toString()!==row.spent)throw Error('funding_ledger_inconsistent');
  }
  return {ready:issues.length===0,activeLegacy,activeFunded,issues};
 }finally{funds?.close();legacy.close();}
}

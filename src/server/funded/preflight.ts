import {readFundingBalance} from '../funding/ledger.ts';
import {isNetwork,isSymbol} from '../../shared/funding/types.ts';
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
  for(const row of funds.prepare('SELECT owner,network,symbol FROM funding_cash UNION SELECT owner,network,symbol FROM funding_entries').all()){
   if(typeof row.owner!=='string'||!isNetwork(row.network)||!isSymbol(row.symbol))throw Error('funding_ledger_inconsistent');
   readFundingBalance(funds,row.owner,row.network,row.symbol);
  }
  return {ready:issues.length===0,activeLegacy,activeFunded,issues};
 }finally{funds?.close();legacy.close();}
}

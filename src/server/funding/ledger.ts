import type {DatabaseSync} from 'node:sqlite';
import type {FundingNetwork,FundingSymbol} from '../../shared/funding/types.ts';
export interface CashBalance {availableUnits:string;frozenUnits:string;spentUnits:string;}
const integer=(v:unknown):bigint=>{if(typeof v!=='string'||!/^\d{1,78}$/.test(v))throw Error('funding_ledger_inconsistent');return BigInt(v);};
/** All mutations are called inside the owning funding transaction. */
export class FundingLedger {
 private db:DatabaseSync;
 constructor(db:DatabaseSync){this.db=db;
  db.exec('BEGIN IMMEDIATE');try{
   db.exec(`CREATE TABLE IF NOT EXISTS funding_cash(owner TEXT NOT NULL,network TEXT NOT NULL,symbol TEXT NOT NULL,available TEXT NOT NULL,frozen TEXT NOT NULL,spent TEXT NOT NULL,PRIMARY KEY(owner,network,symbol));
    CREATE TABLE IF NOT EXISTS funding_entries(id TEXT PRIMARY KEY,owner TEXT NOT NULL,network TEXT NOT NULL,symbol TEXT NOT NULL,available_delta TEXT NOT NULL,frozen_delta TEXT NOT NULL,spent_delta TEXT NOT NULL,available_after TEXT NOT NULL,frozen_after TEXT NOT NULL,spent_after TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS funding_migrations(id TEXT PRIMARY KEY);`);
   if(!db.prepare("SELECT id FROM funding_migrations WHERE id='withdrawals-ledger-v1'").get()){
    for(const r of db.prepare('SELECT * FROM funding_deposits ORDER BY rowid').all()){
     const units=integer(r.units);if(units<=0n)throw Error('funding_ledger_inconsistent');
     this.move('deposit:'+String(r.id),String(r.owner),r.network as FundingNetwork,r.symbol as FundingSymbol,units,0n,0n);
     if(this.balance(String(r.owner),r.network as FundingNetwork,r.symbol as FundingSymbol).availableUnits!==r.balance_after)throw Error('funding_ledger_inconsistent');
    }
    for(const r of db.prepare('SELECT * FROM funding_balances').all())if(this.balance(String(r.owner),r.network as FundingNetwork,r.symbol as FundingSymbol).availableUnits!==r.units)throw Error('funding_ledger_inconsistent');
    db.prepare("INSERT INTO funding_migrations VALUES('withdrawals-ledger-v1')").run();
   }
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
 }
 balance(owner:string,network:FundingNetwork,symbol:FundingSymbol):CashBalance{return readFundingBalance(this.db,owner,network,symbol);}
 move(id:string,owner:string,network:FundingNetwork,symbol:FundingSymbol,available:bigint,frozen:bigint,spent:bigint):void {
  const old=this.db.prepare('SELECT * FROM funding_entries WHERE id=?').get(id);
  if(old){if(old.owner!==owner||old.network!==network||old.symbol!==symbol||old.available_delta!==available.toString()||old.frozen_delta!==frozen.toString()||old.spent_delta!==spent.toString())throw Error('funding_ledger_conflict');return;}
  const b=this.balance(owner,network,symbol),a=BigInt(b.availableUnits)+available,f=BigInt(b.frozenUnits)+frozen,s=BigInt(b.spentUnits)+spent;
  if([a,f,s].some(n=>n<0n||n.toString().length>78))throw Error('withdrawal_insufficient_balance');
  this.db.prepare('INSERT INTO funding_entries VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,owner,network,symbol,available.toString(),frozen.toString(),spent.toString(),a.toString(),f.toString(),s.toString());
  this.db.prepare('INSERT INTO funding_cash VALUES(?,?,?,?,?,?) ON CONFLICT(owner,network,symbol) DO UPDATE SET available=excluded.available,frozen=excluded.frozen,spent=excluded.spent').run(owner,network,symbol,a.toString(),f.toString(),s.toString());
 }
}

/** Pure read-only wallet verification shared by runtime and migration preflight. */
export function readFundingBalance(db:DatabaseSync,owner:string,network:FundingNetwork,symbol:FundingSymbol):CashBalance {
  let a=0n,f=0n,s=0n;
  for(const r of db.prepare('SELECT * FROM funding_entries WHERE owner=? AND network=? AND symbol=? ORDER BY rowid').all(owner,network,symbol)){
   for(const key of ['available_delta','frozen_delta','spent_delta'])if(!/^-?\d{1,78}$/.test(String(r[key])))throw Error('funding_ledger_inconsistent');
   a+=BigInt(String(r.available_delta));f+=BigInt(String(r.frozen_delta));s+=BigInt(String(r.spent_delta));
   if(a<0n||f<0n||s<0n||a.toString()!==r.available_after||f.toString()!==r.frozen_after||s.toString()!==r.spent_after)throw Error('funding_ledger_inconsistent');
  }
  const row=db.prepare('SELECT * FROM funding_cash WHERE owner=? AND network=? AND symbol=?').get(owner,network,symbol);
  if(row&&(integer(row.available)!==a||integer(row.frozen)!==f||integer(row.spent)!==s)||!row&&(a||f||s))throw Error('funding_ledger_inconsistent');
  return {availableUnits:a.toString(),frozenUnits:f.toString(),spentUnits:s.toString()};

}

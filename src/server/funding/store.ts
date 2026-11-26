import {FundedLedger} from '../funded/ledger.ts';
import {microsToUnits} from '../funded/amounts.ts';
import {FundingLedger} from './ledger.ts';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,chmodSync} from 'node:fs';import {dirname} from 'node:path';
import {FUNDING_NETWORKS,normalizeAddress,positiveUnits,type FundingNetwork,type FundingSymbol,type FundingAsset,type DepositEvent,type FundingView} from '../../shared/funding/types.ts';
export interface Binding {userId:string;network:FundingNetwork;address:string;after:number;cursor:string;}
export interface DepositJob {id:number;userId:string;network:FundingNetwork;symbol:FundingSymbol;hash:string;}
export interface AdminDepositPageOptions {ownerId?:string;network?:FundingNetwork;symbol?:FundingSymbol;from?:string;to?:string;hashQuery?:string;cursor:{createdAt:string;id:string}|null;limit:number;}
export class FundingStore {
 readonly db:DatabaseSync;readonly ledger:FundingLedger;
 constructor(path:string){if(path!==':memory:')mkdirSync(dirname(path),{recursive:true,mode:0o700});this.db=new DatabaseSync(path);if(path!==':memory:')chmodSync(path,0o600);
 this.db.exec(`PRAGMA busy_timeout=2000; PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS funding_assets(network TEXT NOT NULL,symbol TEXT NOT NULL,contract TEXT NOT NULL,decimals INTEGER NOT NULL,PRIMARY KEY(network,symbol),UNIQUE(network,contract));
 CREATE TABLE IF NOT EXISTS funding_bindings(owner TEXT NOT NULL,network TEXT NOT NULL,address TEXT NOT NULL,after_height INTEGER NOT NULL,cursor TEXT NOT NULL DEFAULT '',PRIMARY KEY(owner,network),UNIQUE(network,address));
 CREATE TABLE IF NOT EXISTS funding_balances(owner TEXT NOT NULL,network TEXT NOT NULL,symbol TEXT NOT NULL,units TEXT NOT NULL,PRIMARY KEY(owner,network,symbol));
 CREATE TABLE IF NOT EXISTS funding_deposits(id TEXT PRIMARY KEY,owner TEXT NOT NULL,network TEXT NOT NULL,symbol TEXT NOT NULL,units TEXT NOT NULL,balance_after TEXT NOT NULL,payload TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS funding_jobs(id INTEGER PRIMARY KEY,owner TEXT NOT NULL,network TEXT NOT NULL,symbol TEXT NOT NULL,hash TEXT NOT NULL,done INTEGER NOT NULL DEFAULT 0,checked INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL,UNIQUE(owner,network,symbol,hash));`);
 this.ledger=new FundingLedger(this.db);
 }
 private transaction<T>(work:()=>T):T{this.db.exec('BEGIN IMMEDIATE');try{const result=work();this.db.exec('COMMIT');return result;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 asset(network:FundingNetwork,asset:FundingAsset):void {this.transaction(()=>{const row=this.db.prepare('SELECT contract,decimals FROM funding_assets WHERE network=? AND symbol=?').get(network,asset.symbol);
 if(row&&(row.contract!==asset.contract||Number(row.decimals)!==asset.decimals))throw Error('funding_asset_immutable');
 if(!row)this.db.prepare('INSERT INTO funding_assets VALUES(?,?,?,?)').run(network,asset.symbol,asset.contract,asset.decimals);});}
 bind(userId:string,network:FundingNetwork,address:string,after:number):Binding {
 address=normalizeAddress(network,address);if(!Number.isSafeInteger(after)||after<0)throw Error('funding_invalid_height');
 return this.transaction(()=>{const prior=this.binding(userId,network);if(prior){if(prior.address!==address)throw Error('funding_address_immutable');return prior;}
 this.db.prepare('INSERT INTO funding_bindings(owner,network,address,after_height) VALUES(?,?,?,?)').run(userId,network,address,after);return this.binding(userId,network)!;});
 }
 binding(owner:string,network:FundingNetwork):Binding|null {const row=this.db.prepare('SELECT * FROM funding_bindings WHERE owner=? AND network=?').get(owner,network);return row?{userId:String(row.owner),network:row.network as FundingNetwork,address:String(row.address),after:Number(row.after_height),cursor:String(row.cursor)}:null;}
 bindings(network:FundingNetwork):Binding[]{return this.db.prepare('SELECT owner FROM funding_bindings WHERE network=?').all(network).map(r=>this.binding(String(r.owner),network)!);}
 cursor(binding:Binding,value:string):void{this.db.prepare('UPDATE funding_bindings SET cursor=? WHERE owner=? AND network=?').run(value,binding.userId,binding.network);}
 balance(owner:string,network:FundingNetwork,symbol:FundingSymbol):string {return this.ledger.balance(owner,network,symbol).availableUnits;}

 credit(owner:string,event:DepositEvent):void {this.transaction(()=>{
 const binding=this.binding(owner,event.network);const asset=this.db.prepare('SELECT * FROM funding_assets WHERE network=? AND symbol=?').get(event.network,event.symbol);
 if(!binding||binding.address!==event.receiver||!asset||asset.contract!==event.contract||!positiveUnits(event.units))throw Error('funding_deposit_mismatch');
 const prior=this.db.prepare('SELECT owner,payload FROM funding_deposits WHERE id=?').get(event.id);
 if(prior){const {createdAt:_,...saved}=JSON.parse(String(prior.payload));if(prior.owner!==owner||JSON.stringify(saved)!==JSON.stringify(event))throw Error('funding_deposit_conflict');return;}
 const oldDeposits=this.db.prepare('SELECT units FROM funding_deposits WHERE owner=? AND network=? AND symbol=?').all(owner,event.network,event.symbol).reduce((sum,r)=>sum+BigInt(String(r.units)),0n);
 const after=(oldDeposits+BigInt(event.units)).toString();if(after.length>78)throw Error('funding_amount_overflow');
 this.db.prepare('INSERT INTO funding_deposits VALUES(?,?,?,?,?,?,?)').run(event.id,owner,event.network,event.symbol,event.units,after,JSON.stringify({...event,createdAt:new Date().toISOString()}));
 this.ledger.move('deposit:'+event.id,owner,event.network,event.symbol,BigInt(event.units),0n,0n);
 this.db.prepare('INSERT INTO funding_balances VALUES(?,?,?,?) ON CONFLICT(owner,network,symbol) DO UPDATE SET units=excluded.units').run(owner,event.network,event.symbol,after);
 });}
 queue(owner:string,network:FundingNetwork,symbol:FundingSymbol,hash:string,now=Date.now(),automatic=false):void {
 const prior=this.db.prepare('SELECT id FROM funding_jobs WHERE owner=? AND network=? AND symbol=? AND hash=?').get(owner,network,symbol,hash);if(prior)return;
 if(!automatic&&Number(this.db.prepare('SELECT COUNT(*) AS n FROM funding_jobs WHERE owner=? AND created>?').get(owner,now-3600000)!.n)>=50)throw Error('funding_rate_limited');
 this.db.prepare('INSERT OR IGNORE INTO funding_jobs(owner,network,symbol,hash,created) VALUES(?,?,?,?,?)').run(owner,network,symbol,hash,now);
 }
 jobs(network:FundingNetwork):DepositJob[]{return this.db.prepare('SELECT * FROM funding_jobs WHERE network=? AND done=0 ORDER BY checked,id LIMIT 20').all(network).map(r=>({id:Number(r.id),userId:String(r.owner),network:r.network as FundingNetwork,symbol:r.symbol as FundingSymbol,hash:String(r.hash)}));}
 adminListDeposits(options:AdminDepositPageOptions):{items:Array<{id:string;ownerId:string;network:FundingNetwork;symbol:FundingSymbol;units:string;decimals:number;createdAt:string;transactionHash:string;receiver:string}>;hasMore:boolean}{
  const clauses=["json_type(d.payload,'$.createdAt')='text'"],values:(string|number)[]=[];
  if(options.ownerId){clauses.push('d.owner=?');values.push(options.ownerId);}
  if(options.network){clauses.push('d.network=?');values.push(options.network);}
  if(options.symbol){clauses.push('d.symbol=?');values.push(options.symbol);}
  if(options.from){clauses.push("json_extract(d.payload,'$.createdAt')>=?");values.push(options.from);}
  if(options.to){clauses.push("json_extract(d.payload,'$.createdAt')<=?");values.push(options.to);}
  if(options.hashQuery){clauses.push("instr(lower(json_extract(d.payload,'$.transactionHash')),lower(?))>0");values.push(options.hashQuery);}
  if(options.cursor){clauses.push("(json_extract(d.payload,'$.createdAt')<? OR (json_extract(d.payload,'$.createdAt')=? AND d.id<?))");values.push(options.cursor.createdAt,options.cursor.createdAt,options.cursor.id);}
  const rows=this.db.prepare(`SELECT d.id,d.owner,d.network,d.symbol,d.units,d.payload,a.decimals FROM funding_deposits d LEFT JOIN funding_assets a ON a.network=d.network AND a.symbol=d.symbol WHERE ${clauses.join(' AND ')} ORDER BY json_extract(d.payload,'$.createdAt') DESC,d.id DESC LIMIT ?`).all(...values,options.limit+1);
  const hasMore=rows.length>options.limit;
  const items=rows.slice(0,options.limit).map(row=>{
   let event:unknown;try{event=JSON.parse(String(row.payload));}catch{throw Error('funding_admin_data_invalid');}
   if(!event||typeof event!=='object'||Array.isArray(event))throw Error('funding_admin_data_invalid');
   const value=event as Record<string,unknown>;
   if(typeof value.createdAt!=='string'||!Number.isFinite(Date.parse(value.createdAt))||typeof value.transactionHash!=='string'||typeof value.receiver!=='string'||value.id!==row.id||value.network!==row.network||value.symbol!==row.symbol||value.units!==row.units||row.decimals===null)throw Error('funding_admin_data_invalid');
   return {id:String(row.id),ownerId:String(row.owner),network:row.network as FundingNetwork,symbol:row.symbol as FundingSymbol,units:String(row.units),decimals:Number(row.decimals),createdAt:value.createdAt,transactionHash:value.transactionHash,receiver:value.receiver};
  });
  return {items,hasMore};
 }
 checked(id:number,done=false):void{this.db.prepare('UPDATE funding_jobs SET checked=?,done=? WHERE id=?').run(Date.now(),done?1:0,id);}
 view(owner:string,ready:string[]):FundingView {
 const tasks=this.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='funded_tasks'").get()?this.db.prepare('SELECT id,payload FROM funded_tasks WHERE owner=?').all(owner):[];
 const assets=FUNDING_NETWORKS.flatMap(network=>(['USDT','USDC'] as const).map(symbol=>{const asset=this.db.prepare('SELECT * FROM funding_assets WHERE network=? AND symbol=?').get(network,symbol);const binding=this.binding(owner,network),enabled=Boolean(asset&&binding&&ready.includes(network+':'+symbol));
 const wallet=this.ledger.balance(owner,network,symbol);
 let reserved=0n,pnl=0n;for(const row of tasks){const t=JSON.parse(String(row.payload));if(t.funding.network===network&&t.funding.symbol===symbol){const ledger=new FundedLedger(this.db);const b=ledger.reconcile(String(row.id));reserved+=b.cash+b.cost;pnl+=b.pnl;}}
 const decimals=(asset?Number(asset.decimals):6) as 6|18;
 return {network,symbol,strategyUnits:microsToUnits(reserved,decimals),realizedPnlUnits:(pnl<0n?'-':'')+microsToUnits(pnl<0n?-pnl:pnl,decimals),contract:asset?String(asset.contract):'',decimals:(asset?Number(asset.decimals):6) as 6|18,address:enabled?binding!.address:null,availableUnits:wallet.availableUnits,frozenUnits:wallet.frozenUnits,ready:enabled};}));
 return {assets,records:this.db.prepare('SELECT payload FROM funding_deposits WHERE owner=? ORDER BY rowid DESC LIMIT 50').all(owner).map(r=>JSON.parse(String(r.payload)))};
 }
 close():void{this.db.close();}
}

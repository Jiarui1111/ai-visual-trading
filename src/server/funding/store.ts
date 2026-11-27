import {FundedLedger} from '../funded/ledger.ts';
import {microsToUnits} from '../funded/amounts.ts';
import {FundingLedger} from './ledger.ts';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,chmodSync} from 'node:fs';import {dirname} from 'node:path';
import {FUNDING_NETWORKS,isNetwork,isSymbol,normalizeAddress,parseUnits,positiveUnits,type FundingNetwork,type FundingSymbol,type FundingAsset,type DepositEvent,type FundingRecord,type FundingView} from '../../shared/funding/types.ts';
export interface Binding {userId:string;network:FundingNetwork;address:string;after:number;cursor:string;}
export interface DepositJob {id:number;userId:string;network:FundingNetwork;symbol:FundingSymbol;hash:string;}
export interface AdminDepositPageOptions {ownerId?:string;network?:FundingNetwork;symbol?:FundingSymbol;from?:string;to?:string;hashQuery?:string;cursor:{createdAt:string;id:string}|null;limit:number;}
export interface AdminCreditPageOptions {ownerId?:string;network?:FundingNetwork;symbol?:FundingSymbol;from?:string;to?:string;query?:string;cursor:{createdAt:string;id:string}|null;limit:number;}
export interface AdminCreditInput {actorId:string;actorUsername:string;network:FundingNetwork;symbol:FundingSymbol;amount:string;reason:string;requestId:string;}
export class FundingStore {
 readonly db:DatabaseSync;readonly ledger:FundingLedger;
 constructor(path:string){if(path!==':memory:')mkdirSync(dirname(path),{recursive:true,mode:0o700});this.db=new DatabaseSync(path);if(path!==':memory:')chmodSync(path,0o600);
 this.db.exec(`PRAGMA busy_timeout=2000; PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS funding_assets(network TEXT NOT NULL,symbol TEXT NOT NULL,contract TEXT NOT NULL,decimals INTEGER NOT NULL,PRIMARY KEY(network,symbol),UNIQUE(network,contract));
 CREATE TABLE IF NOT EXISTS funding_bindings(owner TEXT NOT NULL,network TEXT NOT NULL,address TEXT NOT NULL,after_height INTEGER NOT NULL,cursor TEXT NOT NULL DEFAULT '',PRIMARY KEY(owner,network),UNIQUE(network,address));
 CREATE TABLE IF NOT EXISTS funding_balances(owner TEXT NOT NULL,network TEXT NOT NULL,symbol TEXT NOT NULL,units TEXT NOT NULL,PRIMARY KEY(owner,network,symbol));
 CREATE TABLE IF NOT EXISTS funding_deposits(id TEXT PRIMARY KEY,owner TEXT NOT NULL,network TEXT NOT NULL,symbol TEXT NOT NULL,units TEXT NOT NULL,balance_after TEXT NOT NULL,payload TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS funding_jobs(id INTEGER PRIMARY KEY,owner TEXT NOT NULL,network TEXT NOT NULL,symbol TEXT NOT NULL,hash TEXT NOT NULL,done INTEGER NOT NULL DEFAULT 0,checked INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL,UNIQUE(owner,network,symbol,hash));
 CREATE TABLE IF NOT EXISTS funding_admin_credits(request_id TEXT PRIMARY KEY,id TEXT NOT NULL UNIQUE,owner TEXT NOT NULL,actor_id TEXT NOT NULL,actor_username TEXT NOT NULL,network TEXT NOT NULL,symbol TEXT NOT NULL,units TEXT NOT NULL,balance_before TEXT NOT NULL,balance_after TEXT NOT NULL,reason TEXT NOT NULL,created_at TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS funding_admin_credit_owner_time ON funding_admin_credits(owner,created_at DESC,id DESC);
 CREATE INDEX IF NOT EXISTS funding_admin_credit_time ON funding_admin_credits(created_at DESC,id DESC);`);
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
 adminAssets():Array<{network:FundingNetwork;symbol:FundingSymbol;decimals:6|18}>{
  return this.db.prepare('SELECT network,symbol,decimals FROM funding_assets ORDER BY network,symbol').all().map(row=>{
   if(!isNetwork(row.network)||!isSymbol(row.symbol)||![6,18].includes(Number(row.decimals)))throw Error('funding_admin_data_invalid');
   return {network:row.network,symbol:row.symbol,decimals:Number(row.decimals) as 6|18};
  });
 }
 adminCredit(owner:string,input:AdminCreditInput,now=Date.now()):{id:string;ownerId:string;actorId:string;actorUsername:string;network:FundingNetwork;symbol:FundingSymbol;units:string;decimals:6|18;balanceBefore:string;balanceAfter:string;reason:string;createdAt:string}{
  if(!/^[A-Za-z0-9_-]{8,100}$/.test(owner)||!/^[A-Za-z0-9_-]{8,100}$/.test(input.actorId)||!input.actorUsername||input.actorUsername.length>64||!isNetwork(input.network)||!isSymbol(input.symbol)||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.requestId)||input.reason!==input.reason.trim()||input.reason.length<1||input.reason.length>500||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(input.reason))throw Error('funding_invalid_credit');
  const createdAt=new Date(now).toISOString();
  return this.transaction(()=>{
   const asset=this.db.prepare('SELECT decimals FROM funding_assets WHERE network=? AND symbol=?').get(input.network,input.symbol);
   if(!asset)throw Error('funding_asset_unavailable');
   const decimals=Number(asset.decimals);if(decimals!==6&&decimals!==18)throw Error('funding_admin_data_invalid');
   const units=parseUnits(input.amount,decimals);
   const prior=this.db.prepare('SELECT * FROM funding_admin_credits WHERE request_id=?').get(input.requestId);
   if(prior){
    if(prior.owner!==owner||prior.actor_id!==input.actorId||prior.actor_username!==input.actorUsername||prior.network!==input.network||prior.symbol!==input.symbol||prior.units!==units||prior.reason!==input.reason)throw Error('funding_credit_conflict');
    return {id:String(prior.id),ownerId:String(prior.owner),actorId:String(prior.actor_id),actorUsername:String(prior.actor_username),network:prior.network as FundingNetwork,symbol:prior.symbol as FundingSymbol,units:String(prior.units),decimals:decimals as 6|18,balanceBefore:String(prior.balance_before),balanceAfter:String(prior.balance_after),reason:String(prior.reason),createdAt:String(prior.created_at)};
   }
   const balanceBefore=this.ledger.balance(owner,input.network,input.symbol).availableUnits;
   if((BigInt(balanceBefore)+BigInt(units)).toString().length>78)throw Error('funding_amount_overflow');
   const id='admin-credit:'+input.requestId;
   this.ledger.move(id,owner,input.network,input.symbol,BigInt(units),0n,0n);
   const balanceAfter=this.ledger.balance(owner,input.network,input.symbol).availableUnits;
   this.db.prepare('INSERT INTO funding_admin_credits VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(input.requestId,id,owner,input.actorId,input.actorUsername,input.network,input.symbol,units,balanceBefore,balanceAfter,input.reason,createdAt);
   return {id,ownerId:owner,actorId:input.actorId,actorUsername:input.actorUsername,network:input.network,symbol:input.symbol,units,decimals:decimals as 6|18,balanceBefore,balanceAfter,reason:input.reason,createdAt};
  });
 }
 adminListCredits(options:AdminCreditPageOptions):{items:Array<{id:string;ownerId:string;actorId:string;actorUsername:string;network:FundingNetwork;symbol:FundingSymbol;units:string;decimals:number;balanceBefore:string;balanceAfter:string;reason:string;createdAt:string}>;hasMore:boolean}{
  const clauses:string[]=[],values:(string|number)[]=[];
  if(options.ownerId){clauses.push('c.owner=?');values.push(options.ownerId);}
  if(options.network){clauses.push('c.network=?');values.push(options.network);}
  if(options.symbol){clauses.push('c.symbol=?');values.push(options.symbol);}
  if(options.from){clauses.push('c.created_at>=?');values.push(options.from);}
  if(options.to){clauses.push('c.created_at<=?');values.push(options.to);}
  if(options.query){clauses.push('(instr(lower(c.id),lower(?))>0 OR instr(lower(c.actor_username),lower(?))>0 OR instr(lower(c.reason),lower(?))>0)');values.push(options.query,options.query,options.query);}
  if(options.cursor){clauses.push('(c.created_at<? OR (c.created_at=? AND c.id<?))');values.push(options.cursor.createdAt,options.cursor.createdAt,options.cursor.id);}
  const rows=this.db.prepare(`SELECT c.*,a.decimals FROM funding_admin_credits c LEFT JOIN funding_assets a ON a.network=c.network AND a.symbol=c.symbol ${clauses.length?'WHERE '+clauses.join(' AND '):''} ORDER BY c.created_at DESC,c.id DESC LIMIT ?`).all(...values,options.limit+1);
  const hasMore=rows.length>options.limit;
  const items=rows.slice(0,options.limit).map(row=>{
   if(row.decimals===null||!isNetwork(row.network)||!isSymbol(row.symbol)||!positiveUnits(String(row.units))||!/^\d{1,78}$/.test(String(row.balance_before))||!/^\d{1,78}$/.test(String(row.balance_after))||typeof row.reason!=='string'||!row.reason||typeof row.actor_username!=='string'||!Number.isFinite(Date.parse(String(row.created_at))))throw Error('funding_admin_data_invalid');
   return {id:String(row.id),ownerId:String(row.owner),actorId:String(row.actor_id),actorUsername:String(row.actor_username),network:row.network,symbol:row.symbol,units:String(row.units),decimals:Number(row.decimals),balanceBefore:String(row.balance_before),balanceAfter:String(row.balance_after),reason:String(row.reason),createdAt:String(row.created_at)};
  });
  return {items,hasMore};
 }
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
 const records:FundingRecord[]=[
  ...this.db.prepare('SELECT payload FROM funding_deposits WHERE owner=?').all(owner).map(r=>({...JSON.parse(String(r.payload)),source:'chain' as const} as FundingRecord)),
  ...this.db.prepare('SELECT id,network,symbol,units,reason,created_at FROM funding_admin_credits WHERE owner=?').all(owner).map(r=>({id:String(r.id),source:'admin' as const,network:r.network as FundingNetwork,symbol:r.symbol as FundingSymbol,units:String(r.units),reason:String(r.reason),createdAt:String(r.created_at)})),
 ].sort((a,b)=>Date.parse(String(b.createdAt))-Date.parse(String(a.createdAt))||String(b.id).localeCompare(String(a.id))).slice(0,50);
 return {assets,records};
 }
 close():void{this.db.close();}
}

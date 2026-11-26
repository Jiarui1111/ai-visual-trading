import {randomUUID,randomInt,randomBytes,createHmac,timingSafeEqual} from 'node:crypto';
import type {FundingStore} from '../funding/store.ts';import {normalizeAddress,positiveUnits,type FundingNetwork,type FundingSymbol} from '../../shared/funding/types.ts';
import type {Withdrawal,WithdrawalQuote,WithdrawalInput,WithdrawalPolicy,WithdrawalState} from '../../shared/withdrawals/types.ts';
export interface AdminWithdrawalPageOptions {ownerId?:string;network?:FundingNetwork;symbol?:FundingSymbol;state?:WithdrawalState;from?:number;to?:number;query?:string;cursor:{createdAt:number;id:string}|null;limit:number;}
export class WithdrawalStore {
 private funding:FundingStore;private secret:Buffer;
 constructor(funding:FundingStore){this.funding=funding;this.secret=randomBytes(32);
 funding.db.exec(`CREATE TABLE IF NOT EXISTS withdrawal_quotes(id TEXT PRIMARY KEY,owner TEXT NOT NULL,payload TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS withdrawals(id TEXT PRIMARY KEY,owner TEXT NOT NULL,key TEXT NOT NULL,quote_id TEXT NOT NULL UNIQUE,state TEXT NOT NULL,payload TEXT NOT NULL,UNIQUE(owner,key));
 CREATE TABLE IF NOT EXISTS withdrawal_challenges(id TEXT PRIMARY KEY,owner TEXT NOT NULL,target TEXT NOT NULL,purpose TEXT NOT NULL,digest TEXT NOT NULL,created INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,used INTEGER NOT NULL DEFAULT 0,active INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS withdrawal_checks(request_id TEXT PRIMARY KEY,checked INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS withdrawal_attempts(request_id TEXT NOT NULL,hash TEXT NOT NULL,log_index INTEGER NOT NULL,actor TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(request_id,hash,log_index));
 CREATE TABLE IF NOT EXISTS withdrawal_observations(id INTEGER PRIMARY KEY,request_id TEXT NOT NULL,hash TEXT NOT NULL,log_index INTEGER NOT NULL,result TEXT NOT NULL,time INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS withdrawal_resolutions(request_id TEXT PRIMARY KEY,proposer TEXT NOT NULL,proof TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS withdrawal_events(id TEXT PRIMARY KEY,withdrawal_id TEXT NOT NULL UNIQUE);
 CREATE TABLE IF NOT EXISTS withdrawal_audit(id INTEGER PRIMARY KEY,request_id TEXT NOT NULL,actor TEXT NOT NULL,action TEXT NOT NULL,reason TEXT NOT NULL,time INTEGER NOT NULL);`);
 }
 private transaction<T>(work:()=>T):T{const db=this.funding.db;db.exec('BEGIN IMMEDIATE');try{const result=work();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}
 cash(owner:string,network:FundingNetwork,symbol:FundingSymbol){return this.funding.ledger.balance(owner,network,symbol);}
 quote(owner:string,input:WithdrawalInput,policy:WithdrawalPolicy,now:number):WithdrawalQuote {
  if(input.network!==policy.network||input.symbol!==policy.symbol||!positiveUnits(input.units)||BigInt(input.units)<BigInt(policy.minUnits)||BigInt(input.units)>BigInt(policy.maxUnits))throw Error('withdrawal_invalid_amount');
  const total=(BigInt(input.units)+BigInt(policy.feeUnits)).toString();if(total.length>78)throw Error('withdrawal_invalid_amount');
  if(BigInt(this.cash(owner,input.network,input.symbol).availableUnits)<BigInt(total))throw Error('withdrawal_insufficient_balance');
  const n=Number(this.funding.db.prepare('SELECT COUNT(*) AS n FROM withdrawal_quotes WHERE owner=? AND created>?').get(owner,now-3600000)!.n);if(n>=30)throw Error('withdrawal_rate_limited');
  const q:WithdrawalQuote={...input,address:normalizeAddress(input.network,input.address),id:randomUUID(),ownerId:owner,contract:policy.contract,decimals:policy.decimals,feeUnits:policy.feeUnits,totalUnits:total,createdAt:now,expiresAt:now+300000,policy:structuredClone(policy)};
  this.funding.db.prepare('INSERT INTO withdrawal_quotes VALUES(?,?,?,?)').run(q.id,owner,JSON.stringify(q),now);return q;
 }
 getQuote(owner:string,id:string,now:number):WithdrawalQuote {const row=this.funding.db.prepare('SELECT payload FROM withdrawal_quotes WHERE id=? AND owner=?').get(id,owner);if(!row)throw Error('withdrawal_not_found');const q=JSON.parse(String(row.payload)) as WithdrawalQuote;if(q.expiresAt<=now||q.createdAt>now)throw Error('withdrawal_quote_expired');return q;}
 private digest(id:string,code:string){return createHmac('sha256',this.secret).update(id+':'+code).digest('hex');}
 challenge(owner:string,target:string,purpose:'withdrawal'|'admin',now:number){return this.transaction(()=>{
  if(purpose==='withdrawal')this.getQuote(owner,target,now);
  const recent=this.funding.db.prepare('SELECT COUNT(*) AS n,MAX(created) AS latest FROM withdrawal_challenges WHERE owner=? AND purpose=? AND created>?').get(owner,purpose,now-3600000)!;
  if(Number(recent.n)>=5||recent.latest!==null&&now-Number(recent.latest)<60000)throw Error('withdrawal_rate_limited');
  this.funding.db.prepare('UPDATE withdrawal_challenges SET used=1 WHERE owner=? AND purpose=?').run(owner,purpose);
  const id=randomUUID(),code=String(randomInt(100000,1000000));this.funding.db.prepare('INSERT INTO withdrawal_challenges(id,owner,target,purpose,digest,created) VALUES(?,?,?,?,?,?)').run(id,owner,target,purpose,this.digest(id,code),now);return {id,code,expiresAt:now+300000};
 });}
 activateChallenge(id:string):void{this.funding.db.prepare('UPDATE withdrawal_challenges SET active=1 WHERE id=? AND used=0').run(id);}
 invalidateChallenge(id:string):void{this.funding.db.prepare('UPDATE withdrawal_challenges SET used=1 WHERE id=?').run(id);}
 private authorization(owner:string,target:string,purpose:string,id:string,code:string,now:number):boolean{
  const row=this.funding.db.prepare('SELECT * FROM withdrawal_challenges WHERE id=? AND owner=? AND target=? AND purpose=?').get(id,owner,target,purpose);
  if(!row||row.used||!row.active||Number(row.attempts)>=5||now<Number(row.created)||now-Number(row.created)>=300000||!/^\d{6}$/.test(code))return false;
  const a=Buffer.from(String(row.digest),'hex'),b=Buffer.from(this.digest(id,code),'hex');return a.length===b.length&&timingSafeEqual(a,b);
 }
 private verify(owner:string,target:string,purpose:string,id:string,code:string,now:number):void {
  // Failed-attempt writes occur before the business transaction so a rollback cannot undo lockout.
  if(!this.authorization(owner,target,purpose,id,code,now)){this.funding.db.prepare('UPDATE withdrawal_challenges SET attempts=attempts+1 WHERE id=? AND owner=?').run(id,owner);throw Error('withdrawal_invalid_code');}
 }
 consumeAdmin(owner:string,id:string,code:string,now:number):void {this.verify(owner,'admin','admin',id,code,now);this.transaction(()=>{if(!this.authorization(owner,'admin','admin',id,code,now))throw Error('withdrawal_invalid_code');this.invalidateChallenge(id);});}
 create(owner:string,quoteId:string,key:string,now:number):Withdrawal;
 create(owner:string,quoteId:string,key:string,_legacyChallengeId:string,_legacyCode:string,now:number):Withdrawal;
 create(owner:string,quoteId:string,key:string,nowOrChallenge:number|string,_legacyCode?:string,legacyNow?:number):Withdrawal {
  const now=typeof nowOrChallenge==='number'?nowOrChallenge:legacyNow!;
  if(!/^[a-zA-Z0-9_-]{12,100}$/.test(key))throw Error('withdrawal_invalid_request');
  const prior=this.funding.db.prepare('SELECT payload FROM withdrawals WHERE owner=? AND key=?').get(owner,key);
  if(prior){const row=JSON.parse(String(prior.payload)) as Withdrawal;if(row.quote.id!==quoteId)throw Error('withdrawal_conflict');return row;}
  const quote=this.getQuote(owner,quoteId,now);
  return this.transaction(()=>{
   const row:Withdrawal={id:randomUUID(),ownerId:owner,quote,state:'pending_review',createdAt:now,updatedAt:now,claimedBy:null,baseline:null,transactionHash:null,logIndex:null,reason:''};
   this.funding.db.prepare('INSERT INTO withdrawals VALUES(?,?,?,?,?,?)').run(row.id,owner,key,quote.id,row.state,JSON.stringify(row));
   this.funding.ledger.move('freeze:'+row.id,owner,quote.network,quote.symbol,-BigInt(quote.totalUnits),BigInt(quote.totalUnits),0n);this.audit(row.id,owner,'submit','',now);return row;
  });
 }
 retry(owner:string,key:string,quoteId:string):Withdrawal|null{const r=this.funding.db.prepare('SELECT payload FROM withdrawals WHERE owner=? AND key=?').get(owner,key);if(!r)return null;const row=JSON.parse(String(r.payload)) as Withdrawal;if(row.quote.id!==quoteId)throw Error('withdrawal_conflict');return row;}
 get(owner:string,id:string):Withdrawal{const row=this.funding.db.prepare('SELECT payload FROM withdrawals WHERE id=? AND owner=?').get(id,owner);if(!row)throw Error('withdrawal_not_found');return JSON.parse(String(row.payload));}
 private byId(id:string):Withdrawal{const r=this.funding.db.prepare('SELECT payload FROM withdrawals WHERE id=?').get(id);if(!r)throw Error('withdrawal_not_found');return JSON.parse(String(r.payload));}
 list(owner:string):Withdrawal[]{return this.funding.db.prepare('SELECT payload FROM withdrawals WHERE owner=? ORDER BY rowid DESC LIMIT 50').all(owner).map(r=>JSON.parse(String(r.payload)));}
 queue(offset=0):Withdrawal[]{return this.funding.db.prepare("SELECT id FROM withdrawals WHERE state NOT IN ('completed','cancelled','rejected') ORDER BY rowid LIMIT 100 OFFSET ?").all(offset).map(r=>this.adminGet(String(r.id)));}
 adminList(options:AdminWithdrawalPageOptions):{items:Withdrawal[];hasMore:boolean}{
  const clauses:string[]=[],values:(string|number)[]=[];
  if(options.ownerId){clauses.push('owner=?');values.push(options.ownerId);}
  if(options.network){clauses.push("json_extract(payload,'$.quote.network')=?");values.push(options.network);}
  if(options.symbol){clauses.push("json_extract(payload,'$.quote.symbol')=?");values.push(options.symbol);}
  if(options.state){clauses.push('state=?');values.push(options.state);}
  if(options.from!==undefined){clauses.push("json_extract(payload,'$.createdAt')>=?");values.push(options.from);}
  if(options.to!==undefined){clauses.push("json_extract(payload,'$.createdAt')<=?");values.push(options.to);}
  if(options.query){clauses.push("(instr(lower(id),lower(?))>0 OR instr(lower(json_extract(payload,'$.transactionHash')),lower(?))>0)");values.push(options.query,options.query);}
  if(options.cursor){clauses.push("(json_extract(payload,'$.createdAt')<? OR (json_extract(payload,'$.createdAt')=? AND id<?))");values.push(options.cursor.createdAt,options.cursor.createdAt,options.cursor.id);}
  const rows=this.funding.db.prepare(`SELECT id FROM withdrawals ${clauses.length?'WHERE '+clauses.join(' AND '):''} ORDER BY json_extract(payload,'$.createdAt') DESC,id DESC LIMIT ?`).all(...values,options.limit+1);
  const hasMore=rows.length>options.limit;
  return {items:rows.slice(0,options.limit).map(row=>this.byId(String(row.id))),hasMore};
 }
 adminAudit(id:string):Array<{actor:string;action:string;reason:string;time:number}>{
  return this.funding.db.prepare('SELECT actor,action,reason,time FROM withdrawal_audit WHERE request_id=? ORDER BY time,id LIMIT 200').all(id).map(row=>({actor:String(row.actor),action:String(row.action),reason:String(row.reason),time:Number(row.time)}));
 }
 adminGet(id:string):Withdrawal{const row=this.byId(id);row.attempts=this.funding.db.prepare('SELECT * FROM withdrawal_attempts WHERE request_id=? ORDER BY created DESC,rowid DESC LIMIT 100').all(id).reverse().map(a=>({hash:String(a.hash),index:Number(a.log_index),actor:String(a.actor),createdAt:Number(a.created),observations:this.funding.db.prepare('SELECT result,time FROM withdrawal_observations WHERE request_id=? AND hash=? AND log_index=? ORDER BY id DESC LIMIT 50').all(id,a.hash!,a.log_index!).reverse().map(o=>({result:String(o.result),time:Number(o.time)}))}));return row;}
 confirming():Withdrawal[]{return this.funding.db.prepare("SELECT w.payload FROM withdrawals w LEFT JOIN withdrawal_checks c ON c.request_id=w.id WHERE w.state='confirming' ORDER BY COALESCE(c.checked,0),w.rowid LIMIT 20").all().map(r=>JSON.parse(String(r.payload)));}
 checked(id:string,now:number):void{this.funding.db.prepare('INSERT INTO withdrawal_checks VALUES(?,?) ON CONFLICT(request_id) DO UPDATE SET checked=excluded.checked').run(id,now);}
 private observation(row:Withdrawal,result:string,now:number){if(row.transactionHash!==null&&row.logIndex!==null)this.funding.db.prepare('INSERT INTO withdrawal_observations(request_id,hash,log_index,result,time) VALUES(?,?,?,?,?)').run(row.id,row.transactionHash,row.logIndex,result,now);}

 private audit(id:string,actor:string,action:string,reason:string,now:number){this.funding.db.prepare('INSERT INTO withdrawal_audit(request_id,actor,action,reason,time) VALUES(?,?,?,?,?)').run(id,actor,action,reason,now);}
 private save(row:Withdrawal,actor:string,action:string,reason:string,now:number):Withdrawal{row.updatedAt=now;row.reason=reason;this.funding.db.prepare('UPDATE withdrawals SET state=?,payload=? WHERE id=?').run(row.state,JSON.stringify(row),row.id);this.audit(row.id,actor,action,reason,now);return row;}
 private release(row:Withdrawal){const q=row.quote;this.funding.ledger.move('release:'+row.id,row.ownerId,q.network,q.symbol,BigInt(q.totalUnits),-BigInt(q.totalUnits),0n);}
 cancel(owner:string,id:string,now:number):Withdrawal{return this.transaction(()=>{const row=this.get(owner,id);if(row.state==='cancelled')return row;if(!['pending_review','approved'].includes(row.state))throw Error('withdrawal_state_conflict');this.release(row);row.state='cancelled';return this.save(row,owner,'cancel','',now);});}
 review(actor:string,id:string,approve:boolean,reason:string,now:number):Withdrawal{return this.transaction(()=>{if(!reason.trim()||reason.length>500)throw Error('withdrawal_reason_required');const row=this.byId(id);if(approve&&row.state==='approved'||!approve&&row.state==='rejected')return row;if(!['pending_review','approved'].includes(row.state))throw Error('withdrawal_state_conflict');if(!approve)this.release(row);row.state=approve?'approved':'rejected';return this.save(row,actor,'review',reason,now);});}
 markPaid(actor:string,id:string,reference:string,note:string,now:number):Withdrawal{return this.transaction(()=>{
  if(!reference.trim())throw Error('withdrawal_reference_required');
  if(reference.length>160||/[\u0000-\u001f\u007f]/.test(reference)||note.length>500)throw Error('withdrawal_invalid_request');
  const row=this.byId(id);
  if(row.state==='completed'&&row.payoutReference!==undefined&&row.payoutReference===reference)return row;
  if(!['approved','sending','confirming','needs_attention'].includes(row.state))throw Error('withdrawal_state_conflict');
  const q=row.quote;
  this.funding.ledger.move('spend:'+row.id,row.ownerId,q.network,q.symbol,0n,-BigInt(q.totalUnits),BigInt(q.totalUnits));
  row.state='completed';row.payoutReference=reference;
  return this.save(row,actor,'manual_paid',note,now);
 });}
 reject(actor:string,id:string,reason:string,now:number):Withdrawal{return this.transaction(()=>{
  if(!reason.trim()||reason.length>500)throw Error('withdrawal_reason_required');
  const row=this.byId(id);if(row.state==='rejected')return row;
  if(!['pending_review','approved'].includes(row.state))throw Error('withdrawal_state_conflict');
  this.release(row);row.state='rejected';return this.save(row,actor,'manual_reject',reason,now);
 });}
 claim(actor:string,id:string,baseline:number,now:number):Withdrawal{return this.transaction(()=>{const row=this.byId(id);if(row.state==='sending'&&row.claimedBy===actor)return row;if(row.state!=='approved'||!Number.isSafeInteger(baseline)||baseline<0)throw Error('withdrawal_state_conflict');row.state='sending';row.claimedBy=actor;row.baseline=baseline;return this.save(row,actor,'claim','',now);});}
 register(actor:string,id:string,hash:string,index:number,now:number):Withdrawal{return this.transaction(()=>{const row=this.byId(id);if(!/^0x[0-9a-f]{64}$/i.test(hash)||!Number.isSafeInteger(index)||index<0||index>100000||row.claimedBy!==actor)throw Error('withdrawal_invalid_request');if(row.state==='confirming'&&row.transactionHash===hash.toLowerCase()&&row.logIndex===index)return row;if(!['sending','needs_attention'].includes(row.state))throw Error('withdrawal_state_conflict');this.funding.db.prepare('DELETE FROM withdrawal_resolutions WHERE request_id=?').run(id);this.funding.db.prepare('INSERT OR IGNORE INTO withdrawal_attempts VALUES(?,?,?,?,?)').run(id,hash.toLowerCase(),index,actor,now);row.state='confirming';row.transactionHash=hash.toLowerCase();row.logIndex=index;return this.save(row,actor,'register','',now);});}
 attention(id:string,reason:string,now:number):void{this.transaction(()=>{const row=this.byId(id);if(row.state==='confirming'){this.observation(row,reason,now);row.state='needs_attention';this.save(row,'system','attention',reason,now);}});}
 resolve(actor:string,id:string,proof:string,reason:string,now:number):Withdrawal{return this.transaction(()=>{const row=this.byId(id);if(row.state!=='needs_attention'||!row.transactionHash||!proof.startsWith(row.transactionHash+':')||!reason.trim()||reason.length>500)throw Error('withdrawal_state_conflict');const prior=this.funding.db.prepare('SELECT proposer,proof FROM withdrawal_resolutions WHERE request_id=?').get(id);
 if(!prior){this.funding.db.prepare('INSERT INTO withdrawal_resolutions VALUES(?,?,?)').run(id,actor,proof);return this.save(row,actor,'resolve_proposal',reason,now);}
 if(prior.proposer===actor||prior.proof!==proof)throw Error('withdrawal_second_approval_required');this.release(row);row.state='rejected';return this.save(row,actor,'resolve_confirmed',reason,now);});}
 complete(id:string,eventId:string,now:number):void{this.transaction(()=>{const row=this.byId(id);if(row.state==='completed'){const prior=this.funding.db.prepare('SELECT id FROM withdrawal_events WHERE withdrawal_id=?').get(id);if(prior?.id!==eventId)throw Error('withdrawal_event_conflict');return;}if(row.state!=='confirming')throw Error('withdrawal_state_conflict');this.funding.db.prepare('INSERT INTO withdrawal_events VALUES(?,?)').run(eventId,id);const q=row.quote;this.funding.ledger.move('spend:'+row.id,row.ownerId,q.network,q.symbol,0n,-BigInt(q.totalUnits),BigInt(q.totalUnits));this.observation(row,'confirmed',now);row.state='completed';this.save(row,'system','complete','',now);});}
}

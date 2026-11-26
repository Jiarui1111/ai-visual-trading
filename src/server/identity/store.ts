import {DatabaseSync} from 'node:sqlite';
import {randomBytes,randomInt,randomUUID,createHmac,createHash,timingSafeEqual} from 'node:crypto';
import {mkdirSync,chmodSync} from 'node:fs';
import {dirname} from 'node:path';
import {AccountError,type AccountUser,type AuthenticationPurpose} from '../../shared/account.ts';
import {GoogleFlowStore} from './googleFlow.ts';
export function normalizeEmail(value:unknown):string {
 if(typeof value!=='string')throw new AccountError('invalid_email');
 const email=value.trim().toLowerCase();
 if(email.length>254||! /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/.test(email))throw new AccountError('invalid_email');
 return email;
}
const digest=(token:string)=>createHash('sha256').update(token).digest('hex');
export interface AdminUserPageOptions {query:string;from:number|null;to:number|null;cursor:{createdAt:number;id:string}|null;limit:number;}
export class IdentityStore {
 readonly googleFlows:GoogleFlowStore;
 private db:DatabaseSync;private secret:string;
 constructor(path:string,secret:string){
  if(!/^[a-f0-9]{64}$/.test(secret))throw new AccountError('invalid_identity_secret');this.secret=secret;
  if(path!==':memory:')mkdirSync(dirname(path),{recursive:true,mode:0o700});
  this.db=new DatabaseSync(path);
  try{
   if(path!==':memory:')chmodSync(path,0o600);
   this.db.exec(`PRAGMA busy_timeout=2000; PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS identity_users(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS identity_challenges(id TEXT PRIMARY KEY,email TEXT NOT NULL,digest TEXT NOT NULL,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,used INTEGER NOT NULL DEFAULT 0,requester TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS challenge_email_time ON identity_challenges(email,created_at);
    CREATE INDEX IF NOT EXISTS challenge_requester_time ON identity_challenges(requester,created_at);
    CREATE TABLE IF NOT EXISTS identity_sessions(digest TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES identity_users(id),created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL);`);
   const columns=this.db.prepare('PRAGMA table_info(identity_challenges)').all();
   if(!columns.some(c=>c.name==='purpose'))this.transaction(()=>{
    this.db.exec("ALTER TABLE identity_challenges ADD COLUMN purpose TEXT NOT NULL DEFAULT 'register'");
    this.db.exec('UPDATE identity_challenges SET used=1');
   });
   if(!this.db.prepare('PRAGMA table_info(identity_sessions)').all().some(c=>c.name==='auth_provider'))this.db.exec("ALTER TABLE identity_sessions ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'email'");
   this.db.exec(`CREATE TABLE IF NOT EXISTS identity_providers(provider TEXT NOT NULL,subject TEXT NOT NULL,user_id TEXT NOT NULL REFERENCES identity_users(id),PRIMARY KEY(provider,subject),UNIQUE(provider,user_id));`);
   this.googleFlows=new GoogleFlowStore(this.db,secret);
  }catch(error){this.db.close();throw error;}
 }
 private transaction<T>(work:()=>T):T {this.db.exec('BEGIN IMMEDIATE');try{const r=work();this.db.exec('COMMIT');return r;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 private codeDigest(id:string,email:string,code:string,purpose:AuthenticationPurpose){return createHmac('sha256',this.secret).update(`${id}:${email}:${purpose}:${code}`).digest('hex');}
 requestChallenge(value:unknown,requester:string,now:number,purpose:AuthenticationPurpose='register'){
  if(purpose!=='login'&&purpose!=='register')throw new AccountError('invalid_request');
  const email=normalizeEmail(value);
  return this.transaction(()=>{
   this.db.prepare('DELETE FROM identity_challenges WHERE created_at<?').run(now-86400000);
   const emailRate=this.db.prepare('SELECT COUNT(*) AS n,MAX(created_at) AS last FROM identity_challenges WHERE email=? AND created_at>?').get(email,now-3600000)!;
   const ipRate=this.db.prepare('SELECT COUNT(*) AS n FROM identity_challenges WHERE requester=? AND created_at>?').get(digest(requester),now-3600000)!;
   if(Number(emailRate.n)>=5||emailRate.last!==null&&now-Number(emailRate.last)<60000||Number(ipRate.n)>=30)throw new AccountError('rate_limited',429);
   const id=randomUUID(),code=String(randomInt(1000000)).padStart(6,'0'),expiresAt=now+300000;
   this.db.prepare('UPDATE identity_challenges SET used=1 WHERE email=?').run(email);
   this.db.prepare('INSERT INTO identity_challenges(id,email,digest,created_at,expires_at,requester,purpose) VALUES(?,?,?,?,?,?,?)').run(id,email,this.codeDigest(id,email,code,purpose),now,expiresAt,digest(requester),purpose);
   return {id,email,code,expiresAt,purpose};
  });
 }
 invalidateChallenge(id:string){this.db.prepare('UPDATE identity_challenges SET used=1 WHERE id=?').run(id);}
 verify(id:string,value:unknown,code:string,now:number,expectedPurpose?:AuthenticationPurpose):{user:AccountUser;token:string} {
  const email=normalizeEmail(value);
  const result=this.transaction<{user:AccountUser;token:string}|{error:'account_not_found'|'account_exists'}|null>(()=>{
   const row=this.db.prepare('SELECT * FROM identity_challenges WHERE id=? AND email=?').get(id,email);
   if(!row||expectedPurpose!==undefined&&row.purpose!==expectedPurpose||row.used||Number(row.expires_at)<=now||Number(row.created_at)>now||Number(row.attempts)>=5)return null;
   this.db.prepare('UPDATE identity_challenges SET attempts=attempts+1 WHERE id=?').run(id);
   const expected=Buffer.from(String(row.digest),'hex'),actual=Buffer.from(this.codeDigest(id,email,code,row.purpose as AuthenticationPurpose),'hex');
   if(!timingSafeEqual(expected,actual))return null;
   this.db.prepare('UPDATE identity_challenges SET used=1 WHERE id=?').run(id);
   const existing=this.db.prepare('SELECT id FROM identity_users WHERE email=?').get(email);
   if(row.purpose==='login'&&!existing)return {error:'account_not_found'} as const;
   if(row.purpose==='register'&&existing)return {error:'account_exists'} as const;
   if(row.purpose==='register')this.db.prepare('INSERT INTO identity_users(id,email,created_at) VALUES(?,?,?)').run(randomUUID(),email,now);
   const user=this.db.prepare('SELECT * FROM identity_users WHERE email=?').get(email)!;
   const token=this.createSession(String(user.id),now,'email');
   return {user:{id:String(user.id),email,createdAt:new Date(Number(user.created_at)).toISOString()},token};
  });
  if(!result)throw new AccountError('invalid_code',401);if('error'in result)throw new AccountError(result.error,409);return result;
 }
 private createSession(userId:string,now:number,provider:'email'|'google'):string {
  const token=randomBytes(32).toString('hex');
  this.db.prepare('DELETE FROM identity_sessions WHERE expires_at<=?').run(now);
  this.db.prepare('INSERT INTO identity_sessions(digest,user_id,created_at,expires_at,auth_provider) VALUES(?,?,?,?,?)').run(digest(token),userId,now,now+7*86400000,provider);
  return token;
 }
 googleIdentity(subject:string,value:unknown,purpose:AuthenticationPurpose,now:number):{user:AccountUser;token:string}{
  if(typeof subject!=='string'||!subject||subject.length>255||!['login','register'].includes(purpose))throw new AccountError('invalid_google_identity');
  const email=normalizeEmail(value);
  return this.transaction(()=>{
   const existing=this.db.prepare("SELECT u.* FROM identity_providers p JOIN identity_users u ON u.id=p.user_id WHERE p.provider='google' AND p.subject=?").get(subject);
   if(purpose==='login'&&!existing)throw new AccountError('google_account_not_found',409);
   if(purpose==='register'&&existing)throw new AccountError('account_exists',409);
   let row=existing;
   if(!row){
    if(this.db.prepare('SELECT id FROM identity_users WHERE email=?').get(email))throw new AccountError('google_email_conflict',409);
    const id=randomUUID();this.db.prepare('INSERT INTO identity_users(id,email,created_at) VALUES(?,?,?)').run(id,email,now);
    this.db.prepare("INSERT INTO identity_providers(provider,subject,user_id) VALUES('google',?,?)").run(subject,id);
    row={id,email,created_at:now};
   }
   const token=this.createSession(String(row.id),now,'google');
   return {user:{id:String(row.id),email:String(row.email),createdAt:new Date(Number(row.created_at)).toISOString(),authProvider:'google'},token};
  });
 }
 authenticate(token:string,now:number):AccountUser|null {
  if(!/^[a-f0-9]{64}$/.test(token))return null;
  const row=this.db.prepare('SELECT u.*,s.auth_provider FROM identity_sessions s JOIN identity_users u ON u.id=s.user_id WHERE s.digest=? AND s.expires_at>? AND s.created_at<=?').get(digest(token),now,now);
  return row?{id:String(row.id),email:String(row.email),createdAt:new Date(Number(row.created_at)).toISOString(),...(row.auth_provider==='google'?{authProvider:'google' as const}:{})}:null;
 }
 adminUserById(id:string):AccountUser|null {
  if(!/^[A-Za-z0-9_-]{8,100}$/.test(id))return null;
  const row=this.db.prepare('SELECT id,email,created_at FROM identity_users WHERE id=?').get(id);
  return row?{id:String(row.id),email:String(row.email),createdAt:new Date(Number(row.created_at)).toISOString()}:null;
 }
 adminUserByEmail(email:string):AccountUser|null {
  let normalized:string;try{normalized=normalizeEmail(email);}catch{return null;}
  const row=this.db.prepare('SELECT id,email,created_at FROM identity_users WHERE email=?').get(normalized);
  return row?{id:String(row.id),email:String(row.email),createdAt:new Date(Number(row.created_at)).toISOString()}:null;
 }
 adminUsersByIds(ids:string[]):AccountUser[]{
  if(!ids.length)return [];
  if(ids.length>100)throw new AccountError('invalid_request');
  const valid=ids.filter(id=>/^[A-Za-z0-9_-]{8,100}$/.test(id));if(valid.length!==ids.length)return [];
  return this.db.prepare(`SELECT id,email,created_at FROM identity_users WHERE id IN (${valid.map(()=>'?').join(',')})`).all(...valid)
   .map(row=>({id:String(row.id),email:String(row.email),createdAt:new Date(Number(row.created_at)).toISOString()}));
 }
 adminListUsers(options:AdminUserPageOptions):{items:Array<{id:string;email:string;registeredAt:string}>;hasMore:boolean}{
  const clauses:string[]=[],values:(string|number)[]=[];
  if(options.query){clauses.push('instr(lower(email),lower(?))>0');values.push(options.query);}
  if(options.from!==null){clauses.push('created_at>=?');values.push(options.from);}
  if(options.to!==null){clauses.push('created_at<=?');values.push(options.to);}
  if(options.cursor){clauses.push('(created_at<? OR (created_at=? AND id<?))');values.push(options.cursor.createdAt,options.cursor.createdAt,options.cursor.id);}
  const rows=this.db.prepare(`SELECT id,email,created_at FROM identity_users ${clauses.length?'WHERE '+clauses.join(' AND '):''} ORDER BY created_at DESC,id DESC LIMIT ?`).all(...values,options.limit+1);
  const hasMore=rows.length>options.limit;
  return {items:rows.slice(0,options.limit).map(row=>({id:String(row.id),email:String(row.email),registeredAt:new Date(Number(row.created_at)).toISOString()})),hasMore};
 }
 logout(token:string):void {this.db.prepare('DELETE FROM identity_sessions WHERE digest=?').run(digest(token));}
 close():void {this.db.close();}
}

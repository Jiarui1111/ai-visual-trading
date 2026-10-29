import {DatabaseSync} from 'node:sqlite';
import {randomBytes,randomInt,randomUUID,createHmac,createHash,timingSafeEqual} from 'node:crypto';
import {mkdirSync,chmodSync} from 'node:fs';
import {dirname} from 'node:path';
import {AccountError,type AccountUser} from '../../shared/account.ts';
export function normalizeEmail(value:unknown):string {
 if(typeof value!=='string')throw new AccountError('invalid_email');
 const email=value.trim().toLowerCase();
 if(email.length>254||! /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/.test(email))throw new AccountError('invalid_email');
 return email;
}
const digest=(token:string)=>createHash('sha256').update(token).digest('hex');
export class IdentityStore {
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
  }catch(error){this.db.close();throw error;}
 }
 private transaction<T>(work:()=>T):T {this.db.exec('BEGIN IMMEDIATE');try{const r=work();this.db.exec('COMMIT');return r;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 private codeDigest(id:string,email:string,code:string){return createHmac('sha256',this.secret).update(`${id}:${email}:${code}`).digest('hex');}
 requestChallenge(value:unknown,requester:string,now:number){
  const email=normalizeEmail(value);
  return this.transaction(()=>{
   this.db.prepare('DELETE FROM identity_challenges WHERE created_at<?').run(now-86400000);
   const emailRate=this.db.prepare('SELECT COUNT(*) AS n,MAX(created_at) AS last FROM identity_challenges WHERE email=? AND created_at>?').get(email,now-3600000)!;
   const ipRate=this.db.prepare('SELECT COUNT(*) AS n FROM identity_challenges WHERE requester=? AND created_at>?').get(digest(requester),now-3600000)!;
   if(Number(emailRate.n)>=5||emailRate.last!==null&&now-Number(emailRate.last)<60000||Number(ipRate.n)>=30)throw new AccountError('rate_limited',429);
   const id=randomUUID(),code=String(randomInt(1000000)).padStart(6,'0'),expiresAt=now+300000;
   this.db.prepare('UPDATE identity_challenges SET used=1 WHERE email=?').run(email);
   this.db.prepare('INSERT INTO identity_challenges(id,email,digest,created_at,expires_at,requester) VALUES(?,?,?,?,?,?)').run(id,email,this.codeDigest(id,email,code),now,expiresAt,digest(requester));
   return {id,email,code,expiresAt};
  });
 }
 invalidateChallenge(id:string){this.db.prepare('UPDATE identity_challenges SET used=1 WHERE id=?').run(id);}
 verify(id:string,value:unknown,code:string,now:number):{user:AccountUser;token:string} {
  const email=normalizeEmail(value);
  const result=this.transaction(()=>{
   const row=this.db.prepare('SELECT * FROM identity_challenges WHERE id=? AND email=?').get(id,email);
   if(!row||row.used||Number(row.expires_at)<=now||Number(row.created_at)>now||Number(row.attempts)>=5)return null;
   this.db.prepare('UPDATE identity_challenges SET attempts=attempts+1 WHERE id=?').run(id);
   const expected=Buffer.from(String(row.digest),'hex'),actual=Buffer.from(this.codeDigest(id,email,code),'hex');
   if(!timingSafeEqual(expected,actual))return null;
   this.db.prepare('UPDATE identity_challenges SET used=1 WHERE id=?').run(id);
   this.db.prepare('INSERT OR IGNORE INTO identity_users(id,email,created_at) VALUES(?,?,?)').run(randomUUID(),email,now);
   const user=this.db.prepare('SELECT * FROM identity_users WHERE email=?').get(email)!;
   const token=randomBytes(32).toString('hex');
   this.db.prepare('DELETE FROM identity_sessions WHERE expires_at<=?').run(now);
   this.db.prepare('INSERT INTO identity_sessions(digest,user_id,created_at,expires_at) VALUES(?,?,?,?)').run(digest(token),user.id!,now,now+7*86400000);
   return {user:{id:String(user.id),email,createdAt:new Date(Number(user.created_at)).toISOString()},token};
  });
  if(!result)throw new AccountError('invalid_code',401);return result;
 }
 authenticate(token:string,now:number):AccountUser|null {
  if(!/^[a-f0-9]{64}$/.test(token))return null;
  const row=this.db.prepare('SELECT u.* FROM identity_sessions s JOIN identity_users u ON u.id=s.user_id WHERE s.digest=? AND s.expires_at>? AND s.created_at<=?').get(digest(token),now,now);
  return row?{id:String(row.id),email:String(row.email),createdAt:new Date(Number(row.created_at)).toISOString()}:null;
 }
 logout(token:string):void {this.db.prepare('DELETE FROM identity_sessions WHERE digest=?').run(digest(token));}
 close():void {this.db.close();}
}

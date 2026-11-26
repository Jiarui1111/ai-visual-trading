import {DatabaseSync} from 'node:sqlite';
import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {chmodSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';

export interface AdminSession {
  username:string;
  withdrawalActorId:string;
  expiresAt:number;
}

const tokenDigest=(token:string)=>createHash('sha256').update(token).digest('hex');

export class AdminStore {
  private db:DatabaseSync;
  private secret:Buffer;

  constructor(path:string,secret:string){
    if(!/^[a-f0-9]{64}$/i.test(secret))throw new Error('admin_store_secret_invalid');
    this.secret=Buffer.from(secret,'hex');
    if(path!==':memory:')mkdirSync(dirname(path),{recursive:true,mode:0o700});
    this.db=new DatabaseSync(path);
    try{
      if(path!==':memory:')chmodSync(path,0o600);
      this.db.exec(`PRAGMA busy_timeout=2000; PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS admin_sessions(token_digest TEXT PRIMARY KEY,username TEXT NOT NULL,actor_id TEXT NOT NULL,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,revoked_at INTEGER,csrf_digest TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS admin_sessions_expiry ON admin_sessions(expires_at);
        CREATE TABLE IF NOT EXISTS admin_login_attempts(id INTEGER PRIMARY KEY,username_key TEXT NOT NULL,requester_key TEXT NOT NULL,created_at INTEGER NOT NULL,success INTEGER NOT NULL DEFAULT 0);
        CREATE INDEX IF NOT EXISTS admin_attempt_username ON admin_login_attempts(username_key,created_at);
        CREATE INDEX IF NOT EXISTS admin_attempt_requester ON admin_login_attempts(requester_key,created_at);
        CREATE TABLE IF NOT EXISTS admin_audit(id INTEGER PRIMARY KEY,actor TEXT,action TEXT NOT NULL,created_at INTEGER NOT NULL);`);
    }catch(error){this.db.close();throw error;}
  }

  private transaction<T>(work:()=>T):T{
    this.db.exec('BEGIN IMMEDIATE');
    try{const result=work();this.db.exec('COMMIT');return result;}
    catch(error){this.db.exec('ROLLBACK');throw error;}
  }

  private key(value:string):string{return createHmac('sha256',this.secret).update(value).digest('hex');}
  private audit(actor:string|null,action:string,now:number):void{this.db.prepare('INSERT INTO admin_audit(actor,action,created_at) VALUES(?,?,?)').run(actor,action,now);}

  rateLimited(username:string,requester:string,now:number):boolean{
    const since=now-3600000;
    this.db.prepare('DELETE FROM admin_login_attempts WHERE created_at<?').run(now-86400000);
    const byName=Number(this.db.prepare('SELECT COUNT(*) AS n FROM admin_login_attempts WHERE username_key=? AND created_at>? AND success=0').get(this.key(username),since)!.n);
    const byRequester=Number(this.db.prepare('SELECT COUNT(*) AS n FROM admin_login_attempts WHERE requester_key=? AND created_at>? AND success=0').get(this.key(requester),since)!.n);
    return byName>=10||byRequester>=40;
  }

  recordLoginFailure(username:string,requester:string,now:number):void{
    this.transaction(()=>{
      this.db.prepare('INSERT INTO admin_login_attempts(username_key,requester_key,created_at,success) VALUES(?,?,?,0)').run(this.key(username),this.key(requester),now);
      this.audit(null,'login_failed',now);
    });
  }

  createSession(username:string,withdrawalActorId:string,now:number,lifetimeMs:number):{token:string;csrfToken:string;session:AdminSession}{
    const token=randomBytes(32).toString('base64url'),csrfToken=randomBytes(32).toString('base64url'),expiresAt=now+lifetimeMs;
    this.transaction(()=>{
      this.db.prepare('DELETE FROM admin_sessions WHERE expires_at<=? OR revoked_at IS NOT NULL').run(now);
      this.db.prepare('DELETE FROM admin_login_attempts WHERE username_key=? AND success=0').run(this.key(username.toLowerCase()));
      this.db.prepare('INSERT INTO admin_sessions(token_digest,username,actor_id,created_at,expires_at,csrf_digest) VALUES(?,?,?,?,?,?)').run(tokenDigest(token),username,withdrawalActorId,now,expiresAt,tokenDigest(csrfToken));
      this.audit(username,'login_succeeded',now);
    });
    return {token,csrfToken,session:{username,withdrawalActorId,expiresAt}};
  }

  session(token:string,now:number):AdminSession|null{
    if(!/^[A-Za-z0-9_-]{40,50}$/.test(token))return null;
    const row=this.db.prepare('SELECT username,actor_id,expires_at FROM admin_sessions WHERE token_digest=? AND revoked_at IS NULL AND expires_at>? AND created_at<=?').get(tokenDigest(token),now,now);
    return row?{username:String(row.username),withdrawalActorId:String(row.actor_id),expiresAt:Number(row.expires_at)}:null;
  }

  rotateCsrf(token:string,now:number):string|null{
    if(!this.session(token,now))return null;
    const csrfToken=randomBytes(32).toString('base64url');
    const result=this.db.prepare('UPDATE admin_sessions SET csrf_digest=? WHERE token_digest=? AND revoked_at IS NULL AND expires_at>?').run(tokenDigest(csrfToken),tokenDigest(token),now);
    return Number(result.changes)===1?csrfToken:null;
  }

  verifyCsrf(token:string,csrfToken:string,now:number):boolean{
    if(!/^[A-Za-z0-9_-]{40,50}$/.test(csrfToken)||!this.session(token,now))return false;
    const row=this.db.prepare('SELECT csrf_digest FROM admin_sessions WHERE token_digest=? AND revoked_at IS NULL AND expires_at>?').get(tokenDigest(token),now);
    if(!row)return false;
    const expected=Buffer.from(String(row.csrf_digest),'hex'),actual=Buffer.from(tokenDigest(csrfToken),'hex');
    return expected.length===actual.length&&timingSafeEqual(expected,actual);
  }

  logout(token:string,now:number):void{
    if(!/^[A-Za-z0-9_-]{40,50}$/.test(token))return;
    this.transaction(()=>{
      const row=this.db.prepare('SELECT username FROM admin_sessions WHERE token_digest=? AND revoked_at IS NULL').get(tokenDigest(token));
      if(!row)return;
      this.db.prepare('UPDATE admin_sessions SET revoked_at=?,csrf_digest=? WHERE token_digest=?').run(now,tokenDigest(randomBytes(32).toString('base64url')),tokenDigest(token));
      this.audit(String(row.username),'logout',now);
    });
  }

  close():void{this.db.close();}
}

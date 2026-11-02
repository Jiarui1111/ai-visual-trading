import type {DatabaseSync} from 'node:sqlite';
import {createHash,createHmac,createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {AccountError,type AuthenticationPurpose} from '../../shared/account.ts';

const digest=(v:string)=>createHash('sha256').update(v).digest('hex');
const random=()=>randomBytes(32).toString('base64url');
interface PendingFlow {purpose:AuthenticationPurpose;nonce:string;verifier:string;}
export class GoogleFlowStore {
 private db:DatabaseSync;private key:Buffer;
 constructor(db:DatabaseSync,secret:string){
  this.db=db;this.key=createHmac('sha256',Buffer.from(secret,'hex')).update('google-pending-flow-v1').digest();
  db.exec(`CREATE TABLE IF NOT EXISTS identity_google_flows(
   state TEXT PRIMARY KEY,binding TEXT NOT NULL,payload TEXT NOT NULL,requester TEXT NOT NULL,
   created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,used INTEGER NOT NULL DEFAULT 0);
   CREATE INDEX IF NOT EXISTS google_flow_requester_time ON identity_google_flows(requester,created_at);`);
 }
 private encrypt(flow:PendingFlow,state:string):string {
  const iv=randomBytes(12);const cipher=createCipheriv('aes-256-gcm',this.key,iv);cipher.setAAD(Buffer.from(state));
  const encrypted=Buffer.concat([cipher.update(JSON.stringify(flow),'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64');
 }
 private decrypt(payload:string,state:string):PendingFlow {
  const bytes=Buffer.from(payload,'base64');const cipher=createDecipheriv('aes-256-gcm',this.key,bytes.subarray(0,12));
  cipher.setAAD(Buffer.from(state));cipher.setAuthTag(bytes.subarray(12,28));
  return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString('utf8')) as PendingFlow;
 }
 start(purpose:AuthenticationPurpose,requester:string,now:number){
  if(purpose!=='login'&&purpose!=='register')throw new AccountError('invalid_request');
  this.db.exec('BEGIN IMMEDIATE');
  try{
   this.db.prepare('DELETE FROM identity_google_flows WHERE created_at<=?').run(now-3600000);
   this.db.prepare("UPDATE identity_google_flows SET payload='',used=1 WHERE expires_at<=? AND used=0").run(now);
   const count=this.db.prepare('SELECT COUNT(*) AS n FROM identity_google_flows WHERE requester=? AND created_at>?').get(digest(requester),now-3600000)!;
   if(Number(count.n)>=30)throw new AccountError('rate_limited',429);
   const state=random(),binding=random(),nonce=random(),verifier=random();
   this.db.prepare('INSERT INTO identity_google_flows(state,binding,payload,requester,created_at,expires_at) VALUES(?,?,?,?,?,?)').run(digest(state),digest(binding),this.encrypt({purpose,nonce,verifier},digest(state)),digest(requester),now,now+600000);
   this.db.exec('COMMIT');return {state,binding,nonce,verifier};
  }catch(error){this.db.exec('ROLLBACK');throw error;}
 }
 consume(state:string,binding:string,now:number):PendingFlow|null {
  if(!/^[A-Za-z0-9_-]{43}$/.test(state)||!/^[A-Za-z0-9_-]{43}$/.test(binding))return null;
  // One atomic write prevents replay even with concurrent callbacks or processes.
  const row=this.db.prepare(`UPDATE identity_google_flows SET used=1 WHERE state=? AND binding=? AND used=0 AND created_at<=? AND expires_at>? RETURNING payload`).get(digest(state),digest(binding),now,now);
  if(!row)return null;
  this.db.prepare("UPDATE identity_google_flows SET payload='' WHERE state=?").run(digest(state));
  try{return this.decrypt(String(row.payload),digest(state));}catch{return null;}
 }
}

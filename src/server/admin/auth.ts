import {randomBytes,scrypt,timingSafeEqual} from 'node:crypto';
import type {AdminConfiguration,AdminCredential} from './config.ts';
import {AdminStore,type AdminSession} from './store.ts';

const scryptOptions={N:16384,r:8,p:1,maxmem:64*1024*1024};
const sessionLifetimeMs=8*60*60*1000;
const dummySalt=Buffer.alloc(16,0x5a);
let dummyHash:Buffer|null=null;

function deriveKey(password:string,salt:Buffer):Promise<Buffer>{
  return new Promise((resolve,reject)=>scrypt(password,salt,64,scryptOptions,(error,key)=>error?reject(error):resolve(key as Buffer)));
}

export async function derivePasswordHash(password:string,salt= randomBytes(16)):Promise<string>{
  if(password.length<12||password.length>1024)throw new Error('admin_password_policy');
  const key=await deriveKey(password,salt);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

async function matchesPassword(password:string,encoded:string):Promise<boolean>{
  const parts=encoded.split('$');
  if(parts.length!==3||parts[0]!=='scrypt'||!/^[0-9a-f]{32}$/.test(parts[1]??'')||!/^[0-9a-f]{128}$/.test(parts[2]??''))return false;
  const actual=await deriveKey(password,Buffer.from(parts[1]??'','hex'));
  const expected=Buffer.from(parts[2]??'','hex');
  return actual.length===expected.length&&timingSafeEqual(actual,expected);
}

export interface AdminLoginResult {
  token:string;
  csrfToken:string;
  session:AdminSession;
}

export class AdminAuth {
  private config:AdminConfiguration;
  private store:AdminStore;
  private now:()=>number;

  constructor(config:AdminConfiguration,store:AdminStore,now:()=>number=Date.now){this.config=config;this.store=store;this.now=now;}

  private credential(username:string):AdminCredential|undefined{return this.config.admins.find(admin=>admin.username.toLowerCase()===username.toLowerCase());}

  async login(usernameValue:unknown,passwordValue:unknown,requesterValue:unknown):Promise<AdminLoginResult>{
    const username=typeof usernameValue==='string'?usernameValue.trim():'';
    const password=typeof passwordValue==='string'?passwordValue:'';
    const requester=typeof requesterValue==='string'&&requesterValue.length<=200?requesterValue:'unknown';
    const normalized=username.toLowerCase().slice(0,64);
    const now=this.now();
    if(this.store.rateLimited(normalized,requester,now)){this.store.recordLoginRejected(normalized,now);throw new Error('admin_rate_limited');}
    if(username.length>64||password.length>1024){this.store.recordLoginFailure(normalized,requester,now);throw new Error('admin_invalid_credentials');}
    const credential=this.credential(username);
    const encoded=credential?.passwordHash??await this.dummyPasswordHash();
    let valid=false;
    try{valid=await matchesPassword(password||'invalid-password-placeholder',encoded);}catch{valid=false;}
    if(!credential||!valid){this.store.recordLoginFailure(normalized,requester,now);throw new Error('admin_invalid_credentials');}
    return this.store.createSession(credential.username,credential.withdrawalActorId,now,sessionLifetimeMs);
  }

  private async dummyPasswordHash():Promise<string>{
    if(!dummyHash)dummyHash=await deriveKey('dummy-admin-password-never-valid',dummySalt);
    return `scrypt$${dummySalt.toString('hex')}$${dummyHash.toString('hex')}`;
  }

  authenticate(token:string):AdminSession|null{
    const session=this.store.session(token,this.now());
    if(!session)return null;
    const current=this.credential(session.username);
    return current&&current.withdrawalActorId===session.withdrawalActorId?session:null;
  }
  issueCsrf(token:string):string|null{return this.store.rotateCsrf(token,this.now());}
  verifyCsrf(token:string,csrfToken:string):boolean{return this.store.verifyCsrf(token,csrfToken,this.now());}
  logout(token:string):void{this.store.logout(token,this.now());}
  close():void{this.store.close();}
}

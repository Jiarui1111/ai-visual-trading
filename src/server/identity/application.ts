import {readFileSync,writeFileSync,chmodSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {AccountError,unavailableFunding,type AccountSession,type AuthenticationPurpose} from '../../shared/account.ts';
import {IdentityStore} from './store.ts';
import {readIdentityConfig} from './config.ts';
import {createCodeDelivery,type CodeDelivery} from './delivery.ts';
export class AccountApplication {
 readonly store:IdentityStore;readonly config:ReturnType<typeof readIdentityConfig>;private delivery:CodeDelivery;private now:()=>number;
 constructor(store:IdentityStore,config:ReturnType<typeof readIdentityConfig>,delivery:CodeDelivery,now:()=>number=Date.now){this.store=store;this.config=config;this.delivery=delivery;this.now=now;}
 session(token:string):AccountSession {const user=this.store.authenticate(token,this.now());return {authenticated:Boolean(user),user,delivery:this.config.delivery,funding:unavailableFunding()};}
 async requestCode(email:unknown,requester:string,purpose:AuthenticationPurpose='login'){
  const challenge=this.store.requestChallenge(email,requester,this.now(),purpose);
  try{await this.delivery(challenge);}catch{this.store.invalidateChallenge(challenge.id);throw new AccountError('email_delivery_unavailable',503);}
  return {challengeId:challenge.id,expiresAt:new Date(challenge.expiresAt).toISOString(),resendAfterSeconds:60,delivery:this.config.delivery};
 }
 login(id:string,email:unknown,code:string){return this.store.verify(id,email,code,this.now(),'login');}
 register(id:string,email:unknown,code:string){return this.store.verify(id,email,code,this.now(),'register');}
 close():void {this.store.close();}
}
export function createAccountApplication(directory:string,env:NodeJS.ProcessEnv,port:number):AccountApplication {
 const config=readIdentityConfig(env,port);mkdirSync(directory,{recursive:true,mode:0o700});
 const secretPath=join(directory,'identity.secret');
 try{writeFileSync(secretPath,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600});}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;}
 chmodSync(secretPath,0o600);const secret=readFileSync(secretPath,'utf8').trim();
 const store=new IdentityStore(join(directory,'accounts.sqlite'),secret);
 return new AccountApplication(store,config,createCodeDelivery(config));
}

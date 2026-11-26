import {chmodSync,lstatSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {AdminAuth} from './auth.ts';
import {readAdminConfiguration} from './config.ts';
import {AdminStore} from './store.ts';
import type {IdentityStore} from '../identity/store.ts';
import {AdminQueryService} from './queryService.ts';
import type {FundingStore} from '../funding/store.ts';
import type {WithdrawalService} from '../withdrawals/service.ts';
import {logger} from '../logging/logger.ts';

export interface AdminApplication {
  auth:AdminAuth|null;
  identity:IdentityStore;
  queries:AdminQueryService|null;
  close():void;
}

function secretFor(directory:string):string{
  mkdirSync(directory,{recursive:true,mode:0o700});
  chmodSync(directory,0o700);
  const path=join(directory,'admin.secret');
  try{writeFileSync(path,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600});}
  catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;}
  const info=lstatSync(path);
  if(!info.isFile()||(typeof process.getuid==='function'&&info.uid!==process.getuid())||(info.mode&0o077)!==0)throw new Error('admin_secret_permissions');
  chmodSync(path,0o600);
  const value=readFileSync(path,'utf8').trim();
  if(!/^[a-f0-9]{64}$/.test(value))throw new Error('admin_secret_invalid');
  return value;
}

export function createAdminApplication(directory:string,projectDirectory:string,environment:Record<string,string|undefined>,identity:IdentityStore,funds?:FundingStore,withdrawals?:WithdrawalService):AdminApplication{
  let store:AdminStore|null=null;
  try{
    const config=readAdminConfiguration(environment,projectDirectory);
    if(!config)return {auth:null,identity,queries:null,close:()=>{}};
    const secret=secretFor(directory);
    store=new AdminStore(join(directory,'admin.sqlite'),secret);
    return {auth:new AdminAuth(config,store),identity,queries:funds&&withdrawals?new AdminQueryService(identity,funds,withdrawals):null,close:()=>store?.close()};
  }catch{
    try{store?.close();}catch{/* startup stays available; management remains closed */}
    logger.log('error','admin.config.failed',{code:'admin_config_unavailable'});
    return {auth:null,identity,queries:null,close:()=>{}};
  }
}

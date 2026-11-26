import {chmodSync,lstatSync,readFileSync} from 'node:fs';
import {isAbsolute,resolve} from 'node:path';

export interface AdminCredential {
  username:string;
  passwordHash:string;
  withdrawalActorId:string;
}

export interface AdminConfiguration {
  path:string;
  admins:AdminCredential[];
}

const usernamePattern=/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,63}$/;
const hashPattern=/^scrypt\$([0-9a-f]{32})\$([0-9a-f]{128})$/;

export function validPasswordHash(value:unknown):value is string {
  if(typeof value!=='string')return false;
  const match=hashPattern.exec(value);
  return Boolean(match&&match[1]&&match[2]);
}

export function parseAdminConfiguration(value:unknown,path=''):AdminConfiguration {
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('admin_config_invalid');
  const root=value as Record<string,unknown>;
  if(Object.keys(root).sort().join(',')!=='admins,version'||root.version!==1||!Array.isArray(root.admins)||root.admins.length<1||root.admins.length>50)throw new Error('admin_config_invalid');
  const usernames=new Set<string>(),actors=new Set<string>();
  const admins=root.admins.map((raw):AdminCredential=>{
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('admin_config_invalid');
    const item=raw as Record<string,unknown>;
    if(Object.keys(item).sort().join(',')!=='passwordHash,username,withdrawalActorId')throw new Error('admin_config_invalid');
    if(typeof item.username!=='string'||!usernamePattern.test(item.username)||typeof item.withdrawalActorId!=='string'||! /^[A-Za-z0-9_-]{8,100}$/.test(item.withdrawalActorId)||!validPasswordHash(item.passwordHash))throw new Error('admin_config_invalid');
    const normalized=item.username.toLowerCase();
    if(usernames.has(normalized)||actors.has(item.withdrawalActorId))throw new Error('admin_config_invalid');
    usernames.add(normalized);actors.add(item.withdrawalActorId);
    return {username:item.username,passwordHash:item.passwordHash,withdrawalActorId:item.withdrawalActorId};
  });
  return {path,admins};
}

export function readAdminConfiguration(environment:Record<string,string|undefined>,projectDirectory:string):AdminConfiguration|null {
  const configured=environment.ADMIN_USERS_FILE?.trim();
  if(!configured)return null;
  const path=isAbsolute(configured)?configured:resolve(projectDirectory,configured);
  try{
    const info=lstatSync(path);
    if(!info.isFile()||(typeof process.getuid==='function'&&info.uid!==process.getuid())||(info.mode&0o077)!==0)throw new Error('admin_config_permissions');
    chmodSync(path,0o600);
    return parseAdminConfiguration(JSON.parse(readFileSync(path,'utf8')),path);
  }catch(error){
    if(error instanceof Error&&error.message.startsWith('admin_config_'))throw error;
    throw new Error('admin_config_unavailable');
  }
}

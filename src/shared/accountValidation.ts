import type {AccountSession,AccountUser} from './account.ts';
import {isRecord} from './judgmentValidation.ts';
export function isAccountUser(v:unknown):v is AccountUser {
 return isRecord(v)&&typeof v.id==='string'&&v.id.length>0&&v.id.length<=100&&typeof v.email==='string'&&v.email.length<=254
  &&typeof v.createdAt==='string'&&Number.isFinite(Date.parse(v.createdAt))&&(v.authProvider===undefined||v.authProvider==='email'||v.authProvider==='google');
}
export function isAccountSession(v:unknown):v is AccountSession {
 if(!isRecord(v)||typeof v.authenticated!=='boolean'||!['local','resend'].includes(String(v.delivery)))return false;
 if(v.googleConfigured!==undefined&&typeof v.googleConfigured!=='boolean')return false;
 if(v.authenticated?!isAccountUser(v.user):v.user!==null)return false;
 const f=v.funding;
 return isRecord(f)&&f.enabled===false&&f.reason==='network_not_configured'&&f.asset===null&&f.network===null
  &&f.availableUnits==='0'&&f.frozenUnits==='0'&&f.totalUnits==='0'&&Array.isArray(f.records)&&f.records.length===0;
}

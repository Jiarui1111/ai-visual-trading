import {AccountError} from '../../shared/account.ts';
import type {readIdentityConfig} from './config.ts';
export interface LoginMessage {id:string;email:string;code:string;expiresAt:number;purpose?:'login'|'register';}
export type CodeDelivery=(message:LoginMessage)=>Promise<void>;
export function createCodeDelivery(config:ReturnType<typeof readIdentityConfig>,fetcher:typeof fetch=fetch):CodeDelivery {
 if(config.delivery==='local')return async message=>{
  // Only available for an explicitly loopback origin. Never use this sender for production email identity.
  console.log(`[本地${message.purpose==='register'?'注册':'登录'}验证码，未发送邮件] ${message.email} · ${message.code} · 5 分钟内有效`);
 };
 return async message=>{
  if(!config.resendKey||!config.mailFrom)throw new AccountError('email_delivery_unavailable',503);
  try{
   const response=await fetcher('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(10000),headers:{Authorization:`Bearer ${config.resendKey}`,'Content-Type':'application/json','Idempotency-Key':`login/${message.id}`},body:JSON.stringify({from:config.mailFrom,to:[message.email],subject:`迹策 TraceTrade${message.purpose==='register'?'注册':'登录'}验证码`,text:`您的${message.purpose==='register'?'注册':'登录'}验证码为 ${message.code}，5 分钟内有效。请勿将验证码提供给他人。如果不是您本人操作，请忽略此邮件。`})});
   if(!response.ok)throw new Error('delivery_failed');
   await response.body?.cancel();
  }catch{throw new AccountError('email_delivery_unavailable',503);}
 };
}

import type {readIdentityConfig} from '../identity/config.ts';
export type WithdrawalDelivery=(email:string,message:{id:string;code:string;expiresAt:number;purpose:'withdrawal'|'admin'})=>Promise<void>;
export function withdrawalDelivery(config:ReturnType<typeof readIdentityConfig>):WithdrawalDelivery{return async(email,message)=>{
 if(!config.secure||config.delivery!=='resend'||!config.resendKey||!config.mailFrom)throw Error('withdrawal_unavailable');
 const purpose=message.purpose==='admin'?'提现管理操作':'提现申请';
 try{const r=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(10000),redirect:'error',headers:{Authorization:'Bearer '+config.resendKey,'Content-Type':'application/json','Idempotency-Key':'withdrawal/'+message.id},body:JSON.stringify({from:config.mailFrom,to:[email],subject:'迹策 TraceTrade '+purpose+'确认',text:`${purpose}验证码：${message.code}。5分钟内有效。请核对页面上的币种、网络、收款地址、数量与费用后操作。不要向他人提供验证码。非本人操作请忽略。`})});await r.body?.cancel();if(!r.ok)throw Error();}catch{throw Error('withdrawal_delivery_unavailable');}
 };}

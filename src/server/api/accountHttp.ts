import type {IncomingMessage} from 'node:http';
import {AccountError} from '../../shared/account.ts';
import type {AccountApplication} from '../identity/application.ts';
export function tokenFrom(request:IncomingMessage,name:string):string {
 const values=(request.headers.cookie??'').split(';').map(p=>p.trim()).filter(p=>p.startsWith(`${name}=`));
 return values.length===1?values[0].slice(name.length+1):'';
}
export async function readBody(request:IncomingMessage):Promise<Record<string,unknown>> {
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type']??''))throw new AccountError('json_required',415);
 const length=Number(request.headers['content-length']??0);if(!Number.isFinite(length)||length>8192)throw new AccountError('request_too_large',413);
 const parts:Buffer[]=[];let total=0;
 for await(const part of request){const bytes=Buffer.from(part);total+=bytes.length;if(total>8192)throw new AccountError('request_too_large',413);parts.push(bytes);}
 let body:unknown;try{body=JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{throw new AccountError('invalid_request');}
 if(!body||typeof body!=='object'||Array.isArray(body))throw new AccountError('invalid_request');return body as Record<string,unknown>;
}

export function requestUser(request:IncomingMessage,app:AccountApplication){
 if(request.headers.host!==new URL(app.config.origin).host)throw new AccountError('invalid_origin',403);
 const user=app.session(tokenFrom(request,app.config.secure?'__Host-ai_session':'ai_session')).user;
 if(!user)throw new AccountError('login_required',401);return user;
}

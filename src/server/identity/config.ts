import {AccountError} from '../../shared/account.ts';
export function readIdentityConfig(env:NodeJS.ProcessEnv,port:number){
 let origin:URL;try{origin=new URL(env.APP_ORIGIN||`http://127.0.0.1:${port}`);}catch{throw new AccountError('invalid_identity_config');}
 const local=['127.0.0.1','localhost','[::1]'].includes(origin.hostname);
 if(!['http:','https:'].includes(origin.protocol)||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw new AccountError('invalid_identity_config');
 if(!local&&origin.protocol!=='https:')throw new AccountError('https_required');
 const delivery=env.AUTH_DELIVERY||(local?'local':'resend');
 if(!['local','resend'].includes(delivery))throw new AccountError('invalid_identity_config');
 if(delivery==='local'&&!local)throw new AccountError('local_delivery_requires_loopback');
 const clientId=env.GOOGLE_CLIENT_ID?.trim()??'',clientSecret=env.GOOGLE_CLIENT_SECRET?.trim()??'';
 if(Boolean(clientId)!==Boolean(clientSecret)||clientId&&!/^[a-zA-Z0-9._-]+\.apps\.googleusercontent\.com$/.test(clientId))throw new AccountError('invalid_google_config');
 const google=clientId?{clientId,clientSecret,redirectUri:origin.origin+'/api/account/google/callback'}:null;
 return {origin:origin.origin,delivery:delivery as 'local'|'resend',secure:origin.protocol==='https:',resendKey:env.AUTH_RESEND_API_KEY?.trim()??'',mailFrom:env.AUTH_MAIL_FROM?.trim()??'',google};
}

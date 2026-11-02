import {createHash} from 'node:crypto';
import {createRemoteJWKSet,customFetch,jwtVerify} from 'jose';
import {AccountError} from '../../shared/account.ts';
import {normalizeEmail} from './store.ts';

export interface GoogleConfig {clientId:string;clientSecret:string;redirectUri:string;}
export interface GoogleIdentity {subject:string;email:string;}
export interface GoogleAuthorization {
 authorizationUrl(state:string,nonce:string,verifier:string):string;
 exchange(code:string,nonce:string,verifier:string):Promise<GoogleIdentity>;
}
// A bounded read keeps provider responses out of both logs and persistent storage.
async function boundedBody(response:Response):Promise<string>{
 if(!response.ok||!response.body)throw Error('provider_response');
 const reader=response.body.getReader();const chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>65536)throw Error('provider_response');chunks.push(value);}}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 return Buffer.concat(chunks).toString('utf8');
}
export class GoogleProvider implements GoogleAuthorization {
 private config:GoogleConfig;private request:typeof fetch;private now:()=>number;
 private keys:ReturnType<typeof createRemoteJWKSet>;
 constructor(config:GoogleConfig,request:typeof fetch=fetch,now:()=>number=Date.now){
  this.config=config;this.request=request;this.now=now;
  this.keys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'),{
   timeoutDuration:10000,cacheMaxAge:3600000,cooldownDuration:30000,
   [customFetch]:async(url,options)=>new Response(await boundedBody(await this.request(url,{...options,redirect:'error'})),{status:200,headers:{'Content-Type':'application/json'}}),
  });
 }
 authorizationUrl(state:string,nonce:string,verifier:string):string {
  const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search=new URLSearchParams({client_id:this.config.clientId,redirect_uri:this.config.redirectUri,response_type:'code',scope:'openid email',state,nonce,prompt:'select_account',code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')}).toString();
  return url.href;
 }
 async exchange(code:string,nonce:string,verifier:string):Promise<GoogleIdentity>{
  try{
   const response=await this.request('https://oauth2.googleapis.com/token',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({client_id:this.config.clientId,client_secret:this.config.clientSecret,redirect_uri:this.config.redirectUri,grant_type:'authorization_code',code,code_verifier:verifier}),
   });
   const body:unknown=JSON.parse(await boundedBody(response));
   if(!body||typeof body!=='object'||!('id_token'in body)||typeof body.id_token!=='string'||body.id_token.length>16384)throw Error('invalid_token');
   const {payload}=await jwtVerify(body.id_token,this.keys,{
    algorithms:['RS256'],issuer:['https://accounts.google.com','accounts.google.com'],audience:this.config.clientId,
    requiredClaims:['exp','iat','sub','nonce','email','email_verified'],currentDate:new Date(this.now()),maxTokenAge:'2h',clockTolerance:5,
   });
   if(payload.nonce!==nonce||payload.email_verified!==true||typeof payload.sub!=='string'||!payload.sub||payload.sub.length>255
    ||payload.azp!==undefined&&payload.azp!==this.config.clientId
    ||Array.isArray(payload.aud)&&payload.aud.length>1&&payload.azp!==this.config.clientId
    ||typeof payload.iat!=='number'||payload.iat>this.now()/1000+5)throw Error('invalid_identity');
   return {subject:payload.sub,email:normalizeEmail(payload.email)};
  }catch{throw new AccountError('google_authentication_failed',401);}
 }
}

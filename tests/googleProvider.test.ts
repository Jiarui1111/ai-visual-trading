import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {readIdentityConfig} from '../src/server/identity/config.ts';
import {GoogleProvider} from '../src/server/identity/googleProvider.ts';
const credentials={GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'test-only-secret'};
const config=readIdentityConfig(credentials,8000);
const now=Date.parse('2026-11-02T00:00:00Z');
const keys=await generateKeyPair('RS256');
const jwk={...await exportJWK(keys.publicKey),kid:'test-key',alg:'RS256',use:'sig'};
const sign=async(overrides:Record<string,unknown>={},key=keys.privateKey)=>new SignJWT({sub:'google-sub',email:'person@gmail.com',email_verified:true,nonce:'nonce',iat:now/1000,exp:now/1000+3600,iss:'https://accounts.google.com',aud:credentials.GOOGLE_CLIENT_ID,...overrides}).setProtectedHeader({alg:'RS256',kid:'test-key'}).sign(key);

test('Google configuration is paired and callback uses exact application origin',()=>{
 assert.equal(readIdentityConfig({},8000).google,null);
 assert.throws(()=>readIdentityConfig({GOOGLE_CLIENT_ID:credentials.GOOGLE_CLIENT_ID},8000),/invalid_google_config/);
 assert.throws(()=>readIdentityConfig({GOOGLE_CLIENT_SECRET:'x'},8000),/invalid_google_config/);
 assert.equal(config.google?.redirectUri,'http://127.0.0.1:8000/api/account/google/callback');
});
test('Google authorization uses fixed origin, nonce, state and PKCE',()=>{
 const provider=new GoogleProvider(config.google!,fetch,()=>now);
 const url=new URL(provider.authorizationUrl('state','nonce','verifier'));
 assert.equal(url.origin,'https://accounts.google.com');assert.equal(url.pathname,'/o/oauth2/v2/auth');
 for(const [k,v] of Object.entries({state:'state',nonce:'nonce',response_type:'code',scope:'openid email',code_challenge_method:'S256',redirect_uri:config.google!.redirectUri}))assert.equal(url.searchParams.get(k),v);
 assert.ok(url.searchParams.get('code_challenge'));assert.equal(url.searchParams.has('client_secret'),false);
});
test('Google exchanges code with PKCE and verifies a signed identity without storing provider tokens',async()=>{
 const calls:string[]=[];
 const provider=new GoogleProvider(config.google!,async(input,init)=>{
  calls.push(String(input));assert.equal(init?.redirect,'error');
  if(String(input).includes('/certs'))return Response.json({keys:[jwk]});
  const body=new URLSearchParams(String(init?.body));
  assert.equal(body.get('client_secret'),'test-only-secret');assert.equal(body.get('code_verifier'),'verifier');assert.equal(body.get('redirect_uri'),config.google!.redirectUri);
  return Response.json({id_token:await sign(),access_token:'unused-provider-token'});
 },()=>now);
 assert.deepEqual(await provider.exchange('code','nonce','verifier'),{subject:'google-sub',email:'person@gmail.com'});
 assert.deepEqual(calls,['https://oauth2.googleapis.com/token','https://www.googleapis.com/oauth2/v3/certs']);
});
test('Google rejects untrusted signatures and invalid identity claims',async()=>{
 const wrong=await generateKeyPair('RS256');
 const variants=[{nonce:'wrong'},{email_verified:false},{sub:''},{email:'bad'},{iss:'https://evil.test'},{aud:'other'},{azp:'other'},{iat:now/1000+1000},{exp:now/1000-10},{exp:undefined},{iat:undefined},{nonce:undefined},{aud:[credentials.GOOGLE_CLIENT_ID,'other']},{}];
 for(const [i,claims] of variants.entries()){
  const provider=new GoogleProvider(config.google!,async input=>Response.json(String(input).includes('/certs')?{keys:[jwk]}:{id_token:await sign(claims,i===variants.length-1?wrong.privateKey:keys.privateKey)}),()=>now);
  await assert.rejects(provider.exchange('code','nonce','verifier'),/google_authentication_failed/);
 }
});
test('Google network and oversized responses become safe errors',async()=>{
 for(const run of [async()=>{throw Error('secret transport detail');},async()=>new Response('x'.repeat(70000)),async()=>Response.json({error:'invalid_grant',error_description:'secret'})]){
  const provider=new GoogleProvider(config.google!,run,()=>now);
  await assert.rejects(provider.exchange('code','nonce','verifier'),error=>error instanceof Error&&error.message==='google_authentication_failed');
 }
});

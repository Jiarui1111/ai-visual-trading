import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApplicationServer} from '../src/server/index.ts';
import {IdentityStore} from '../src/server/identity/store.ts';
import {AccountApplication} from '../src/server/identity/application.ts';
import {readIdentityConfig} from '../src/server/identity/config.ts';
import {GoogleProvider} from '../src/server/identity/googleProvider.ts';

test('Google HTTP flow binds browser, preserves purpose, rotates session and handles callback errors safely',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'google-api-'));await writeFile(join(dir,'index.html'),'office');
 let now=Date.parse('2026-11-02T00:00:00Z'),exchanges=0;
 const config=readIdentityConfig({GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'test-only-secret'},8000);
 const urlProvider=new GoogleProvider(config.google!);
 const app=new AccountApplication(new IdentityStore(':memory:','c'.repeat(64)),config,async()=>{},()=>now,{
  authorizationUrl:(...args)=>urlProvider.authorizationUrl(...args),
  exchange:async(code,nonce,verifier)=>{exchanges++;assert.ok(nonce);assert.ok(verifier);if(code==='failure')throw Error('secret-network-detail');return {subject:'stable-sub',email:'test@gmail.com'};},
 });
 const server=createApplicationServer(dir,undefined,app);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const address=server.address();if(!address||typeof address==='string')throw Error('port');const origin=`http://127.0.0.1:${address.port}`;app.config.origin=origin;
 const post=(purpose:unknown,requestOrigin=origin)=>fetch(origin+'/api/account/google/start',{method:'POST',headers:{'Content-Type':'application/json',Origin:requestOrigin},body:JSON.stringify({purpose})});
 const callback=(query:string,cookie='')=>fetch(origin+'/api/account/google/callback?'+query,{redirect:'manual',headers:cookie?{Cookie:cookie}:{}});
 const start=async(purpose='register')=>{const response=await post(purpose);assert.equal(response.status,200);const data=await response.json();assert.equal(JSON.stringify(data).includes('test-only-secret'),false);const url=new URL(data.authorizationUrl);const cookie=response.headers.get('set-cookie')!;assert.match(cookie,/SameSite=Lax/);assert.match(cookie,/HttpOnly/);assert.match(cookie,/Max-Age=600/);return {state:url.searchParams.get('state')!,cookie:cookie.split(';')[0]};};
 try{
  assert.equal((await(await fetch(origin+'/api/account/session')).json()).googleConfigured,true);
  assert.equal((await post('register','https://evil.test')).status,403);assert.equal((await post('other')).status,400);
  const first=await start();
  const missingBinding=await callback('state='+first.state+'&code=ok');assert.equal(missingBinding.status,303);assert.equal(missingBinding.headers.get('location'),'/?google_auth=invalid_google_state&purpose=login');assert.equal(missingBinding.headers.has('set-cookie'),false);assert.equal(exchanges,0);
  const registered=await callback('state='+first.state+'&code=ok',first.cookie);assert.equal(registered.status,303);
  assert.equal(registered.headers.get('location'),'/?google_auth=success&purpose=register');
  const cookies=registered.headers.getSetCookie();const sessionCookie=cookies.find(c=>c.startsWith('ai_session='))!;
  assert.match(sessionCookie,/HttpOnly/);assert.match(sessionCookie,/SameSite=Strict/);assert.match(cookies.find(c=>c.startsWith('ai_google_flow='))!,/Max-Age=0/);
  const token=sessionCookie.split(';')[0];const user=await(await fetch(origin+'/api/account/session',{headers:{Cookie:token}})).json();assert.equal(user.user.authProvider,'google');
  assert.equal((await callback('state='+first.state+'&code=ok',first.cookie)).headers.get('location'),'/?google_auth=invalid_google_state&purpose=login');assert.equal(exchanges,1);
  const login=await start('login');const logged=await callback('state='+login.state+'&code=ok',login.cookie);assert.equal(logged.status,303);assert.notEqual(logged.headers.get('set-cookie'),sessionCookie);
  const duplicate=await start();assert.equal((await callback('state='+duplicate.state+'&code=ok',duplicate.cookie)).headers.get('location'),'/?google_auth=account_exists&purpose=register');
  const cancelled=await start('login');const cancel=await callback('state='+cancelled.state+'&error=access_denied&error_description=secret',cancelled.cookie);assert.equal(cancel.headers.get('location'),'/?google_auth=google_cancelled&purpose=login');assert.equal(exchanges,3);
  const failure=await start('login');const failed=await callback('state='+failure.state+'&code=failure',failure.cookie);assert.equal(failed.headers.get('location'),'/?google_auth=google_authentication_failed&purpose=login');assert.equal((await failed.text()).includes('secret'),false);
  const expired=await start('login');now+=600000;assert.equal((await callback('state='+expired.state+'&code=ok',expired.cookie)).headers.get('location'),'/?google_auth=invalid_google_state&purpose=login');
  const ambiguous=await start('login');assert.equal((await callback('state='+ambiguous.state+'&state=other&code=ok',ambiguous.cookie)).headers.get('location'),'/?google_auth=invalid_google_state&purpose=login');
  const newer=await start('login');const oldTab=await callback('state='+ambiguous.state+'&code=ok&purpose=register',newer.cookie);assert.equal(oldTab.headers.get('location'),'/?google_auth=invalid_google_state&purpose=login');assert.equal(oldTab.headers.has('set-cookie'),false);
  assert.equal((await callback('state='+newer.state+'&code=ok',newer.cookie)).headers.get('location'),'/?google_auth=success&purpose=login');
  assert.equal((await callback('purpose=register')).headers.get('location'),'/?google_auth=invalid_google_state&purpose=login');
 }finally{await new Promise<void>(r=>server.close(()=>r()));app.close();await rm(dir,{recursive:true,force:true});}
});

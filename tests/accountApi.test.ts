import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApplicationServer} from '../src/server/index.ts';
import {IdentityStore} from '../src/server/identity/store.ts';
import {AccountApplication} from '../src/server/identity/application.ts';
import {readIdentityConfig} from '../src/server/identity/config.ts';
import type {LoginMessage} from '../src/server/identity/delivery.ts';

test('account API logs in, scopes funding by session, rejects cross origin and revokes cookies',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'account-api-'));await writeFile(join(dir,'index.html'),'office');
 let now=Date.parse('2026-10-29T12:00:00Z');
 const store=new IdentityStore(':memory:','b'.repeat(64));let message:LoginMessage|undefined;
 const app=new AccountApplication(store,readIdentityConfig({},8000),async m=>{message=m;},()=>now);
 const server=createApplicationServer(dir,undefined,app);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const address=server.address();if(!address||typeof address==='string')throw Error('port');const origin=`http://127.0.0.1:${address.port}`;app.config.origin=origin;
 const post=(path:string,body:unknown,cookie='',requestOrigin=origin)=>fetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:requestOrigin,...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});
 try{
  assert.equal((await(await fetch(origin+'/api/account/session')).json()).authenticated,false);
  assert.equal((await fetch(origin+'/api/funding')).status,401);
  assert.equal((await post('/api/account/code',{email:'a@example.com',purpose:'register'},'','https://evil.example')).status,403);
  const sent=await post('/api/account/code',{email:'a@example.com',purpose:'register'});assert.equal(sent.status,200);const c=await sent.json();assert.equal(c.code,undefined);assert.ok(message);
  assert.equal((await post('/api/account/login',{challengeId:c.challengeId,email:'a@example.com',code:message!.code})).status,401);
  const login=await post('/api/account/register',{challengeId:c.challengeId,email:'a@example.com',code:message!.code});assert.equal(login.status,200);
  const setCookie=login.headers.get('set-cookie')!;assert.match(setCookie,/HttpOnly/);assert.match(setCookie,/SameSite=Strict/);const cookie=setCookie.split(';')[0];
  const account=await(await fetch(origin+'/api/account/session',{headers:{Cookie:cookie}})).json();assert.equal(account.user.email,'a@example.com');assert.equal(account.funding.enabled,false);assert.equal(account.funding.availableUnits,'0');
  assert.equal((await post('/api/funding/withdrawals',{userId:'other',amount:'100',address:'Fake'},cookie)).status,503);
  assert.deepEqual((await(await fetch(origin+'/api/funding/records',{headers:{Cookie:cookie}})).json()).records,[]);
  assert.equal((await post('/api/account/code',{email:'b@example.com',extra:'x'.repeat(9000)})).status,413);
  assert.equal((await post('/api/account/logout',{},cookie)).status,200);
  assert.equal((await(await fetch(origin+'/api/account/session',{headers:{Cookie:cookie}})).json()).authenticated,false);
  assert.equal((await fetch(origin+'/api/funding',{headers:{Cookie:cookie}})).status,401);
  now+=60000;
  const loginCode=await(await post('/api/account/code',{email:'a@example.com',purpose:'login'})).json();
  const returning=await post('/api/account/login',{challengeId:loginCode.challengeId,email:'a@example.com',code:message!.code});
  assert.equal(returning.status,200);assert.equal((await returning.json()).user.id,account.user.id);
 }finally{await new Promise<void>(r=>server.close(()=>r()));app.close();await rm(dir,{recursive:true,force:true});}
});

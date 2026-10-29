import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {IdentityStore} from '../src/server/identity/store.ts';
import {readIdentityConfig} from '../src/server/identity/config.ts';
const now=Date.parse('2026-10-29T10:00:00Z');
const secret='a'.repeat(64);
test('email login codes are single-use, scoped to address, and sessions revoke on logout',()=>{
 const store=new IdentityStore(':memory:',secret);try{
  const c=store.requestChallenge('User@Example.com','local',now);
  assert.throws(()=>store.verify(c.id,'other@example.com',c.code,now),/invalid_code/);
  const login=store.verify(c.id,'user@example.com',c.code,now);
  assert.equal(login.user.email,'user@example.com');assert.equal(store.authenticate(login.token,now)?.id,login.user.id);
  assert.throws(()=>store.verify(c.id,'user@example.com',c.code,now),/invalid_code/);
  assert.equal(store.authenticate(login.token,now+7*86400000),null);
  store.logout(login.token);assert.equal(store.authenticate(login.token,now),null);
 }finally{store.close();}
});
test('guess limits persist, resend invalidates old codes and rate limits email plus requester',()=>{
 const store=new IdentityStore(':memory:',secret);try{
  const c=store.requestChallenge('user@example.com','local',now);
  assert.throws(()=>store.requestChallenge('user@example.com','local',now+1000),/rate_limited/);
  for(let i=0;i<5;i++)assert.throws(()=>store.verify(c.id,'user@example.com','wrong',now),/invalid_code/);
  assert.throws(()=>store.verify(c.id,'user@example.com',c.code,now),/invalid_code/);
  const d=store.requestChallenge('user@example.com','local',now+60000);
  assert.throws(()=>store.verify(c.id,'user@example.com',c.code,now+60000),/invalid_code/);
  assert.throws(()=>store.verify(d.id,'user@example.com',d.code,now+60000+300000),/invalid_code/);
  for(let i=0;i<29;i++)store.requestChallenge(`u${i}@example.com`,'shared',now);
  store.requestChallenge('u29@example.com','shared',now);
  assert.throws(()=>store.requestChallenge('u30@example.com','shared',now),/rate_limited/);
 }finally{store.close();}
});
test('identity persists only digests and preserves separate users across restart',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'account-identity-')),path=join(dir,'accounts.sqlite');
 try{
  let store=new IdentityStore(path,secret);const c=store.requestChallenge('a@example.com','local',now);const a=store.verify(c.id,'a@example.com',c.code,now);
  const d=store.requestChallenge('b@example.com','local',now);const b=store.verify(d.id,'b@example.com',d.code,now);assert.notEqual(a.user.id,b.user.id);store.close();
  store=new IdentityStore(path,secret);try{assert.equal(store.authenticate(a.token,now)?.email,'a@example.com');assert.equal(store.authenticate(b.token,now)?.email,'b@example.com');}finally{store.close();}
  const db=new DatabaseSync(path,{readOnly:true});try{const saved=JSON.stringify(db.prepare('SELECT * FROM identity_challenges').all())+JSON.stringify(db.prepare('SELECT * FROM identity_sessions').all());assert.ok(!saved.includes(a.token));assert.ok(!saved.includes(c.code));}finally{db.close();}
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('local delivery is loopback-only and HTTPS is required for remote identity',()=>{
 assert.equal(readIdentityConfig({},8000).delivery,'local');
 assert.throws(()=>readIdentityConfig({APP_ORIGIN:'https://example.com',AUTH_DELIVERY:'local'},8000),/local_delivery/);
 assert.throws(()=>readIdentityConfig({APP_ORIGIN:'http://example.com',AUTH_DELIVERY:'resend'},8000),/https_required/);
 assert.throws(()=>readIdentityConfig({AUTH_DELIVERY:'unknown'},8000),/invalid_identity_config/);
});

test('failed guesses survive restart and independent connections cannot reuse one login code',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'account-race-')),path=join(dir,'accounts.sqlite');
 let first:IdentityStore|undefined,second:IdentityStore|undefined;
 try{
  first=new IdentityStore(path,secret);const locked=first.requestChallenge('locked@example.com','local',now);
  const wrong=locked.code==='000000'?'111111':'000000';for(let i=0;i<5;i++)assert.throws(()=>first!.verify(locked.id,locked.email,wrong,now),/invalid_code/);
  first.close();first=new IdentityStore(path,secret);assert.throws(()=>first!.verify(locked.id,locked.email,locked.code,now),/invalid_code/);
  const c=first.requestChallenge('race@example.com','local',now);second=new IdentityStore(path,secret);
  const results=await Promise.allSettled([Promise.resolve().then(()=>first!.verify(c.id,c.email,c.code,now)),Promise.resolve().then(()=>second!.verify(c.id,c.email,c.code,now))]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.filter(r=>r.status==='rejected').length,1);
 }finally{first?.close();second?.close();await rm(dir,{recursive:true,force:true});}
});

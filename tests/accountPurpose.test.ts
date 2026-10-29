import test from 'node:test';
import assert from 'node:assert/strict';
import {IdentityStore} from '../src/server/identity/store.ts';
const now=Date.parse('2026-10-29T12:00:00Z');
test('login never creates an unknown account and register requires its own purpose-bound code',()=>{
 const store=new IdentityStore(':memory:','d'.repeat(64));try{
  const unknown=store.requestChallenge('new@example.com','local',now,'login');
  assert.throws(()=>store.verify(unknown.id,unknown.email,unknown.code,now,'login'),/account_not_found/);
  const registration=store.requestChallenge('new@example.com','local',now+60000,'register');
  assert.throws(()=>store.verify(registration.id,registration.email,registration.code,now+60000,'login'),/invalid_code/);
  const created=store.verify(registration.id,registration.email,registration.code,now+60000,'register');assert.equal(created.user.email,'new@example.com');
  const login=store.requestChallenge('new@example.com','local',now+120000,'login');
  const signed=store.verify(login.id,login.email,login.code,now+120000,'login');assert.equal(signed.user.id,created.user.id);
  const duplicate=store.requestChallenge('new@example.com','local',now+180000,'register');
  assert.throws(()=>store.verify(duplicate.id,duplicate.email,duplicate.code,now+180000,'register'),/account_exists/);
 }finally{store.close();}
});

test('legacy identity migration preserves users and sessions but invalidates unscoped codes',async()=>{
 const {DatabaseSync}=await import('node:sqlite');const {mkdtemp,rm}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const {createHash}=await import('node:crypto');
 const dir=await mkdtemp(join(tmpdir(),'identity-purpose-')),path=join(dir,'accounts.sqlite'),token='e'.repeat(64);
 try{
  const db=new DatabaseSync(path);db.exec(`CREATE TABLE identity_users(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,created_at INTEGER NOT NULL);
   CREATE TABLE identity_challenges(id TEXT PRIMARY KEY,email TEXT NOT NULL,digest TEXT NOT NULL,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,used INTEGER NOT NULL DEFAULT 0,requester TEXT NOT NULL);
   CREATE TABLE identity_sessions(digest TEXT PRIMARY KEY,user_id TEXT NOT NULL,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL);`);
  db.prepare('INSERT INTO identity_users VALUES(?,?,?)').run('old-user','old@example.com',now-60000);
  db.prepare('INSERT INTO identity_sessions VALUES(?,?,?,?)').run(createHash('sha256').update(token).digest('hex'),'old-user',now-60000,now+86400000);
  db.prepare('INSERT INTO identity_challenges VALUES(?,?,?,?,?,?,?,?)').run('old-code','old@example.com','f'.repeat(64),now-60000,now+300000,0,0,'old-requester');db.close();
  const store=new IdentityStore(path,'d'.repeat(64));try{
   assert.equal(store.authenticate(token,now)?.id,'old-user');assert.throws(()=>store.verify('old-code','old@example.com','123456',now,'register'),/invalid_code/);
   const code=store.requestChallenge('old@example.com','local',now,'login');assert.equal(store.verify(code.id,code.email,code.code,now,'login').user.id,'old-user');
  }finally{store.close();}
 }finally{await rm(dir,{recursive:true,force:true});}
});

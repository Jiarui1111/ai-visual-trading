import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {IdentityStore} from '../src/server/identity/store.ts';
const now=Date.parse('2026-11-02T00:00:00Z');
test('Google flow is browser bound, encrypted, single use, expires and rate limits starts',()=>{
 const store=new IdentityStore(':memory:','c'.repeat(64));
 try{
  const flow=store.googleFlows.start('register','browser-ip',now);
  assert.equal(store.googleFlows.consume(flow.state,'wrong',now),null);
  assert.equal(store.googleFlows.consume(flow.state,flow.binding,now+600000),null);
  assert.equal(store.googleFlows.consume(flow.state,flow.binding,now-1),null);
  const consumed=store.googleFlows.consume(flow.state,flow.binding,now+1)!;
  assert.equal(consumed.purpose,'register');assert.equal(consumed.nonce,flow.nonce);assert.equal(consumed.verifier,flow.verifier);
  assert.equal(store.googleFlows.consume(flow.state,flow.binding,now+2),null);
  for(let i=1;i<30;i++)store.googleFlows.start('login','browser-ip',now+i);
  assert.throws(()=>store.googleFlows.start('login','browser-ip',now+100),/rate_limited/);
  assert.ok(store.googleFlows.start('login','browser-ip',now+3600001));
 }finally{store.close();}
});
test('Google pending flow survives restart without storing plain state, nonce, PKCE or browser cookie',()=>{
 const dir=mkdtempSync(join(tmpdir(),'google-flow-'));const path=join(dir,'accounts.sqlite');
 let store=new IdentityStore(path,'d'.repeat(64));
 try{
  const flow=store.googleFlows.start('login','requester',now);store.close();
  const raw=readFileSync(path).toString('latin1');for(const value of [flow.state,flow.binding,flow.nonce,flow.verifier])assert.equal(raw.includes(value),false);
  store=new IdentityStore(path,'d'.repeat(64));assert.equal(store.googleFlows.consume(flow.state,flow.binding,now+1)?.purpose,'login');
 }finally{store.close();rmSync(dir,{recursive:true,force:true});}
});
test('Google registration and login are distinct and mapped by subject without email auto-linking',()=>{
 const store=new IdentityStore(':memory:','a'.repeat(64));
 try{
  assert.throws(()=>store.googleIdentity('new','person@gmail.com','login',now),/google_account_not_found/);
  const registered=store.googleIdentity('new','person@gmail.com','register',now);
  assert.equal(store.authenticate(registered.token,now)?.authProvider,'google');
  const returning=store.googleIdentity('new','changed@gmail.com','login',now+1);
  assert.equal(returning.user.id,registered.user.id);assert.equal(returning.user.email,'person@gmail.com');
  assert.throws(()=>store.googleIdentity('new','person@gmail.com','register',now),/account_exists/);
  assert.throws(()=>store.googleIdentity('different','person@gmail.com','register',now),/google_email_conflict/);
  assert.throws(()=>store.googleIdentity('different','person@gmail.com','login',now),/google_account_not_found/);
  const challenge=store.requestChallenge('email@example.com','other',now,'register');
  const emailUser=store.verify(challenge.id,challenge.email,challenge.code,now,'register');
  assert.throws(()=>store.googleIdentity('email-sub','email@example.com','register',now),/google_email_conflict/);
  assert.equal(store.authenticate(emailUser.token,now)?.email,'email@example.com');
  store.logout(returning.token);assert.equal(store.authenticate(returning.token,now),null);
  assert.throws(()=>store.googleIdentity('','email@example.com','register',now),/invalid_google_identity/);
 }finally{store.close();}
});

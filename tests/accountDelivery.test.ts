import test from 'node:test';
import assert from 'node:assert/strict';
import {createCodeDelivery,type LoginMessage} from '../src/server/identity/delivery.ts';
import {readIdentityConfig} from '../src/server/identity/config.ts';
import {IdentityStore} from '../src/server/identity/store.ts';
import {AccountApplication} from '../src/server/identity/application.ts';

test('real email sender uses the fixed Resend endpoint and sanitizes upstream errors',async()=>{
 const config=readIdentityConfig({APP_ORIGIN:'https://account.example.com',AUTH_DELIVERY:'resend',AUTH_RESEND_API_KEY:'private-test-key',AUTH_MAIL_FROM:'login@example.com'},8000);
 const m={id:'test-id',email:'a@example.com',code:'982145',expiresAt:0};let requestUrl='';let body:any;
 const sender=createCodeDelivery(config,(async(url,init)=>{requestUrl=String(url);body=JSON.parse(String(init?.body));return new Response('{}',{status:200});}) as typeof fetch);
 await sender(m);assert.equal(requestUrl,'https://api.resend.com/emails');assert.deepEqual(body.to,['a@example.com']);assert.match(body.text,/982145/);
 const failing=createCodeDelivery(config,(async()=>{throw Error('private-test-key upstream secret');}) as typeof fetch);
 await assert.rejects(failing(m),(e:Error)=>e.message==='email_delivery_unavailable');
});
test('failed delivery invalidates its challenge and cannot grant a session',async()=>{
 const store=new IdentityStore(':memory:','c'.repeat(64));let message:LoginMessage|undefined;
 const app=new AccountApplication(store,readIdentityConfig({},8000),async m=>{message=m;throw Error('delivery failed');});
 try{
  await assert.rejects(app.requestCode('a@example.com','local'),/email_delivery_unavailable/);
  assert.ok(message);assert.throws(()=>app.login(message!.id,message!.email,message!.code),/invalid_code/);
 }finally{app.close();}
});

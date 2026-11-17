import test from 'node:test';import assert from 'node:assert/strict';import {handleWithdrawalRequest} from '../src/server/api/withdrawals.ts';
import {FundingStore} from '../src/server/funding/store.ts';import {FundingService} from '../src/server/funding/service.ts';import {WithdrawalService} from '../src/server/withdrawals/service.ts';import {AccountApplication} from '../src/server/identity/application.ts';import {IdentityStore} from '../src/server/identity/store.ts';import {readIdentityConfig} from '../src/server/identity/config.ts';import type {IncomingMessage} from 'node:http';
test('withdrawal APIs reject guests, unconfigured payouts and non-admin users',async()=>{
 const funding=new FundingStore(':memory:'),funds=new FundingService(funding,{networks:[]});const app=new AccountApplication(new IdentityStore(':memory:','a'.repeat(64)),readIdentityConfig({},8000),async()=>{});
 const service=new WithdrawalService(funding,funds,{networks:[]},{enabled:false,admins:[],policies:[]},async()=>{});
 const c=app.store.requestChallenge('a@example.com','test',Date.now(),'register'),session=app.store.verify(c.id,'a@example.com',c.code,Date.now(),'register');
 const req=(cookie='')=>({method:'GET',headers:{host:'127.0.0.1:8000',cookie},socket:{remoteAddress:'127.0.0.1'}} as IncomingMessage);
 try{assert.equal((await handleWithdrawalRequest(req(),new URL('http://127.0.0.1:8000/api/withdrawals'),app,service))!.status,401);
 const own=await handleWithdrawalRequest(req('ai_session='+session.token),new URL('http://127.0.0.1:8000/api/withdrawals'),app,service);assert.equal(own!.status,200);assert.equal((await own!.json()).enabled,false);
 assert.notEqual((await handleWithdrawalRequest(req('ai_session='+session.token),new URL('http://127.0.0.1:8000/api/admin/withdrawals'),app,service))!.status,200);
 }finally{await service.stop();await funds.stop();funding.close();app.close();}
});

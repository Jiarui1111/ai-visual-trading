import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {FundingStore} from '../src/server/funding/store.ts';import {FundingService} from '../src/server/funding/service.ts';
import {FundedStrategyStore} from '../src/server/funded/strategyStore.ts';import {StrategyService} from '../src/server/strategy/service.ts';import {createFundedRuntimeFactory} from '../src/server/funded/runtime.ts';
import {IdentityStore} from '../src/server/identity/store.ts';import {AccountApplication} from '../src/server/identity/application.ts';import {readIdentityConfig} from '../src/server/identity/config.ts';import {createApplicationServer} from '../src/server/index.ts';
test('funded API validates balance, asset, identity and Origin before allocating',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'funded-api-')),funding=new FundingStore(':memory:'),identities=new IdentityStore(':memory:','d'.repeat(64));
 const account=new AccountApplication(identities,readIdentityConfig({},8000),async()=>{});
 const challenge=identities.requestChallenge('funded@example.com','funded@example.com',Date.now(),'register'),session=identities.verify(challenge.id,'funded@example.com',challenge.code,Date.now(),'register');
 const user=session.user;
 const owner=user.id,receiver='0x'+'1'.repeat(40),contract='0x'+'2'.repeat(40);funding.asset('ethereum',{symbol:'USDC',contract,decimals:6});funding.bind(owner,'ethereum',receiver,100);
 let depositReady=true;
 class ReadyFunding extends FundingService {override view(id:string){const v=funding.view(id,['ethereum:USDC']);return {...v,assets:v.assets.map(a=>({...a,canAllocate:Boolean(a.contract&&funding.binding(id,a.network)),ready:a.ready&&depositReady,address:depositReady?a.address:null}))};}}
 const deposits=new ReadyFunding(funding,{networks:[]}),registry=new FundedStrategyStore(funding),service=new StrategyService(registry,createFundedRuntimeFactory(directory,funding,registry,{source:{collect:async()=>({tokens:[],reports:[]})},judge:{configured:false,evaluate:async()=>{throw Error('unused');}},quotes:{collect:async()=>{throw Error('unused');}},intervalMs:60000}));
 const server=createApplicationServer(directory,undefined,account,service,deposits);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const address=server.address();assert.ok(address&&typeof address!=='string');const origin=`http://127.0.0.1:${address.port}`;account.config.origin=origin;
 const call=(body:unknown,token=session.token,from=origin)=>fetch(origin+'/api/strategy/tasks',{method:'POST',headers:{Cookie:'ai_session='+token,Origin:from,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const body={amount:'1000',network:'ethereum',symbol:'USDC',idempotencyKey:'funded-api-start-0001'};
 try{
  assert.equal((await call(body,'')).status,401);assert.equal((await call(body,session.token,'https://evil.example')).status,403);
  assert.equal((await call(body)).status,409);
  funding.credit(owner,{id:'deposit',network:'ethereum',symbol:'USDC',contract,receiver,units:'1000000000',transactionHash:'0x'+'a'.repeat(64)});
  assert.equal((await call({...body,network:'solana'})).status,400);
  depositReady=false;const start=await call(body);assert.equal(start.status,201);const data=await start.json();assert.equal(funding.balance(owner,'ethereum','USDC'),'0');
  assert.equal((await call(body)).status,201);assert.equal(registry.list(owner).length,1);assert.ok(data.task.funding);
  const postSell=(token:string,from:string)=>fetch(origin+'/api/strategy/tasks/'+data.task.id+'/sell',{method:'POST',headers:{Cookie:'ai_session='+token,Origin:from,'Content-Type':'application/json'},body:JSON.stringify({idempotencyKey:'funded-api-sell-0001',positionId:'paper-buy:missing'})});
  assert.equal((await postSell('',origin)).status,401);assert.equal((await postSell(session.token,'https://evil.example')).status,403);assert.equal((await postSell(session.token,origin)).status,409);
  const otherChallenge=identities.requestChallenge('other-funded@example.com','other-funded@example.com',Date.now(),'register'),other=identities.verify(otherChallenge.id,'other-funded@example.com',otherChallenge.code,Date.now(),'register');
  assert.equal((await postSell(other.token,origin)).status,404);
  assert.equal((await fetch(origin+'/api/strategy/tasks/'+data.task.id,{headers:{Cookie:'ai_session='+other.token}})).status,404);

 }finally{await new Promise<void>(r=>server.close(()=>r()));await service.close();funding.close();account.close();rmSync(directory,{recursive:true,force:true});}
});

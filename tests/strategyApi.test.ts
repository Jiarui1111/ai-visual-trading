import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApplicationServer} from '../src/server/index.ts';
import {IdentityStore} from '../src/server/identity/store.ts';
import {AccountApplication} from '../src/server/identity/application.ts';
import {readIdentityConfig} from '../src/server/identity/config.ts';
import {StrategyStore} from '../src/server/strategy/store.ts';
import {StrategyService} from '../src/server/strategy/service.ts';
import {createStrategyRuntimeFactory} from '../src/server/strategy/runtime.ts';

test('protected strategy API isolates owners, rejects CSRF and closes old public data routes',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'strategy-api-'));writeFileSync(join(dir,'index.html'),'workspace shell');
 const identities=new IdentityStore(':memory:','d'.repeat(64));const account=new AccountApplication(identities,readIdentityConfig({},8000),async()=>{});
 const registry=new StrategyStore(':memory:');const service=new StrategyService(registry,createStrategyRuntimeFactory(dir,{source:{collect:async()=>({tokens:[],reports:[]})},judge:{configured:false,evaluate:async()=>{throw Error('unused');}},quotes:{collect:async()=>{throw Error('unused');}},intervalMs:60000}));
 const server=createApplicationServer(dir,undefined,account,service);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const address=server.address();if(!address||typeof address==='string')throw Error('port');const origin=`http://127.0.0.1:${address.port}`;account.config.origin=origin;
 const cookie=(email:string)=>{const c=identities.requestChallenge(email,email,Date.now(),'register');const s=identities.verify(c.id,email,c.code,Date.now(),'register');return 'ai_session='+s.token;};
 const a=cookie('a@example.com'),b=cookie('b@example.com');
 const call=(path:string,token='',body?:unknown,requestOrigin=origin)=>fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{Cookie:token,Origin:requestOrigin,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 try{
  assert.equal((await call('/api/strategy/tasks')).status,401);
  assert.equal((await call('/api/observation')).status,401);assert.equal((await call('/api/observation',a)).status,410);
  assert.equal((await call('/api/scenarios',a)).status,410);
  for(const path of ['/workspace','/office','/history'])assert.equal((await call(path)).status,200);
  const body={amount:'250',idempotencyKey:'http-key-123456'};
  assert.equal((await call('/api/strategy/tasks',a,body,'https://evil.test')).status,403);
  assert.equal((await call('/api/strategy/tasks',a,{...body,amount:250})).status,400);
  const started=await call('/api/strategy/tasks',a,body);assert.equal(started.status,201);const {task}=await started.json();
  const retry=await(await call('/api/strategy/tasks',a,body)).json();assert.equal(retry.task.id,task.id);
  assert.equal((await call('/api/strategy/tasks/'+task.id,b)).status,404);
  assert.equal((await call('/api/strategy/tasks/'+task.id+'/stop',b,{})).status,404);
  assert.equal((await(await call('/api/strategy/tasks',b)).json()).tasks.length,0);
  const detail=await(await call('/api/strategy/tasks/'+task.id,a)).json();assert.equal(detail.snapshot.paperAccount.initialCashMicros,250000000);assert.equal(detail.snapshot.paperAccount.ledger.length,1);assert.equal(detail.snapshot.paperAccount.ledger[0].deltaMicros,250000000);
  assert.equal((await call('/api/strategy/tasks/'+task.id+'/stop',a,{})).status,200);
  assert.equal((await call('/api/strategy/tasks',a,{x:'x'.repeat(9000)})).status,413);
 }finally{await new Promise<void>(r=>server.close(()=>r()));await service.close();registry.close();account.close();rmSync(dir,{recursive:true,force:true});}
});

import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createApplicationServer} from '../src/server/index.ts';import {AccountApplication} from '../src/server/identity/application.ts';import {IdentityStore} from '../src/server/identity/store.ts';import {readIdentityConfig} from '../src/server/identity/config.ts';import {FundingStore} from '../src/server/funding/store.ts';import {FundingService} from '../src/server/funding/service.ts';
test('funding API enforces identity and origin, and cannot credit user-supplied amounts',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'funding-api-'));writeFileSync(join(dir,'index.html'),'shell');const identity=new IdentityStore(':memory:','d'.repeat(64));const app=new AccountApplication(identity,readIdentityConfig({},8000),async()=>{});
 const store=new FundingStore(':memory:');const funds=new FundingService(store,{networks:[]});const server=createApplicationServer(dir,undefined,app,undefined,funds);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const port=server.address();if(!port||typeof port==='string')throw Error('port');const origin=`http://127.0.0.1:${port.port}`;app.config.origin=origin;
 const c=identity.requestChallenge('a@example.com','a',Date.now(),'register');const user=identity.verify(c.id,'a@example.com',c.code,Date.now(),'register');const cookie='ai_session='+user.token;
 try{
  assert.equal((await fetch(origin+'/api/funding')).status,401);
  const own=await fetch(origin+'/api/funding',{headers:{Cookie:cookie}});assert.equal(own.status,200);assert.equal((await own.json()).assets.length,4);
  assert.equal((await fetch(origin+'/api/funding/deposits',{method:'POST',headers:{Cookie:cookie,Origin:'https://bad.example','Content-Type':'application/json'},body:'{}'})).status,403);
  const forged=await fetch(origin+'/api/funding/deposits',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({network:'ethereum',symbol:'USDC',hash:'0x'+'a'.repeat(64),units:'1000000',userId:'someone'})});assert.equal(forged.status,503);
  assert.equal(funds.view(user.user.id).records.length,0);
 }finally{await new Promise<void>(r=>server.close(()=>r()));await funds.stop();store.close();app.close();rmSync(dir,{recursive:true,force:true});}
});

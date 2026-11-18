import {request} from 'node:http';
import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {createApplicationServer} from '../src/server/index.ts';import {AccountApplication} from '../src/server/identity/application.ts';import {IdentityStore} from '../src/server/identity/store.ts';import {readIdentityConfig} from '../src/server/identity/config.ts';
test('local document aliases redirect to configured origin while APIs and foreign hosts stay protected',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'local-origin-'));await writeFile(join(dir,'index.html'),'shell');
 const app=new AccountApplication(new IdentityStore(':memory:','a'.repeat(64)),readIdentityConfig({},8000),async()=>{});const server=createApplicationServer(dir,undefined,app);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const addr=server.address();if(!addr||typeof addr==='string')throw Error();const origin=`http://127.0.0.1:${addr.port}`;app.config.origin=origin;
 const call=(path:string,host:string,method='GET')=>new Promise<{status:number;headers:Headers}>((resolve,reject)=>{const r=request(origin+path,{method,headers:{Host:host}},response=>{response.resume();response.on('end',()=>resolve({status:response.statusCode!,headers:new Headers(Object.fromEntries(Object.entries(response.headers).filter(([,v])=>typeof v==='string') as [string,string][]))}));});r.on('error',reject);r.end();});
 try{
  const redirected=await call('/workspace?task=test',`localhost:${addr.port}`);assert.equal(redirected.status,307);assert.equal(redirected.headers.get('location'),origin+'/workspace?task=test');
  assert.equal((await call('/api/account/session',`localhost:${addr.port}`)).status,403);
  assert.equal((await call('/api/account/session',`127.0.0.1:${addr.port}`)).status,200);
  for(const host of ['attacker.example:'+addr.port,'localhost:12345','127.0.0.1.evil.example:'+addr.port])assert.notEqual((await call('/',host)).status,307);
  assert.notEqual((await call('/',`localhost:${addr.port}`,'POST')).status,307);
  app.config.origin=`http://localhost:${addr.port}`;const reverse=await call('/',`127.0.0.1:${addr.port}`);assert.equal(reverse.headers.get('location'),app.config.origin+'/');
  app.config.origin='https://production.example';assert.notEqual((await call('/',`localhost:${addr.port}`)).status,307);
 }finally{await new Promise<void>(r=>server.close(()=>r()));app.close();await rm(dir,{recursive:true,force:true});}
});

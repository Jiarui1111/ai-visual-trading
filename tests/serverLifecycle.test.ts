import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { shutdownObservation } from '../src/server/lifecycle.ts';

test('shutdown closes the HTTP listener and store even if the last persisted scan fails', async () => {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  let closed = false;
  try {
    await assert.rejects(shutdownObservation(server, { stop: async () => { throw new Error('storage_failure'); } },
      { close: () => { closed = true; } }), /storage_failure/);
    assert.equal(server.listening, false);
    assert.equal(closed, true);
  } finally { if (server.listening) server.close(); }
});

test('all workers settle before store closes even when one stop fails',async()=>{
 const {stopWorkers}=await import('../src/server/lifecycle.ts');let release:()=>void=()=>{};let done=false;
 const waiting=new Promise<void>(r=>{release=()=>{done=true;r();};});let closed=false;
 const server=createServer();const shutdown=shutdownObservation(server,{stop:()=>stopWorkers([{stop:async()=>{throw Error('scan_save_failed');}},{stop:()=>waiting}])},{close:()=>{assert.equal(done,true);closed=true;}});
 await new Promise(r=>setImmediate(r));assert.equal(closed,false);release();await assert.rejects(shutdown,/scan_save_failed/);assert.equal(closed,true);
});

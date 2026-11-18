import test from 'node:test';
import assert from 'node:assert/strict';
import {unitsToMicros,microsToUnits} from '../src/server/funded/amounts.ts';
test('native asset conversion preserves 18 decimal dust and rejects malformed amounts',()=>{
 assert.equal(microsToUnits(1000000000n,18),'1000000000000000000000');
 assert.deepEqual(unitsToMicros('1000000000001',18),{micros:1n,remainderUnits:1n});
 assert.deepEqual(unitsToMicros('1000000',6),{micros:1000000n,remainderUnits:0n});
 for(const bad of ['-1','1.5',' 1','1e6','0'.repeat(79)])assert.throws(()=>unitsToMicros(bad,18));
 assert.throws(()=>microsToUnits(-1n,6));
});
import {DatabaseSync} from 'node:sqlite';
import {fundedSchema,transaction} from '../src/server/funded/schema.ts';
import {FundedLedger} from '../src/server/funded/ledger.ts';
test('funded events replay once, reject conflicts and rollback negative cash',()=>{
 const db=new DatabaseSync(':memory:');fundedSchema(db);const ledger=new FundedLedger(db);
 try{
  transaction(db,()=>ledger.move('t','allocate','allocate',1000000000n,0n,0n,0n,{},1));
  transaction(db,()=>ledger.move('t','allocate','allocate',1000000000n,0n,0n,0n,{},2));
  assert.equal(ledger.balance('t').cash,1000000000n);
  assert.throws(()=>transaction(db,()=>ledger.move('t','allocate','allocate',1n,0n,0n,0n,{},2)));
  assert.throws(()=>transaction(db,()=>ledger.move('t','bad','buy',-1000000001n,0n,0n,0n,{},2)));
  assert.equal(ledger.balance('t').cash,1000000000n);assert.equal(ledger.balance('other').cash,0n);
 }finally{db.close();}
});

import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';
import {FundingLedger} from '../src/server/funding/ledger.ts';
test('legacy deposits migrate without changing cash; freeze, release and spend reconcile exactly',()=>{
 const db=new DatabaseSync(':memory:');db.exec(`CREATE TABLE funding_balances(owner TEXT,network TEXT,symbol TEXT,units TEXT);CREATE TABLE funding_deposits(id TEXT,owner TEXT,network TEXT,symbol TEXT,units TEXT,balance_after TEXT,payload TEXT);
 INSERT INTO funding_balances VALUES('u','ethereum','USDC','10000000');INSERT INTO funding_deposits VALUES('d','u','ethereum','USDC','10000000','10000000','{}');`);
 try{const l=new FundingLedger(db);assert.deepEqual(l.balance('u','ethereum','USDC'),{availableUnits:'10000000',frozenUnits:'0',spentUnits:'0'});
 l.move('f','u','ethereum','USDC',-3000000n,3000000n,0n);assert.equal(l.balance('u','ethereum','USDC').availableUnits,'7000000');
 l.move('s','u','ethereum','USDC',0n,-3000000n,3000000n);assert.deepEqual(l.balance('u','ethereum','USDC'),{availableUnits:'7000000',frozenUnits:'0',spentUnits:'3000000'});
 assert.throws(()=>l.move('bad','u','ethereum','USDC',-8000000n,8000000n,0n));assert.equal(l.balance('u','ethereum','USDC').availableUnits,'7000000');
 const again=new FundingLedger(db);assert.equal(again.balance('u','ethereum','USDC').spentUnits,'3000000');
 }finally{db.close();}
});
test('migration rolls back corrupt legacy balance instead of inventing funds',()=>{
 const db=new DatabaseSync(':memory:');db.exec(`CREATE TABLE funding_balances(owner TEXT,network TEXT,symbol TEXT,units TEXT);CREATE TABLE funding_deposits(id TEXT,owner TEXT,network TEXT,symbol TEXT,units TEXT,balance_after TEXT,payload TEXT);INSERT INTO funding_balances VALUES('u','ethereum','USDC','100');`);
 try{assert.throws(()=>new FundingLedger(db),/ledger_inconsistent/);assert.equal(db.prepare('SELECT units FROM funding_balances').get()!.units,'100');}finally{db.close();}
});

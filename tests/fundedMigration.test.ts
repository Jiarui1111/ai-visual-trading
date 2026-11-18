import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {StrategyStore} from '../src/server/strategy/store.ts';import {FundingStore} from '../src/server/funding/store.ts';import {inspectFundedMigration} from '../src/server/funded/preflight.ts';
test('read-only preflight blocks active legacy capital without importing it',()=>{
 const dir=mkdtempSync(join(tmpdir(),'funded-preflight-')),legacy=join(dir,'strategies.sqlite'),funds=join(dir,'funding.sqlite'),registry=new StrategyStore(legacy),funding=new FundingStore(funds);
 try{const task=registry.create('owner',1000000000,'preflight-old-task',1000).task;assert.equal(inspectFundedMigration(legacy,funds).ready,false);registry.update(task,'stopped',2000);assert.equal(inspectFundedMigration(legacy,funds).ready,true);assert.equal(funding.balance('owner','ethereum','USDC'),'0');assert.throws(()=>inspectFundedMigration(join(dir,'missing'),funds));}finally{registry.close();funding.close();rmSync(dir,{recursive:true,force:true});}
});

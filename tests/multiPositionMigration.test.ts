import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync,readdirSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {fundedFixture} from './fixtures/funded.ts';import {orderFor} from './fixtures/multi.ts';import {reviewNow} from './fixtures/ai.ts';import {FundingStore} from '../src/server/funding/store.ts';import {FundedStrategyStore} from '../src/server/funded/strategyStore.ts';import {FundedTradingStore} from '../src/server/funded/tradingStore.ts';import {openPositions} from '../src/shared/tradingAccount.ts';
test('single-position database upgrades without changing cash and reopens with several holdings',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'multi-migration-'));const path=join(dir,'funding.sqlite');let funding:FundingStore|undefined;
 try{const f=fundedFixture(path);funding=f.funding;const task=f.registry.start('owner',f.input,reviewNow).task;const s=new FundedTradingStore(funding,f.registry,'owner',task.id);const a=await orderFor('AAA');s.fill(s.savePreview(a.run,a.quote,reviewNow).id,reviewNow,a.run);
 funding.db.exec("DROP INDEX funded_open_contract;CREATE UNIQUE INDEX funded_one_position ON funded_positions(task_id) WHERE state='open';DELETE FROM funded_schema_versions;");funding.close();
 funding=new FundingStore(path);let registry=new FundedStrategyStore(funding);let repo=new FundedTradingStore(funding,registry,'owner',task.id);
 assert.equal(repo.snapshot().cashMicros,970000000);assert.equal(openPositions(repo.snapshot()).length,1);assert.equal(readdirSync(join(dir,'backups')).length,1);
 const b=await orderFor('BBB');repo.fill(repo.savePreview(b.run,b.quote,reviewNow).id,reviewNow,b.run);funding.close();
 funding=new FundingStore(path);registry=new FundedStrategyStore(funding);repo=new FundedTradingStore(funding,registry,'owner',task.id);assert.equal(openPositions(repo.snapshot()).length,2);assert.equal(repo.snapshot().cashMicros,940900000);
 assert.equal(readdirSync(join(dir,'backups')).length,1);
 }finally{funding?.close();rmSync(dir,{recursive:true,force:true});}
});

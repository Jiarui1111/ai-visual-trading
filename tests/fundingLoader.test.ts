import test from 'node:test';import assert from 'node:assert/strict';import {FundingLoader} from '../src/client/funding/loader.ts';
test('late funding responses and failures cannot cross an identity change',async()=>{
 let finish!:(v:string)=>void;const loader=new FundingLoader(()=>new Promise<string>(r=>finish=r));loader.setOwner('a');const request=loader.read();loader.setOwner('b');finish('address-a');assert.equal(await request,null);
 let fail!:(e:Error)=>void;const broken=new FundingLoader(()=>new Promise<string>((_,r)=>fail=r));broken.setOwner('a');const late=broken.read();broken.setOwner('');fail(Error('private-a'));assert.equal(await late,null);
});

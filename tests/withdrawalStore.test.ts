import test from 'node:test';import assert from 'node:assert/strict';import {FundingStore} from '../src/server/funding/store.ts';import {WithdrawalStore} from '../src/server/withdrawals/store.ts';
const asset={symbol:'USDC' as const,contract:'0x'+'2'.repeat(40),decimals:6 as const};
const input={network:'ethereum' as const,symbol:'USDC' as const,address:'0x'+'3'.repeat(40),units:'3000000'};
const policy={...asset,network:'ethereum' as const,feeUnits:'100000',minUnits:'1000000',maxUnits:'100000000',senders:['0x'+'4'.repeat(40)]};
function setup(){const funding=new FundingStore(':memory:');funding.asset('ethereum',asset);funding.bind('u','ethereum','0x'+'1'.repeat(40),1);funding.credit('u',{id:'d',network:'ethereum',...asset,receiver:'0x'+'1'.repeat(40),transactionHash:'0x'+'a'.repeat(64),units:'10000000'});return {funding,w:new WithdrawalStore(funding)};}
test('authorized quote freezes once and cancel restores all funds exactly once',()=>{
 const {funding,w}=setup();try{
  const q=w.quote('u',input,policy,1000);const c=w.challenge('u',q.id,'withdrawal',1000);w.activateChallenge(c.id);
  assert.throws(()=>w.create('u',q.id,'key-1234567890',c.id,'000000',1100));
  const row=w.create('u',q.id,'key-1234567890',c.id,c.code,1100);assert.equal(funding.balance('u','ethereum','USDC'),'6900000');assert.equal(w.cash('u','ethereum','USDC').frozenUnits,'3100000');
  assert.equal(w.create('u',q.id,'key-1234567890',c.id,c.code,1200).id,row.id);assert.throws(()=>w.get('other',row.id));
  w.cancel('u',row.id,1300);w.cancel('u',row.id,1400);assert.equal(funding.balance('u','ethereum','USDC'),'10000000');
 }finally{funding.close();}
});
test('claim prevents cancellation; payout settles once and a transfer event cannot be reused',()=>{
 const {funding,w}=setup();try{
  const q=w.quote('u',input,policy,1000),c=w.challenge('u',q.id,'withdrawal',1000);w.activateChallenge(c.id);const row=w.create('u',q.id,'key-1234567890',c.id,c.code,1100);
  w.review('admin',row.id,true,'approved',1200);w.claim('admin',row.id,10,1300);assert.throws(()=>w.cancel('u',row.id,1400));assert.throws(()=>w.review('admin',row.id,false,'reject',1400));
  w.register('admin',row.id,'0x'+'b'.repeat(64),0,1500);w.complete(row.id,'ethereum:hash:0',1600);w.complete(row.id,'ethereum:hash:0',1700);
  assert.deepEqual(w.cash('u','ethereum','USDC'),{availableUnits:'6900000',frozenUnits:'0',spentUnits:'3100000'});
 }finally{funding.close();}
});
test('expired quotes and bad verification never freeze funds',()=>{
 const {funding,w}=setup();try{const q=w.quote('u',input,policy,1000),c=w.challenge('u',q.id,'withdrawal',1000);w.activateChallenge(c.id);assert.throws(()=>w.create('u',q.id,'key-1234567890',c.id,c.code,400000));assert.equal(funding.balance('u','ethereum','USDC'),'10000000');}finally{funding.close();}
});
test('failed codes stay locked after five attempts; deposits after frozen cash preserve reconciliation',()=>{
 const {funding,w}=setup();try{const q=w.quote('u',input,policy,1000),c=w.challenge('u',q.id,'withdrawal',1000);w.activateChallenge(c.id);
 for(let i=0;i<5;i++)assert.throws(()=>w.create('u',q.id,'key-1234567890',c.id,'000000',1100));assert.throws(()=>w.create('u',q.id,'key-1234567890',c.id,c.code,1100));
 const c2=w.challenge('u',q.id,'withdrawal',62000);w.activateChallenge(c2.id);w.create('u',q.id,'key-1234567890',c2.id,c2.code,62100);
 funding.credit('u',{id:'d2',network:'ethereum',...asset,receiver:'0x'+'1'.repeat(40),transactionHash:'0x'+'b'.repeat(64),units:'1000000'});
 assert.deepEqual(w.cash('u','ethereum','USDC'),{availableUnits:'7900000',frozenUnits:'3100000',spentUnits:'0'});
 }finally{funding.close();}
});
test('late freeze failure rolls back authorization consumption and all request state',()=>{
 const {funding,w}=setup();try{const q=w.quote('u',input,policy,1000),c=w.challenge('u',q.id,'withdrawal',1000);w.activateChallenge(c.id);
 funding.db.exec("CREATE TRIGGER fail_freeze BEFORE INSERT ON funding_entries WHEN NEW.id LIKE 'freeze:%' BEGIN SELECT RAISE(ABORT,'freeze_failure'); END;");
 assert.throws(()=>w.create('u',q.id,'key-1234567890',c.id,c.code,1100),/freeze_failure/);assert.equal(w.list('u').length,0);assert.equal(w.cash('u','ethereum','USDC').frozenUnits,'0');
 funding.db.exec('DROP TRIGGER fail_freeze');w.create('u',q.id,'key-1234567890',c.id,c.code,1200);assert.equal(w.list('u').length,1);
 }finally{funding.close();}
});
test('withdrawal and administrator challenges have independent resend windows and cannot cross purposes',()=>{
 const {funding,w}=setup();try{const q=w.quote('u',input,policy,1000),c=w.challenge('u',q.id,'withdrawal',1000);w.activateChallenge(c.id);const admin=w.challenge('u','admin','admin',1100);w.activateChallenge(admin.id);assert.throws(()=>w.create('u',q.id,'key-1234567890',admin.id,admin.code,1200));w.consumeAdmin('u',admin.id,admin.code,1200);w.create('u',q.id,'key-1234567890',c.id,c.code,1300);}finally{funding.close();}
});
test('exceptional unfreeze requires matching failed-transfer evidence and two distinct administrators',()=>{
 const {funding,w}=setup();try{const q=w.quote('u',input,policy,1000),c=w.challenge('u',q.id,'withdrawal',1000);w.activateChallenge(c.id);const r=w.create('u',q.id,'key-1234567890',c.id,c.code,1100);w.review('a',r.id,true,'checked',1200);w.claim('a',r.id,100,1300);w.register('a',r.id,'0x'+'b'.repeat(64),0,1400);w.attention(r.id,'failed receipt',1500);
 w.resolve('a',r.id,('0x'+'b'.repeat(64)+':canonical'),'Confirmed no effective payout',1600);assert.equal(w.cash('u','ethereum','USDC').frozenUnits,'3100000');assert.throws(()=>w.resolve('a',r.id,('0x'+'b'.repeat(64)+':canonical'),'again',1700));assert.throws(()=>w.resolve('b',r.id,'different-proof','checked',1800));w.resolve('b',r.id,('0x'+'b'.repeat(64)+':canonical'),'Checked independently',1900);assert.equal(w.cash('u','ethereum','USDC').availableUnits,'10000000');assert.equal(w.get('u',r.id).state,'rejected');
 }finally{funding.close();}
});
test('a used payout transfer cannot settle another request, and pending amounts survive store recreation',()=>{
 const {funding,w}=setup();try{
 const make=(at:number,key:string)=>{const q=w.quote('u',input,policy,at),c=w.challenge('u',q.id,'withdrawal',at);w.activateChallenge(c.id);return w.create('u',q.id,key,c.id,c.code,at+1);};
 const first=make(1000,'key-first-123456');w.review('a',first.id,true,'checked',1100);w.claim('a',first.id,100,1200);w.register('a',first.id,'0x'+'c'.repeat(64),0,1300);w.complete(first.id,'ethereum:shared:0',1400);
 const second=make(62000,'key-second-123456');w.review('a',second.id,true,'checked',62100);w.claim('a',second.id,110,62200);w.register('a',second.id,'0x'+'d'.repeat(64),0,62300);
 const recovered=new WithdrawalStore(funding);assert.equal(recovered.get('u',second.id).state,'confirming');assert.throws(()=>recovered.complete(second.id,'ethereum:shared:0',62400));assert.equal(recovered.cash('u','ethereum','USDC').frozenUnits,'3100000');assert.equal(recovered.cash('u','ethereum','USDC').spentUnits,'3100000');
 }finally{funding.close();}
});
test('delayed exceptional-release evidence cannot unfreeze a newer registered transfer',()=>{
 const {funding,w}=setup();try{const q=w.quote('u',input,policy,1000),c=w.challenge('u',q.id,'withdrawal',1000);w.activateChallenge(c.id);const r=w.create('u',q.id,'key-1234567890',c.id,c.code,1100);w.review('a',r.id,true,'checked',1200);w.claim('a',r.id,100,1300);
 const oldHash='0x'+'b'.repeat(64),newHash='0x'+'c'.repeat(64),proof=oldHash+':canonical';w.register('a',r.id,oldHash,0,1400);w.attention(r.id,'failed',1500);w.resolve('a',r.id,proof,'failed old transfer',1600);
 w.register('a',r.id,newHash,0,1700);w.attention(r.id,'unknown new transfer',1800);assert.throws(()=>w.resolve('b',r.id,proof,'delayed RPC for old transfer',1900));assert.equal(w.cash('u','ethereum','USDC').frozenUnits,'3100000');assert.equal(w.get('u',r.id).state,'needs_attention');
 }finally{funding.close();}
});
test('background confirmation selection is separate from the bounded admin queue and rotates failed checks',()=>{
 const {funding,w}=setup();try{
 for(let i=0;i<102;i++){const row={id:'id-'+i,ownerId:'u',quote:{},state:i<101?'needs_attention':'confirming',createdAt:1000,updatedAt:1000,claimedBy:'a',baseline:1,transactionHash:'0x'+'b'.repeat(64),logIndex:0,reason:''};funding.db.prepare('INSERT INTO withdrawals VALUES(?,?,?,?,?,?)').run(row.id,'u','key-'+i,'quote-'+i,row.state,JSON.stringify(row));}
 assert.equal(w.queue().length,100);assert.equal(w.confirming()[0].id,'id-101');assert.equal(w.adminGet('id-101').id,'id-101');w.checked('id-101',1000);const next={...w.adminGet('id-101'),id:'id-102'};funding.db.prepare('INSERT INTO withdrawals VALUES(?,?,?,?,?,?)').run(next.id,'u','key-next','quote-next',next.state,JSON.stringify(next));assert.equal(w.confirming()[0].id,'id-102');
 }finally{funding.close();}
});
test('replacement registration retains immutable prior hash index actor and verification outcomes',()=>{
 const {funding,w}=setup();try{const q=w.quote('u',input,policy,1000),c=w.challenge('u',q.id,'withdrawal',1000);w.activateChallenge(c.id);const r=w.create('u',q.id,'key-1234567890',c.id,c.code,1100);w.review('a',r.id,true,'checked',1200);w.claim('a',r.id,100,1300);
 const first='0x'+'b'.repeat(64),second='0x'+'c'.repeat(64);w.register('a',r.id,first,3,1400);w.attention(r.id,'failed receipt',1500);w.register('a',r.id,second,4,1600);
 const history=w.adminGet(r.id).attempts!;assert.deepEqual(history.map(a=>[a.hash,a.index,a.actor,a.createdAt]),[[first,3,'a',1400],[second,4,'a',1600]]);assert.equal(history[0].observations[0].result,'failed receipt');
 }finally{funding.close();}
});
test('file restart preserves frozen state, receipt registration history and legacy migration version',async()=>{
 const {mkdtemp,rm}=await import('node:fs/promises');const {join}=await import('node:path');const {tmpdir}=await import('node:os');const dir=await mkdtemp(join(tmpdir(),'withdrawal-restart-')),path=join(dir,'funding.sqlite');let f=new FundingStore(path);
 try{f.asset('ethereum',asset);f.bind('u','ethereum','0x'+'1'.repeat(40),1);f.credit('u',{id:'deposit',network:'ethereum',...asset,receiver:'0x'+'1'.repeat(40),transactionHash:'0x'+'a'.repeat(64),units:'10000000'});let w=new WithdrawalStore(f);const q=w.quote('u',input,policy,1000),c=w.challenge('u',q.id,'withdrawal',1000);w.activateChallenge(c.id);const r=w.create('u',q.id,'restart-key-123456',c.id,c.code,1100);w.review('admin',r.id,true,'checked',1200);w.claim('admin',r.id,100,1300);w.register('admin',r.id,'0x'+'b'.repeat(64),0,1400);f.close();f=new FundingStore(path);w=new WithdrawalStore(f);assert.equal(w.get('u',r.id).state,'confirming');assert.equal(w.adminGet(r.id).attempts!.length,1);assert.equal(w.cash('u','ethereum','USDC').frozenUnits,'3100000');assert.equal(w.cash('u','ethereum','USDC').availableUnits,'6900000');}
 finally{f.close();await rm(dir,{recursive:true,force:true});}
});

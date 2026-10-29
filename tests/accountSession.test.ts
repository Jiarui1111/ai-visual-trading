import test from 'node:test';
import assert from 'node:assert/strict';
import {AccountSessionLoader} from '../src/client/account/session.ts';
import {unavailableFunding,type AccountSession} from '../src/shared/account.ts';
const guest:AccountSession={authenticated:false,user:null,delivery:'local',funding:unavailableFunding()};
const signed:AccountSession={...guest,authenticated:true,user:{id:'user',email:'a@example.com',createdAt:new Date().toISOString()}};
test('late session reads cannot overwrite a newer authenticated response',async()=>{
 let first!:(s:AccountSession)=>void,second!:(s:AccountSession)=>void;const a=new Promise<AccountSession>(r=>{first=r;}),b=new Promise<AccountSession>(r=>{second=r;});let reads=0;
 const loader=new AccountSessionLoader(()=>++reads===1?a:b);let visible=guest;
 const refresh=async()=>{const s=await loader.read();if(s)visible=s;};
 const old=refresh(),latest=refresh();second(signed);await latest;assert.equal(visible.authenticated,true);first(guest);await old;assert.equal(visible.authenticated,true);
});
test('login and logout invalidate session responses already in flight',async()=>{
 let complete!:(s:AccountSession)=>void;const pending=new Promise<AccountSession>(r=>{complete=r;});const loader=new AccountSessionLoader(()=>pending);
 const read=loader.read();loader.invalidate();complete(signed);assert.equal(await read,null);
});

import test from 'node:test';import assert from 'node:assert/strict';import {isQuote,isWithdrawalSnapshot} from '../src/shared/withdrawals/validation.ts';import {initialWithdrawalForm,withdrawalView} from '../src/client/withdrawals/view.ts';import {WithdrawalController} from '../src/client/withdrawals/main.ts';
test('withdrawal UI rejects forged money and preserves explicit unavailable state',()=>{
 assert.equal(isQuote({totalUnits:'1'}),false);assert.equal(isWithdrawalSnapshot({enabled:true,admin:true,policies:[{}],requests:[]}),false);
 const s=initialWithdrawalForm();const html=withdrawalView(s,null);assert.match(html,/提现暂未开放/);assert.doesNotMatch(html,/data-form="withdrawal-submit"/);
});
test('late private withdrawal snapshot cannot replace the next identity state',async()=>{
 const original=globalThis.fetch;let resolve!:(v:Response)=>void;globalThis.fetch=async()=>new Promise<Response>(r=>{resolve=r;});
 try{const c=new WithdrawalController(()=>{},()=>{},()=>null);c.setOwner('a');c.setOwner('');resolve(Response.json({enabled:true,admin:true,policies:[],requests:[]}));await new Promise<void>(r=>setTimeout(r,0));assert.equal(c.state.snapshot,null);}finally{globalThis.fetch=original;}
});

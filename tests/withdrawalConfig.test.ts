import test from 'node:test';import assert from 'node:assert/strict';import {readWithdrawalConfig} from '../src/server/withdrawals/config.ts';
test('withdrawals default closed, require HTTPS real mail admin senders and exact fee policies',()=>{
 assert.equal(readWithdrawalConfig(undefined,{secure:false,delivery:'local',resendKey:'',mailFrom:''}).enabled,false);
 const settings={admins:['user-a'],policies:[{network:'ethereum',symbol:'USDC',contract:'0x'+'2'.repeat(40),decimals:6,feeUnits:'0',minUnits:'1',maxUnits:'1000000',senders:['0x'+'4'.repeat(40)]}]};
 assert.equal(readWithdrawalConfig(settings,{secure:true,delivery:'resend',resendKey:'key',mailFrom:'test@example.com'}).enabled,true);
 assert.equal(readWithdrawalConfig(settings,{secure:false,delivery:'local',resendKey:'',mailFrom:''}).enabled,false);
 assert.throws(()=>readWithdrawalConfig({...settings,policies:[{...settings.policies[0],feeUnits:'-1'}]},{secure:true,delivery:'resend',resendKey:'key',mailFrom:'a@b.com'}));
});

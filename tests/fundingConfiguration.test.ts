import test from 'node:test';import assert from 'node:assert/strict';
import {inspectFundingConfig} from '../src/server/funding/configuration.ts';
test('configuration diagnosis separates missing, unreadable and invalid funding configuration without exposing contents',()=>{
 assert.deepEqual(inspectFundingConfig(undefined),{status:'not_configured',config:{networks:[]}});
 assert.equal(inspectFundingConfig('/absent',()=>{throw Error('secret file contents');}).status,'unreadable');
 assert.equal(inspectFundingConfig('/config',()=>'{bad').status,'invalid');
 assert.equal(inspectFundingConfig('/config',()=>'{"networks":[]}').status,'empty');
 const valid:{networks:{id:string;rpcUrl:string;confirmations:number;assets:{symbol:string;contract:string;decimals:number}[];receivers:{userId:string;address:string}[]}[]}={networks:[{id:'ethereum',rpcUrl:'https://rpc.example',confirmations:12,assets:[{symbol:'USDC',contract:'0x'+'2'.repeat(40),decimals:6}],receivers:[]}]};
 assert.equal(inspectFundingConfig('/config',()=>JSON.stringify(valid)).status,'addresses_missing');
 valid.networks[0].receivers.push({userId:'a',address:'0x'+'1'.repeat(40)});
 assert.equal(inspectFundingConfig('/config',()=>JSON.stringify(valid)).status,'configured');
});

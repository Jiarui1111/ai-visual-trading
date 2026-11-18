import test from 'node:test';import assert from 'node:assert/strict';import {sourceMessages} from '../src/client/i18n/source.ts';import {dictionaries} from '../src/client/i18n/dictionaries.ts';import {setLocale,trText,tr} from '../src/client/i18n/index.ts';
test('product copy uses formal labels while explicitly separating virtual strategy funds',()=>{
 for(const [key,value] of Object.entries(sourceMessages))assert.doesNotMatch(value,/模拟|模擬|演示|演示版|测试版|測試版|实验|實驗|\bdemo\b/i,key);
 assert.match(sourceMessages['account.paperNote'],/虚拟资金/);assert.match(sourceMessages['account.paperNote'],/不能.*提现|不能提现/);
 assert.match(sourceMessages['funding.note'],/真实|真实充值/);
 assert.equal(sourceMessages['m9ee75c455d'],'策略账户');
 setLocale('en');assert.equal(trText('模拟账户'),tr('m9ee75c455d'));assert.doesNotMatch(dictionaries.en['m9ee75c455d'],/paper|simulat|demo/i);setLocale('zh-Hans');
});

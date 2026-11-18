import test from 'node:test';
import assert from 'node:assert/strict';
import {paperAccountMarkup} from '../src/client/observation/paper.ts';
import {accountView,emptyAccountState} from '../src/client/account/view.ts';
import {paperAccount} from './fixtures/paper.ts';
import {unavailableFunding} from '../src/shared/account.ts';
import {locales} from '../src/client/i18n/locales.ts';
import {setLocale,tr} from '../src/client/i18n/index.ts';

test('simulation drawer routes to owned paper views without a fake shared balance or chain controls',()=>{
 const state=emptyAccountState();state.session={authenticated:true,user:{id:'user',email:'a@example.com',createdAt:new Date().toISOString()},delivery:'local',funding:unavailableFunding()};
 const html=accountView(state);assert.match(html,/data-navigate="\/office"/);assert.match(html,/虚拟资金/);assert.match(html,/data-view="deposit"/);assert.doesNotMatch(html,/0\.00|资金服务待开通/);
});
test('cashflow display preserves signed changes and closes balances without rewriting historical scans',()=>{
 const ledger=[{id:'paper-buy:<img onerror=x>',kind:'buy' as const,deltaMicros:-30000000,feeMicros:89731,balanceAfterMicros:970000000,orderId:'paper-buy:<img onerror=x>',createdAt:'2026-11-02T00:00:00Z'},{id:'initial-deposit',kind:'deposit' as const,deltaMicros:1000000000,feeMicros:0,balanceAfterMicros:1000000000,orderId:null,createdAt:null}];
 try{for(const locale of locales){setLocale(locale.code);const html=paperAccountMarkup({...paperAccount,cashMicros:970000000,ledger},false);
  assert.match(html,/class="paper-ledger"/);assert.ok(html.includes(tr('ledger.title')));assert.match(html,/-\$30/);assert.match(html,/\$970/);assert.doesNotMatch(html,/<img/);
  assert.doesNotMatch(paperAccountMarkup({...paperAccount,ledger},true),/paper-ledger/);
 }}finally{setLocale('zh-Hans');}
});

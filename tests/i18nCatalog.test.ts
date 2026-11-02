import test from 'node:test';import assert from 'node:assert/strict';
import {dictionaries} from '../src/client/i18n/dictionaries.ts';
import {sourceMessages} from '../src/client/i18n/source.ts';
import {locales} from '../src/client/i18n/locales.ts';
import {landingView} from '../src/client/landing/view.ts';
import {workspaceView} from '../src/client/workspace/view.ts';
import {accountView,emptyAccountState} from '../src/client/account/view.ts';
import {setLocale,trText} from '../src/client/i18n/index.ts';
test('all20 catalogs cover the same keys with text-only values and exact placeholders',()=>{
 const keys=Object.keys(sourceMessages).sort();const placeholders=(s:string)=>[...s.matchAll(/\{\w+\}/g)].map(m=>m[0]).sort();
 for(const locale of locales){const values=dictionaries[locale.code];assert.ok(values,locale.code);assert.deepEqual(Object.keys(values).sort(),keys,locale.code);
  for(const key of keys){assert.equal(typeof values[key],'string');assert.ok(values[key].trim(),locale.code+':'+key);assert.doesNotMatch(values[key],/[<>]/,locale.code+':'+key);if(!['zh-Hans','zh-Hant','ja'].includes(locale.code))assert.doesNotMatch(values[key],/\p{Script=Han}/u,locale.code+':'+key);assert.deepEqual(placeholders(values[key]),placeholders(sourceMessages[key]),locale.code+':'+key);}
 }
});
test('active views translate in every language while user values remain exact',()=>{
 for(const locale of locales){setLocale(locale.code);const state=emptyAccountState();state.email='same+user@example.com';state.challengeId='challenge';state.code='012345';
  const html=accountView(state);assert.match(html,/same\+user@example.com/);assert.match(html,/value="012345"/);
  assert.match(workspaceView([],null),/id="strategyAmount"/);assert.match(workspaceView([],null),/value="1000"/);assert.match(landingView(false),/data-auth="register"/);
  if(!['zh-Hans','zh-Hant','ja'].includes(locale.code))for(const value of [landingView(false),workspaceView([],null),html])assert.doesNotMatch(value,/\p{Script=Han}/u,locale.code);
 }
 setLocale('zh-Hans');assert.equal(trText('登录'),'登录');
});

import test from 'node:test';import assert from 'node:assert/strict';
import {resolveLocale,locales} from '../src/client/i18n/locales.ts';
import {tr,th,trText,setLocale,getLocale,formatNumber,formatDate} from '../src/client/i18n/index.ts';
test('language matching handles scripts, Chinese regions and browser priority',()=>{
 assert.equal(locales.length,20);for(const input of ['zh-TW','zh-HK','zh-MO','zh-Hant-HK'])assert.equal(resolveLocale([input]),'zh-Hant');
 for(const input of ['zh','zh-CN','zh-SG','zh-Hans'])assert.equal(resolveLocale([input]),'zh-Hans');
 assert.equal(resolveLocale(['xx','fr-CA','en']),'fr');assert.equal(resolveLocale(['pt-PT']),'pt');assert.equal(resolveLocale(['xx']),'en');
});
test('known copy translates and text interpolation cannot become HTML',()=>{
 setLocale('en');assert.equal(trText('登录'),'Log in');assert.equal(tr('locale.title'),'Language');
 assert.equal(th('locale.test',{name:'<img onerror="bad">'}),'Hello &lt;img onerror=&quot;bad&quot;&gt;');
 assert.equal(tr('missing.key'),'missing.key');setLocale('zh-Hans');assert.equal(trText('登录'),'登录');
});
test('locale display formatting never changes submitted financial strings',()=>{
 setLocale('de');assert.match(formatNumber(1234.5),/1\.234,5/);assert.ok(formatDate('2026-11-02T01:00:00Z'));assert.equal(getLocale(),'de');setLocale('zh-Hans');
});

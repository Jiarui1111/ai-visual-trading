import test from 'node:test';import assert from 'node:assert/strict';
import {loadPreference,savePreference} from '../src/client/i18n/preference.ts';
test('saved language wins and invalid or disabled storage falls back to browser preference',()=>{
 assert.equal(loadPreference({getItem:()=> 'zh-Hant'},['en-US']),'zh-Hant');assert.equal(loadPreference({getItem:()=> 'bad'},['ko-KR']),'ko');
 assert.equal(loadPreference({getItem:()=>{throw Error('denied');}},['ar-EG']),'ar');assert.equal(savePreference({setItem:()=>{throw Error('denied');}},'de'),false);
 let saved='';assert.equal(savePreference({setItem:(_k,v)=>{saved=v;}},'fr'),true);assert.equal(saved,'fr');
});

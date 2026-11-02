import test from 'node:test';import assert from 'node:assert/strict';
import {normalizeAmountInput} from '../src/client/i18n/numberInput.ts';
test('localized decimal keyboards normalize to the same ASCII protocol without grouping inference',()=>{
 for(const value of ['250.25','250,25','٢٥٠٫٢٥','۲۵۰٫۲۵','２５０．２５'])assert.equal(normalizeAmountInput(value),'250.25');
 for(const value of ['1,000','1.000','1 000','1٬000','1.234,56','1e3','0','-1','1000001','250\u202e.25'])assert.throws(()=>normalizeAmountInput(value));
});

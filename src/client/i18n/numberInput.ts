import {parseStrategyAmount} from '../../shared/strategy.ts';
/** Accept decimal-keyboard variants only; never infer or remove thousands separators. */
export function normalizeAmountInput(value:string):string{
 const normalized=value.normalize('NFKC').trim().replace(/[\u0660-\u0669\u06f0-\u06f9]/g,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)>=0x06f0?0x06f0:0x0660))).replace(/[\u066b,]/g,'.');
 parseStrategyAmount(normalized);return normalized;
}

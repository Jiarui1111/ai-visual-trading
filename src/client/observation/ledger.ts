import type {PaperLedgerEntry} from '../../shared/paperLedger.ts';
import {PAPER_LEDGER_LIMIT} from '../../shared/paperLedger.ts';
import {th,tr,getLocale} from '../i18n/index.ts';
import {escapeHtml as e} from '../render/html.ts';
const cash=(value:number)=>'$'+(Math.abs(value)/1e6).toLocaleString(getLocale(),{maximumFractionDigits:6});

export function paperLedgerMarkup(ledger?:PaperLedgerEntry[]):string {
  return `<section class="paper-ledger" aria-labelledby="paperLedgerTitle"><h4 id="paperLedgerTitle">${th('ledger.title')}</h4>
    <p class="ledger-note">${th('ledger.note',{count:PAPER_LEDGER_LIMIT})}</p>
    ${ledger?.length?`<ol class="ledger-list">${ledger.map(entry=>`<li class="ledger-entry">
      <div class="ledger-heading"><b>${e(entry.kind==='deposit'?tr('ledger.initial'):tr(entry.kind==='buy'?'m85e1e8226a':'m747734b1c6'))}</b><time${entry.createdAt?` datetime="${e(entry.createdAt)}"`:''}>${e(entry.createdAt?new Date(entry.createdAt).toLocaleString(getLocale(),{hour12:false}):'—')}</time></div>
      <strong class="ledger-delta ${entry.deltaMicros<0?'negative':'positive'}" dir="ltr">${entry.deltaMicros<0?'-':'+'}${e(cash(entry.deltaMicros))}</strong>
      <dl><div><dt>${th('ma8c470dbab')}</dt><dd dir="ltr">${e(cash(entry.feeMicros))}</dd></div><div><dt>${th('ledger.balance')}</dt><dd dir="ltr">${e(cash(entry.balanceAfterMicros))}</dd></div></dl>
    </li>`).join('')}</ol>`:`<p class="empty-copy">${th('m8889961804')}</p>`}
  </section>`;
}

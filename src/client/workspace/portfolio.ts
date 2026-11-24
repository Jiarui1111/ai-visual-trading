import {openPositions,positionRisk} from '../../shared/tradingAccount.ts';
import type {PaperPosition} from '../../shared/paperTrading.ts';
import type {StrategyDetail} from '../../shared/strategy.ts';
import {accountEquity,activeStrategy} from '../../shared/strategy.ts';
import {th,tr,getLocale} from '../i18n/index.ts';
import {escapeHtml as e} from '../render/html.ts';
import {PAPER_ENTRY_POLICY} from '../../shared/paperPolicy.ts';
import {paperOrdersMarkup} from '../observation/paper.ts';

const cash=(micros:number)=>'$'+(micros/1e6).toLocaleString(getLocale(),{minimumFractionDigits:2,maximumFractionDigits:2});
const signed=(value:number)=>`${value>0?'+':value<0?'-':''}${cash(Math.abs(value))}`;
const tone=(value:number)=>value>0?'positive':value<0?'negative':'neutral';
const price=(pico:string)=>'$'+(Number(pico)/1e12).toLocaleString(getLocale(),{maximumSignificantDigits:8});
const quantity=(atoms:string)=>{
 const digits=atoms.padStart(19,'0');return `${digits.slice(0,-18)}.${digits.slice(-18)}`.replace(/\.?0+$/,'');
};
const field=(label:string,value:string)=>`<div><dt>${th('office.'+label)}</dt><dd dir="ltr">${e(value)}</dd></div>`;
const shortAddress=(value:string)=>value.length>18?`${value.slice(0,9)}…${value.slice(-6)}`:value;

function positionCard(detail:StrategyDetail,position:PaperPosition,now:number):string{
 const account=detail.snapshot.paperAccount!,risk=positionRisk(account,position.id),a=risk?.assessment;
 const age=a?now-Date.parse(a.quote.fetchedAt):Infinity;
 const fresh=!!a&&a.positionId===position.id&&['holding','signal'].includes(risk!.status)&&age>=0&&age<=PAPER_ENTRY_POLICY.quoteAgeMs;
 const profit=fresh?a!.pnlMicros:null;
 const pending=detail.fundedAccount?.pendingSellPositionIds?.includes(position.id)||detail.fundedAccount?.control==='sell';
 const canSell=Boolean(detail.fundedAccount)&&activeStrategy(detail.task)&&detail.task.state!=='stopping';
 const sell=canSell?`<button type="button" class="position-sell" data-sell-task="${e(detail.task.id)}" data-sell-position="${e(position.id)}"${pending?' disabled':''}>${th(pending?'funded.pending':'funded.sell')}</button>`:'';
 const timestamp=fresh?`<time datetime="${e(a!.quote.fetchedAt)}">${th('office.updated')} · ${e(new Date(a!.quote.fetchedAt).toLocaleString(getLocale(),{hour12:false}))}</time>`:`<span class="position-quote-warning">${th(a&&age>PAPER_ENTRY_POLICY.quoteAgeMs?'office.stale':'office.unpriced')}</span>${a?`<time datetime="${e(a.quote.fetchedAt)}">${th('office.updated')} · ${e(new Date(a.quote.fetchedAt).toLocaleString(getLocale(),{hour12:false}))}</time>`:''}`;
 return `<article class="office-position-row"><div class="office-position-token"><span class="token-icon" aria-hidden="true"><span class="token-monogram">${e(position.symbol.slice(0,2).toUpperCase())}</span>${position.imageUrl?`<img class="token-image" src="${e(position.imageUrl)}" alt="" data-token-image loading="lazy" decoding="async">`:''}</span><div class="office-position-token-copy"><h3 dir="auto">${e(position.symbol)}</h3><span>SOLANA · ${th('office.held')}</span><code class="position-contract" dir="ltr" title="${e(position.tokenId)}">${e(shortAddress(position.tokenId.replace(/^solana:/,'')))}</code></div></div>
 <dl class="position-fields">${field('cost',cash(position.costMicros))}${field('value',fresh?cash(a!.creditMicros):'—')}<div class="office-position-price"><span><small>${th('office.entry')}</small><strong dir="ltr">${price(position.executionPricePicoUsd)}</strong></span><span><small>${th('office.price')}</small><strong dir="ltr">${fresh?price(a!.quote.pricePicoUsd):'—'}</strong></span></div>${field('quantity',quantity(position.quantityAtoms))}</dl>
 <div class="position-profit ${profit===null?'unpriced':tone(profit)}"><span>${th('office.pnl')}</span><strong dir="ltr">${profit===null?'—':e(signed(profit))}</strong><small dir="ltr">${profit===null?'—':`${profit>0?'+':''}${(profit/position.costMicros*100).toLocaleString(getLocale(),{minimumFractionDigits:2,maximumFractionDigits:2})}%`}</small></div><div class="office-position-action">${sell}</div><div class="office-position-update">${timestamp}<span>${th('office.net')}</span></div></article>`;
}
/** Current holdings do not depend on the selected historical scan. */
export function officePortfolio(detail:StrategyDetail,now=Date.now()):string {
 const account=detail.snapshot.paperAccount;if(!account)return '';
 const positions=openPositions(account),funded=detail.fundedAccount,canStop=activeStrategy(detail.task)&&detail.task.state!=='stopping';
 return `<section class="portfolio-panel" aria-labelledby="portfolioTitle"><header class="portfolio-heading"><div><span class="ws-eyebrow">PORTFOLIO / 01</span><h2 id="portfolioTitle">${th('office.positions')}<span class="position-count">${positions.length.toString().padStart(2,'0')}</span></h2></div><span class="portfolio-context">${th(funded?'funded.mode':'office.virtual')}</span></header>
 <div class="position-table-head" aria-hidden="true"><span></span><span>${th('office.cost')}</span><span>${th('office.value')}</span><span>${th('office.entry')} / ${th('office.price')}</span><span>${th('office.quantity')}</span><span>${th('office.pnl')}</span><span></span></div>
 <div class="positions-list">${positions.length?positions.map(p=>positionCard(detail,p,now)).join(''):`<div class="position-empty"><span class="position-empty-mark" aria-hidden="true">⌁</span><div><h3>${th(canStop?'office.empty':'office.flat')}</h3><p>${th(canStop?'office.wait':'office.closed')}</p></div><span class="flat-badge">${th('office.flat')}</span></div>`}</div>
 ${positions.length?`<div class="portfolio-controls">${canStop?`<button type="button" class="position-exit" data-stop-task="${e(detail.task.id)}"><span aria-hidden="true">↗</span>${th('office.exit')}</button><p>${th('office.exitNote')}</p>`:detail.task.state==='stopping'?`<span class="position-exiting" role="status">${th('office.stopping')}</span>`:''}</div>`:''}
 <p class="portfolio-footnote">${th(funded?.settledAt?'funded.settled':'office.current')}</p></section>
 <section class="live-trades-panel" aria-labelledby="liveTradesTitle"><header class="portfolio-heading"><div><span class="ws-eyebrow">EXECUTIONS / 02</span><h2 id="liveTradesTitle">${th('office.trades')}<span class="position-count">${account.fills.length+(account.sales?.length??0)}</span></h2></div><span class="portfolio-context">${th('office.activity')}</span></header><div class="live-trades-list">${paperOrdersMarkup(account,false,true)}</div></section>`;
}

export function officeMetrics(detail:StrategyDetail,now=Date.now()):string {
 const a=detail.snapshot.paperAccount;if(!a)return '';
 const positions=openPositions(a),unpriced=positions.filter(p=>accountEquity({...a,positions:[p]},now)===null).length;
 const equity=accountEquity(a,now),pnl=equity===null?null:equity-a.initialCashMicros;
 const values=[
  [tr(detail.fundedAccount?.settledAt?'funded.finalValue':'m55356004e0'),equity===null?'—':cash(equity),tr('m7fca038cfb'),''],
  [tr(detail.fundedAccount?.settledAt?'funded.currentFunds':detail.fundedAccount?'funded.cash':'m9cb8bddb5f'),cash(detail.fundedAccount?.settledAt?0:a.cashMicros),tr(detail.fundedAccount?'funded.mode':'office.virtual'),''],
  [tr('m66a40ce004'),pnl===null?'—':signed(pnl),pnl===null?`${tr('office.unpriced')} · ${unpriced}/${positions.length}`:(pnl/a.initialCashMicros*100).toLocaleString(getLocale(),{maximumFractionDigits:2})+'%',pnl===null?'':tone(pnl)],
  [tr('md946d426cc'),positions.length?equity===null?'—':cash(equity-a.cashMicros):cash(0),positions.length?tr('office.positionCount',{count:positions.length}):tr('office.flat'),''],
 ];
 return `<div class="workspace-metrics">${values.map(([label,value,note,color])=>`<article><span>${e(label)}</span><strong class="${color}" dir="ltr">${e(value)}</strong><small>${e(note)}</small></article>`).join('')}</div>`;
}

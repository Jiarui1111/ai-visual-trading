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

/** Current account state only: scan-history selection must not change holdings. */
export function officePortfolio(detail:StrategyDetail,now=Date.now()):string {
 const account=detail.snapshot.paperAccount;if(!account)return '';
 const position=account.position,eq=accountEquity(account,now),a=account.risk?.assessment;
 const fresh=position!==null&&eq!==null;
 const profit=fresh?eq!-account.cashMicros-position!.costMicros:null;
 const funded=detail.fundedAccount;
 const canStop=activeStrategy(detail.task)&&detail.task.state!=='stopping';
 const sell=funded&&position&&canStop?`<button type="button" class="position-sell" data-sell-task="${e(detail.task.id)}" data-sell-position="${e(position.id)}"${funded.control==='sell'?' disabled':''}>${th(funded.control==='sell'?'funded.pending':'funded.sell')}</button>`:'';
 const control=sell+(canStop&&position?`<button type="button" class="position-exit" data-stop-task="${e(detail.task.id)}"><span aria-hidden="true">↗</span>${th('office.exit')}</button><p>${th('office.exitNote')}</p>`:detail.task.state==='stopping'&&position?`<span class="position-exiting" role="status">${th('office.stopping')}</span>`:'');
 const timestamp=fresh?`<time datetime="${e(a!.quote.fetchedAt)}">${th('office.updated')} · ${e(new Date(a!.quote.fetchedAt).toLocaleString(getLocale(),{hour12:false}))}</time>`:`<span class="position-quote-warning">${th(a&&a.positionId===position?.id&&now-Date.parse(a.quote.fetchedAt)>PAPER_ENTRY_POLICY.quoteAgeMs?'office.stale':'office.unpriced')}</span>`;
 return `<section class="portfolio-panel" aria-labelledby="portfolioTitle"><header class="portfolio-heading"><div><span class="ws-eyebrow">PORTFOLIO / 01</span><h2 id="portfolioTitle">${th('office.positions')}<span class="position-count">${position?'01':'00'}</span></h2></div><span class="portfolio-context">${th(funded?'funded.mode':'office.virtual')}</span></header>
 ${position?`<article class="position-card"><div class="position-identity"><span class="token-monogram" aria-hidden="true">${e(position.symbol.slice(0,2).toUpperCase())}</span><div><h3 dir="auto">${e(position.symbol)}</h3><span>SOLANA <i>·</i> ${th('office.held')}</span></div><div class="position-profit ${profit===null?'unpriced':tone(profit)}"><span>${th('office.pnl')}</span><strong dir="ltr">${profit===null?'—':e(signed(profit))}</strong><small dir="ltr">${profit===null?'—':`${profit>0?'+':''}${(profit/position.costMicros*100).toLocaleString(getLocale(),{minimumFractionDigits:2,maximumFractionDigits:2})}%`}</small></div></div>
 <dl class="position-fields">${field('cost',cash(position.costMicros))}${field('value',fresh?cash(a!.creditMicros):'—')}${field('entry',price(position.executionPricePicoUsd))}${field('price',fresh?price(a!.quote.pricePicoUsd):'—')}${field('quantity',quantity(position.quantityAtoms))}${field('realized',signed(account.realizedPnlMicros??0))}</dl><footer class="position-footer"><div>${timestamp}<p>${th('office.net')}</p></div><div class="position-intervention">${control}</div></footer></article>`:
 `<div class="position-empty"><span class="position-empty-mark" aria-hidden="true">⌁</span><div><h3>${th(activeStrategy(detail.task)&&detail.task.state!=='stopping'?'office.empty':'office.flat')}</h3><p>${th(activeStrategy(detail.task)&&detail.task.state!=='stopping'?'office.wait':'office.closed')}</p></div><span class="flat-badge">${th('office.flat')}</span></div>`}
 <p class="portfolio-footnote">${th(funded?.settledAt?'funded.settled':'office.current')}</p></section>
 <section class="live-trades-panel" aria-labelledby="liveTradesTitle"><header class="portfolio-heading"><div><span class="ws-eyebrow">EXECUTIONS / 02</span><h2 id="liveTradesTitle">${th('office.trades')}<span class="position-count">${account.fills.length+(account.sales?.length??0)}</span></h2></div><span class="portfolio-context">${th('office.activity')}</span></header><div class="live-trades-list">${paperOrdersMarkup(account,false)}</div></section>`;
}

export function officeMetrics(detail:StrategyDetail,now=Date.now()):string {
 const a=detail.snapshot.paperAccount;if(!a)return '';
 const equity=accountEquity(a,now),pnl=equity===null?null:equity-a.initialCashMicros;
 const values=[
  [tr(detail.fundedAccount?.settledAt?'funded.finalValue':'m55356004e0'),equity===null?'—':cash(equity),tr('m7fca038cfb'),''],
  [tr(detail.fundedAccount?.settledAt?'funded.currentFunds':detail.fundedAccount?'funded.cash':'m9cb8bddb5f'),cash(detail.fundedAccount?.settledAt?0:a.cashMicros),tr(detail.fundedAccount?'funded.mode':'office.virtual'),''],
  [tr('m66a40ce004'),pnl===null?'—':signed(pnl),pnl===null?tr('office.unpriced'):(pnl/a.initialCashMicros*100).toLocaleString(getLocale(),{maximumFractionDigits:2})+'%',pnl===null?'':tone(pnl)],
  [tr('md946d426cc'),a.position?equity===null?'—':cash(equity-a.cashMicros):cash(0),a.position?.symbol??tr('office.flat'),''],
 ];
 return `<div class="workspace-metrics">${values.map(([label,value,note,color])=>`<article><span>${e(label)}</span><strong class="${color}" dir="ltr">${e(value)}</strong><small>${e(note)}</small></article>`).join('')}</div>`;
}

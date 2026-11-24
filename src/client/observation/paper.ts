import {openPositions,positionRisk} from '../../shared/tradingAccount.ts';
import {accountEquity} from '../../shared/strategy.ts';
import {paperLedgerMarkup} from './ledger.ts';
import {tr,th,trText,getLocale,formatNumber,formatDate} from '../i18n/index.ts';
import type {ObservationEvent} from '../../shared/observation.ts';
import {PAPER_ENTRY_POLICY} from '../../shared/paperPolicy.ts';
import type { PaperAccountSnapshot, PaperEntryResult } from '../../shared/paperTrading.ts';
import { escapeHtml } from '../render/html.ts';

const dollars = (micros: number): string => `$${(micros / 1e6).toLocaleString(getLocale(), { maximumFractionDigits: 6 })}`;
const signedDollars = (micros: number): string => micros > 0 ? `+${dollars(micros)}` : micros < 0 ? `-${dollars(Math.abs(micros))}` : dollars(0);
const rows = (values: [string, string][]): string => values.map(([label, value]) => `<div class="evidence-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('');
const quantity = (atoms: string): string => {
  const digits = atoms.padStart(19, '0');
  return `${digits.slice(0, -18)}.${digits.slice(-18)}`.replace(/\.?0+$/, '');
};

export function paperAccountMarkup(account: PaperAccountSnapshot, historical: boolean, now=Date.now()): string {
  if (historical) return `<div class="empty-copy">${(th("m427050b7a2"))}</div>`;
  const positions=openPositions(account),position=positions[0];
  const risk=position?positionRisk(account,position.id):account.risk,assessment=risk?.assessment;
  const fresh=Boolean(positions.length===1 && position && assessment?.positionId===position.id && ['holding','signal'].includes(risk!.status) && now>=Date.parse(assessment!.quote.fetchedAt) && now-Date.parse(assessment!.quote.fetchedAt)<=PAPER_ENTRY_POLICY.quoteAgeMs);
  return rows([
    [tr("m6adb5c2f3f"), tr("m86a09b85cb")], [tr("m9fd5966fa9"), dollars(account.initialCashMicros)],
    [tr("m9cb8bddb5f"), dollars(account.cashMicros)], [tr("m05b16c3949"), dollars(positions.reduce((sum,p)=>sum+p.costMicros,0))],
    [tr("md32ee9b3a9"), position ? positions.map(p=>`${p.symbol} · ${quantity(p.quantityAtoms)}`).join(' / ') : tr("m0dc4c2cf36")],
    [tr("mff798a8e2f"), tr("mc15e38ce68",{"0":(account.fills.length),"1":(account.sales?.length??0)})],
    [tr("m4f026ec5f4"), account.autoExecution?tr("mce95290315"):tr("mdb6149e9c4")],
    [tr("m01f70759cc"), dollars(account.realizedPnlMicros??0)],
    [tr("mb3a45aa25d"), tr("me9e0e5072d")],
    [tr("m9af0cf7c9e"), risk ? `${riskLabel(risk.status)}${assessment&&risk.status!=='error'?` · ${exitLabel(assessment.reason)}`:''}${risk.code?` · ${risk.code}`:''}`:tr("m02070bf985")],
    [tr("m14f64017b2"), risk?.checkedAt??'—'],
    ...(fresh?[
      [tr("mbae8a64f8a"),dollars(assessment!.creditMicros)], [tr("m1b2591b984"),dollars(assessment!.pnlMicros)],
      [tr("m0819648129"),assessment!.quote.fetchedAt],
    ] as [string,string][] : [
      [tr("m8a626f58ac"),position?tr("m548e17821c"):tr("mc7464e60a8")],
      ...(position && assessment?.positionId===position.id ? [
        [tr("m725efce2b7"),assessment.quote.fetchedAt],
        [tr("m45f9e17f60"),`$${(Number(assessment.quote.pricePicoUsd)/1e12).toLocaleString(getLocale(),{maximumSignificantDigits:12})}`],
        [tr("md574733f5e"),dollars(assessment.creditMicros)],
        [tr("m3c71adfbc9"),tr("m2e52daf6ca")],
      ] : []),
    ] as [string,string][]),
  ]) + paperLedgerMarkup(account.ledger);
}

export function paperEntryMarkup(result?: PaperEntryResult): string {
  if (!result) return '';
  if (result.status === 'blocked') return rows([[tr("m4395e736a4"), result.reason], [tr("m02d6282b3c"), result.code]]);
  const p = result.plan;
  if(result.status==='filled')return `<section class="paper-preview"><h3>${(th("m3c78648d90"))}</h3>${(rows([[tr("m4a07881d15"),p.symbol],[tr("m6a0d7590dc"),result.fill.createdAt],[tr("mafc4e1d76c"),dollars(result.fill.debitMicros)],[tr("ma8c470dbab"),dollars(result.fill.feeMicros)],[tr("m5bffd9af3e"),quantity(result.fill.quantityAtoms)],[tr("m6320b4a872"),result.reason]]))}</section>`;
  return `<section class="paper-preview"><h3>${(th("mde4523de7b"))}</h3>${(rows([
    [tr("m4a07881d15"), p.symbol], [tr("mcf480120d5"), p.policyVersion], [tr("me555907c31"), result.reason],
    [tr("m4a6fe159c8"), tr("m16652afccd")],
    [tr("m360eec8dec"), String(p.sizeFactor)], [tr("m8eaa5be26a"), dollars(p.budgetMicros)],
    [tr("m9a0282b316"), dollars(p.notionalMicros)], [tr("m3c7df446b0"), dollars(p.feeMicros)],
    [tr("m136df56be1"), dollars(p.debitMicros)], [tr("m00a4866279"), tr("m1dd9d7bc90")],
    [tr("m4028c79420"), quantity(p.quantityAtoms)], [tr("m7315a0a0ab"), p.quote.fetchedAt],
    [tr("md283b59417"), tr("m71fc42b254")],
  ]))}</section>`;
}

export const exitLabel=(reason:string):string=>({hold:tr("m0921ad9728"),stop_loss:tr("m5331a0a346"),take_profit:tr("m63adcc562a"),max_hold:tr("m65c2651317"),manual_stop:tr("m601e6d2bac")}[reason]??reason);
const riskLabel=(status:string):string=>({flat:tr("mc741c7a746"),holding:tr("me23dcee71d"),signal:tr("md875513f99"),sold:tr("m15299e70fe"),blocked:tr("m8f31a776d5"),error:tr("m4f6f06254d")}[status]??status);
const orderToken=(symbol:string,imageUrl:string|undefined,showImage:boolean):string=>showImage
 ? `<span class="order-token-icon" aria-hidden="true"><span>${escapeHtml(symbol.slice(0,2).toUpperCase())}</span>${imageUrl?`<img src="${escapeHtml(imageUrl)}" alt="" data-token-image loading="lazy" decoding="async">`:''}</span>`:'';
export function paperOrdersMarkup(account:PaperAccountSnapshot|undefined,historical:boolean,showTokenImages=false):string {
 if(historical)return `<div class="order-empty">${(th("ma3575b2353"))}</div>`;
 if(!account)return `<div class="order-empty">${(th("m46a4cabf48"))}</div>`;
 const entries=[...account.fills.map(f=>({time:f.createdAt,id:f.id,markup:showTokenImages
  ?`<article class="office-execution-row buy"><div class="office-execution-asset">${orderToken(f.symbol,f.imageUrl,true)}<span><strong>${escapeHtml(f.symbol)} ${th("m85e1e8226a")}</strong><time>${escapeHtml(new Date(f.createdAt).toLocaleString(getLocale(),{hour12:false}))}</time></span></div><div><small>${th("me679096865")}</small><strong>${dollars(f.debitMicros)}</strong></div><div><small>${th("mae37c7aa72")}</small><strong>${dollars(f.feeMicros)}</strong></div><div><small>${th("mdd73c47d7b")}</small><strong>—</strong></div></article>`
  :`<div class="order-row"><span>${(escapeHtml(f.createdAt))} ${(th("m85e1e8226a"))} ${(escapeHtml(f.symbol))}</span><strong>${(th("me679096865"))} ${(dollars(f.debitMicros))} ${(th("mae37c7aa72"))} ${(dollars(f.feeMicros))}</strong></div>`})),
  ...(account.sales??[]).map(s=>({time:s.createdAt,id:s.id,markup:showTokenImages
   ?`<article class="office-execution-row sell"><div class="office-execution-asset">${orderToken(s.symbol,s.imageUrl,true)}<span><strong>${escapeHtml(s.symbol)} ${(th("m747734b1c6"))} · ${exitLabel(s.reason)}</strong><time>${escapeHtml(new Date(s.createdAt).toLocaleString(getLocale(),{hour12:false}))}</time></span></div><div><small>${th("maa0c22bf14")}</small><strong>${dollars(s.creditMicros)}</strong></div><div><small>${th("mae37c7aa72")}</small><strong>${dollars(s.feeMicros)}</strong></div><div><small>${th("mdd73c47d7b")}</small><strong class="${s.pnlMicros>=0?'positive':'negative'}">${signedDollars(s.pnlMicros)}</strong></div></article>`
   :`<div class="order-row sell"><span>${(escapeHtml(s.createdAt))} ${(th("m747734b1c6"))} ${(escapeHtml(s.symbol))} · ${(exitLabel(s.reason))}</span><strong>${(th("maa0c22bf14"))} ${(dollars(s.creditMicros))} ${(th("mae37c7aa72"))} ${(dollars(s.feeMicros))} ${(th("mdd73c47d7b"))} ${(dollars(s.pnlMicros))}</strong></div>`}))];
 return entries.sort((a,b)=>b.time.localeCompare(a.time)||b.id.localeCompare(a.id)).map(e=>e.markup).join('')||`<div class="order-empty">${(th("m5aff8c8cef"))}</div>`;
}
export function paperRiskRoleState(account:PaperAccountSnapshot|undefined) {
 if(!account)return null;
 const held=openPositions(account),current=held.map(p=>positionRisk(account,p.id)).filter((r):r is import('../../shared/paperTrading.ts').PaperRiskState=>!!r);
 const priority={error:5,blocked:4,signal:3,holding:2,sold:1,flat:0};
 const risk=current.sort((a,b)=>priority[b.status]-priority[a.status])[0]??account.risk??Object.values(account.positionRisks??{}).sort((a,b)=>Date.parse(b.checkedAt)-Date.parse(a.checkedAt))[0];
 if(!risk)return null;
 const label=riskLabel(risk.status),title=`${label}${risk.assessment&&risk.status!=='error'?` · ${exitLabel(risk.assessment.reason)}`:''}`;
 const event:ObservationEvent={id:'current-paper-risk',time:risk.checkedAt,role:'RISK',status:risk.status==='error'?'error':risk.status==='blocked'||risk.status==='signal'?'blocked':'completed',title,description:tr("m11c01af618",{"0":(risk.code??tr("mb85ddb4f8c"))})};
 return {label,active:false,title,event};
}

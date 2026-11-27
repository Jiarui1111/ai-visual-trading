import {accountIcon,tokenIcon,networkIcon} from '../account/icons.ts';
import QRCode from 'qrcode';
import {th,tr,getLocale} from '../i18n/index.ts';import {escapeHtml as e} from '../render/html.ts';
import {FUNDING_NETWORKS,formatUnits,normalizeAddress,type FundingView,type FundingNetwork,type FundingSymbol} from '../../shared/funding/types.ts';
export const networkNames:Record<FundingNetwork,string>={ethereum:'Ethereum',bsc:'BSC'};
export function qrSource(address:string,network:FundingNetwork):string {
 normalizeAddress(network,address);const qr=QRCode.create(address,{errorCorrectionLevel:'M'});const size=qr.modules.size;let path='';
 for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(qr.modules.get(y,x))path+=`M${x+4} ${y+4}h1v1h-1z`;
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size+8} ${size+8}" shape-rendering="crispEdges"><path fill="white" d="M0 0h${size+8}v${size+8}H0z"/><path fill="black" d="${path}"/></svg>`);
}
export function fundingOverview(value:FundingView|null|undefined,withdrawalsEnabled=false):string {
 return `<section class="funding-summary"><header><h3>${accountIcon('wallet')}${th('funding.title')}</h3><span class="funding-currency-label">USDT / USDC</span></header><p>${value?.strategyMode==='funded'?th('funded.fundsNote'):withdrawalsEnabled?th('w.confirmNote'):th('funding.note')}</p>
 ${value?`<div class="funding-balances">${value.assets.map(a=>`<div class="asset-balance-card"><div class="asset-balance-head">${tokenIcon(a.symbol)}<span class="asset-balance-label"><b>${a.symbol}</b><small>${networkIcon(a.network)}${networkNames[a.network]}</small></span></div><div class="asset-balance-amount"><small>${th('funding.available')}</small><strong dir="ltr">${e(formatUnits(a.availableUnits,a.decimals))}</strong></div>${a.strategyUnits&&a.strategyUnits!=='0'?`<small class="asset-frozen"><span>${th('funded.reserved')}</span><span dir="ltr">${e(formatUnits(a.strategyUnits,a.decimals))}</span></small>`:''}${a.frozenUnits&&a.frozenUnits!=='0'?`<small class="asset-frozen"><span>${th('w.frozen')}</span><span dir="ltr">${e(formatUnits(a.frozenUnits,a.decimals))}</span></small>`:''}</div>`).join('')}</div>`:`<p class="funding-muted">${th('funding.unavailable')}</p>`}
 <div class="funding-actions"><button type="button" class="account-primary" data-view="deposit">${accountIcon('deposit')}${th('m2c363db2ea')}</button><button type="button" class="account-secondary" data-view="withdraw">${accountIcon('withdraw')}${th('mdf9d5cbb40')}</button></div>
 <button class="account-menu" type="button" data-view="records"><span>${accountIcon('history')}${th('funding.records')}</span>${accountIcon('chevron','direction-icon')}</button></section>`;
}
export function depositView(value:FundingView|null|undefined,network:FundingNetwork,symbol:FundingSymbol,hash:string):string {
 const asset=value?.assets.find(a=>a.network===network&&a.symbol===symbol);const ready=Boolean(asset?.ready&&asset.address);
 return `<div class="funding-tabs">${(['USDT','USDC'] as const).map(s=>`<button type="button" data-funding-symbol="${s}" aria-pressed="${s===symbol}">${tokenIcon(s)}<span>${s}</span></button>`).join('')}</div>
 <label class="funding-label">${th('funding.network')}</label><div class="funding-networks">${FUNDING_NETWORKS.map(n=>`<button type="button" data-funding-network="${n}" aria-pressed="${n===network}">${networkIcon(n)}<span>${networkNames[n]}</span></button>`).join('')}</div>
 <section class="funding-deposit"><div class="funding-selected"><b>${tokenIcon(symbol)}${symbol}</b><span>${networkIcon(network)}${networkNames[network]}</span></div>
 ${ready?`<div class="funding-qr"><img src="${e(qrSource(asset!.address!,network))}" width="208" height="208" alt="${th('funding.qr')}"/></div><label class="funding-label">${th('funding.address')}</label><code class="funding-address" dir="ltr">${e(asset!.address)}</code><button type="button" class="account-primary" data-copy-funding>${accountIcon('copy')}${th('funding.copy')}</button><p class="funding-contract" dir="ltr">${e(asset!.contract)}</p><p class="funding-muted">${th('funding.confirmed')}</p>
 <form data-form="funding-check" class="funding-check"><label for="fundingHash">${th('funding.hash')}</label><input id="fundingHash" name="fundingHash" value="${e(hash)}" autocomplete="off" spellcheck="false" maxlength="100" dir="ltr"/><button type="submit" class="account-secondary">${accountIcon('search')}${th('funding.check')}</button></form>`:`<div class="funding-not-ready"><span class="funding-status-icon">${accountIcon('clock')}</span><p>${th('funding.unavailable')}</p><button class="account-primary" type="button" data-allocate-funding>${th('funded.allocate')}</button></div>`}</section>`;
}
export function fundingRecords(value:FundingView|null|undefined):string {
 return `<div class="funding-records"><h3>${th('funding.records')}</h3>${value?.records.length?value.records.map(r=>{
 const a=value.assets.find(a=>a.network===r.network&&a.symbol===r.symbol);if(!a)return '';const date=`<time>${e(new Date(r.createdAt).toLocaleString(getLocale(),{hour12:false}))}</time>`;
 if(r.source==='admin')return `<article class="funding-admin-credit"><div><b>${tokenIcon(r.symbol)}${r.symbol}<small>${networkNames[r.network]}</small></b><strong dir="ltr">+${e(formatUnits(r.units,a.decimals))}</strong></div>${date}<span class="funding-record-source">${th('funding.adminCredit')}</span><p>${th('funding.adminCreditReason')}: ${e(r.reason)}</p></article>`;
 const url=(r.network==='ethereum'?'https://etherscan.io/tx/':'https://bscscan.com/tx/')+encodeURIComponent(r.transactionHash);
 return `<article><div><b>${tokenIcon(r.symbol)}${r.symbol}<small>${networkNames[r.network]}</small></b><strong dir="ltr">+${e(formatUnits(r.units,a.decimals))}</strong></div>${date}<a href="${e(url)}" target="_blank" rel="noopener noreferrer" dir="ltr">${e(r.transactionHash)}</a></article>`;
 }).join(''):`<div class="account-empty funding-empty">${accountIcon('history')}<p>${th('m8889961804')}</p></div>`}</div>`;
}

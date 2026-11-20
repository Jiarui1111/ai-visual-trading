import {openPositions} from '../../shared/tradingAccount.ts';
import {formatUnits,canAllocateAsset,type FundingBalance} from '../../shared/funding/types.ts';
import {tr,th,trText,getLocale,formatNumber,formatDate} from '../i18n/index.ts';
import {escapeHtml as e} from '../render/html.ts';
import {accountEquity,activeStrategy,type StrategyTask,type StrategyDetail} from '../../shared/strategy.ts';
export const money=(micros:number)=>new Intl.NumberFormat(getLocale(),{minimumFractionDigits:2,maximumFractionDigits:2}).format(micros/1e6);
export const taskLabels:Record<StrategyTask['state'],string>={starting:'正在启动',running:'运行中',blocked:'等待恢复',stopping:'正在停止',stopped:'已停止',failed:'启动失败'};
export const status=(task:StrategyTask)=>`<span class="task-status status-${task.state}"><i></i>${e(trText(taskLabels[task.state]))}</span>`;
const date=(time:string)=>new Date(time).toLocaleString(getLocale(),{hour12:false});
export function fundedAvailability(assets:FundingBalance[],selected:string):string{
 const asset=assets.find(a=>a.network+':'+a.symbol===selected);
 if(asset)return `<span class="funded-availability-label">${th('funded.available')}</span><strong>${e(formatUnits(asset.availableUnits,asset.decimals))} ${e(asset.symbol)}</strong>`;
 if(!assets.length)return `<span class="funded-availability-empty">${th('funded.noFunds')}</span>`;
 return `<span class="funded-availability-label">${th('funded.available')}</span><span class="funded-availability-list">${assets.map(a=>`<span><small>${e(a.network.toUpperCase())} / ${e(a.symbol)}</small><strong>${e(formatUnits(a.availableUnits,a.decimals))} ${e(a.symbol)}</strong></span>`).join('')}</span>`;
}
export function metrics(detail:StrategyDetail|null):string{
 if(!detail)return '';
 const a=detail.snapshot.paperAccount;if(!a)return '';
 const positions=openPositions(a);
 const equity=accountEquity(a),pnl=equity===null?null:equity-a.initialCashMicros;
 return `<div class="workspace-metrics">${[[tr("m9fd5966fa9"),money(a.initialCashMicros),detail.fundedAccount?e(detail.fundedAccount.funding.symbol+' / '+detail.fundedAccount.funding.network.toUpperCase()):tr("m0432802511")],[tr("m55356004e0"),equity===null?'—':money(equity),equity===null?tr("m82dcb18ce4"):tr("m7fca038cfb")],[tr("m66a40ce004"),pnl===null?'—':`${pnl>0?'+':''}${money(pnl)}`,pnl===null?tr("m147dee59b8"):`${(pnl/a.initialCashMicros*100).toFixed(2)}%`],[tr("md946d426cc"),positions.length?equity===null?'—':money(equity-a.cashMicros):'0.00',positions.length?e(tr('office.positionCount',{count:positions.length})):tr("m98d9b5f894")]].map(([label,value,sub],i)=>`<article><span>${label}</span><strong class="${i===2?(pnl??0)>=0?'positive':'negative':''}">${value}</strong><small>${sub}</small></article>`).join('')}</div>`;
}
export function taskActions(task:StrategyTask):string{return `<div class="task-actions"><button class="ws-primary" data-open-task="${(e(task.id))}">${(th("mac84ed3809"))}</button>${(activeStrategy(task)&&task.state!=='stopping'?`<button class="ws-stop" data-stop-task="${(e(task.id))}">${(th("mfbc8aea48b"))}</button>`:'')}</div>`;}
export function workspaceView(tasks:StrategyTask[],detail:StrategyDetail|null,funding?:{assets:FundingBalance[];selected:string}):string{
 const current=tasks.find(activeStrategy);
 const html=`<section class="workspace-heading"><div><span class="ws-eyebrow">YOUR WORKSPACE</span><h1>${(th("mf0891b96ac"))}<span>${(th("m3d71052f6d"))}</span></h1></div><span class="paper-mode">${(th(funding||detail?.fundedAccount?'funded.mode':'m326c92a2e6'))}</span></section>
 ${(current?`<section class="strategy-summary"><div><span class="ws-eyebrow">AI MEME STRATEGY / 01</span><h2>${(th("mcdc3b55b6e"))}</h2><p>${(current.error==='funded_ledger_inconsistent'?tr('funded.ledgerBlocked'):current.error==='runtime_unavailable'?tr("m9ce6c19139"):tr("m2b2af1a540"))}</p></div>${(status(current))}${(metrics(detail))}<div class="summary-footer"><span>${(th("md12f0a63f2"))}${(money(current.amountMicros))} ${(th("mf586dd7163"))} ${(e(date(current.createdAt)))}</span>${(taskActions(current))}</div></section>`:
 `<div class="setup-grid"><section class="strategy-setup"><div class="strategy-card-head"><span class="strategy-symbol">✦</span><div><span class="ws-eyebrow">AI MEME STRATEGY / 01</span><h2>${(th("mcdc3b55b6e"))}</h2></div><span class="task-status"><i></i>${(th("m1a474c3207"))}</span></div><p class="strategy-description">${(th("m49369456fa"))}</p><form id="strategyForm"><div class="amount-label"><label for="strategyAmount">${(th("mbff27b10a6"))}</label><span>${(th("m529490b3c1"))}</span></div><div class="strategy-amount"><span>$</span><input id="strategyAmount" name="amount" type="text" inputmode="decimal" autocomplete="off" value="1000" maxlength="12" required aria-describedby="amountHint"/></div><div class="amount-presets">${(['100','500','1000'].map(n=>`<button type="button" data-amount="${n}"${n==='1000'?' class="selected"':''}>$${Number(n).toLocaleString(getLocale())}</button>`).join(''))}</div><p id="amountHint">${(th("mcf692ff866"))}</p><p class="amount-warning" id="smallAmountHint" hidden>${(th("ma84cb742df"))}</p><button class="ws-primary strategy-start" type="submit">${(th("m611e2bb42c"))} <span>↗</span><small>${(th("m6c5c5e531c"))}</small></button><p class="start-footnote">${(th("mf1e9379fa6"))}</p></form></section><aside class="strategy-rules"><span class="ws-eyebrow">DEFINED BEFORE RUNNING</span><h3>${(th("m7bcc423fca"))}<br>${(th("m1e446f6c0d"))}</h3><dl>${([[tr("m4a24dbd229"),'5%'],[tr("me7269af7cf"),tr("m1bd129f7e8")],[tr("me97797b3b3"),'10% / 20%'],[tr("m31f6faab6c"),tr("mbf6201684e")],[tr("mefccfb182a"),'0.3% / 0.5%']].map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join(''))}</dl><p>${(th("me0294d27fd"))}</p></aside></div>`)}
 <section class="team-section"><div class="compact-heading"><h2>${(th("m5c5a1154b0"))}</h2><span>${(current?tr("m2cb2f67f54"):tr("m716e07eb68"))}</span></div><div class="team-preview">${([['◉',tr("mc7ef3d6183"),'CRAWLER / SCAN'],['◇',tr("mf2958ccc55"),'VET / SOCIAL'],['✦',tr("meff2cf438b"),'CHIEF / SIZE'],['↗',tr("mdf4bd9567b"),'FILLS / RISK']].map(([mark,name,id])=>`<article><span>${mark}</span><div><h3>${name}</h3><small>${id}</small></div></article>`).join(''))}</div></section>
 <div class="compact-heading history-heading"><h2>${(th("m15a85ddda0"))}</h2><button class="ws-text" data-navigate="/history">${(th("mc9bc7105d9"))}</button></div>${(historyRows(tasks.slice(0,3)))}`;

 if(!funding)return html;
 const asset=funding.assets.find(a=>a.network+':'+a.symbol===funding.selected);
 const source=`<label class="funded-source-label" for="strategyAsset">${th('funded.funds')}</label><select id="strategyAsset" name="asset"><option value="">${th('funded.choose')}</option>${funding.assets.map(a=>`<option value="${a.network}:${a.symbol}"${funding.selected===a.network+':'+a.symbol?' selected':''}${!canAllocateAsset(a)?' disabled':''}>${e(a.network.toUpperCase()+' / '+a.symbol+' · '+formatUnits(a.availableUnits,a.decimals))}</option>`).join('')}</select><div id="fundedAvailable" class="funded-availability">${fundedAvailability(funding.assets,funding.selected)}</div><p id="fundedStartReason" class="funded-start-reason" role="status" hidden></p>`;
 return html.replace('<form id="strategyForm">','<form id="strategyForm">'+source)
  .replace(th('m529490b3c1'),e(asset?asset.symbol+' / '+asset.network.toUpperCase():tr('funded.choose')))
  .replace(th('mcf692ff866'),th('funded.amount'))
  .replace(th('mf1e9379fa6'),th('funded.disclosure')+' '+th('funded.fundsNote'))
  .replace(th('m326c92a2e6'),th('funded.mode'));
}
function historyRows(tasks:StrategyTask[]):string{return tasks.length?`<div class="task-list">${tasks.map(task=>`<button class="history-task" data-open-task="${(e(task.id))}"><span class="history-symbol">✦</span><div><strong>${(th("mcdc3b55b6e"))}</strong><small>${(e(date(task.createdAt)))}</small></div><div class="history-amount"><strong>$${(money(task.amountMicros))}</strong><small>${(th("ma569f317f0"))}</small></div>${(status(task))}<span class="history-arrow">↗</span></button>`).join('')}</div>`:`<div class="workspace-empty"><span>⌁</span><h3>${(th("m6c3df58b05"))}</h3><p>${(th("m81e852ca1c"))}</p></div>`;}
export function historyView(tasks:StrategyTask[]):string{return `<section class="workspace-heading"><div><span class="ws-eyebrow">YOUR STRATEGY ARCHIVE</span><h1>${(th("m6e55e0f207"))}<span>${(th("m417e300dfa"))}</span></h1></div></section>${(historyRows(tasks))}`;}
export function equityChart(detail:StrategyDetail):string{
 const points=detail.equity;if(points.length<2)return `<div class="workspace-empty curve-empty"><p>${(th("mfb1bf8d6b2"))}</p></div>`;
 const values=points.map(p=>p.equityMicros),min=Math.min(...values),max=Math.max(...values),range=max-min||Math.max(max*.01,1);
 const line=values.map((v,i)=>`${i/(values.length-1)*1000},${140-(v-min)/range*110}`).join(' ');
 return `<div class="task-equity-chart"><div><span>${(th("mfdef34c049"))}</span><small>${(e(date(points.at(-1)!.time)))}</small></div><svg viewBox="0 0 1000 160" role="img" aria-label="${(th("m9e7340a4e6"))}" preserveAspectRatio="none"><polyline points="${(line)}" fill="none" stroke="currentColor" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg><footer><span>$${(money(min))}</span><span>$${(money(max))}</span></footer></div>`;
}
export {officePortfolio,officeMetrics} from './portfolio.ts';

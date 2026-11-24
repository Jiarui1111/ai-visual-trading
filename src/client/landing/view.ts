import {tr,th,thText,trText,getLocale,formatNumber,formatDate} from '../i18n/index.ts';
const agents=[['CRAWLER','市场采集','◉'],['VET','风险审查','◇'],['CHIEF','策略决策','✦'],['FILLS','交易执行','↗']];
export function landingView(authenticated:boolean):string {
 return `<section class="landing-hero" data-landing-hero>
  <canvas class="landing-network" aria-hidden="true"></canvas>
  <div class="hero-copy"><span class="ws-eyebrow"><i></i> YOUR AI TRADING WORKSPACE</span><h1><span class="hero-title-line">${(th("m9fafe4f5f1"))}</span><span class="hero-title-line">${(th("mf7bd858d5c"))}<span class="hero-title-accent">${(th("m90ba82ee95"))}</span></span></h1><p class="hero-description"><span class="hero-description-line">${(th("m0e912b44b4"))}</span><span class="hero-description-line">${(th("mad22197daf"))}</span></p>
  <div class="hero-actions"><button class="ws-primary" data-${(authenticated?'navigate="/workspace"':'auth="register"')}>${(authenticated?tr("me2584b8adb"):tr("m2a789ae25f"))} <span>↗</span></button><a class="ws-secondary" href="#how-it-works">${(th("m16958c3a36"))} <span>↓</span></a></div>
  <div class="hero-support"><span>◈ SOLANA</span><span>${(th("mf80ad0296a"))}</span><span>${(th("m5bd55169ea"))}</span></div>
  <div class="public-metrics" aria-label="${th('home.metricsTitle')}" aria-live="polite" aria-atomic="true" aria-busy="true">
   <article class="public-metric" data-public-metric="tradingVolume" data-state="loading"><span>${th('home.tradeVolume')}</span><strong>${th('home.loading')}</strong><small>${th('home.usdEquivalent')}</small></article>
   <article class="public-metric" data-public-metric="deposited" data-state="loading"><span>${th('home.deposits')}</span><strong>${th('home.loading')}</strong><small>${th('home.usdEquivalent')}</small></article>
  </div>
  <p class="metrics-disclosure">${th('home.disclosure')}</p></div>
  <div class="office-preview" aria-label="${(th("m609d3d0a62"))}"><div class="preview-top"><span><i></i> THE OFFICE</span><small>${(th("ma76de162be"))}</small></div><div class="preview-orbit"><div class="orbit-ring orbit-one"></div><div class="orbit-ring orbit-two"></div><div class="preview-center"><span aria-hidden="true">✦</span><strong>YOUR STRATEGY</strong><small>${(th("m83579367e7"))}</small></div>${(agents.map(([id,name,mark],i)=>`<div class="preview-agent preview-agent-${i}"><span aria-hidden="true">${mark}</span><div><b>${id}</b><small>${thText(name)}</small></div><i></i></div>`).join(''))}</div><div class="preview-footer"><span>${(th("m6748c3a3c4"))}</span><b>${(th("m1ddc0fceac"))}</b></div></div>
 </section>
 <section id="how-it-works" class="how-section"><div class="section-intro"><span class="ws-eyebrow">FROM IDEA TO ACTION</span><h2>${(th("m78b9303c90"))}</h2><p>${(th("m1a224da23c"))}</p></div><div class="steps-grid">${([['01',tr("mf45b0ef9dd"),tr("m0bd5457815"),'◎'],['02',tr("mffcc8d723e"),tr("m62abebab59"),'✦'],['03',tr("m48735d7c70"),tr("mdba60e9344"),'↗']].map(([num,title,description,icon])=>`<article class="step-card"><div><span class="step-icon">${icon}</span><small>${num}</small></div><h3>${title}</h3><p>${description}</p></article>`).join(''))}</div></section>
 <section class="landing-principles"><div><span class="ws-eyebrow">BUILT TO BE UNDERSTOOD</span><h2>${(th("m1a625b0884"))}<br>${(th("m1962725eb0"))}</h2></div><div><p>${(th("m66f0785dfa"))}</p><span>${(th("m9b71ec7926"))}</span><span>${(th("mccf2bb9541"))}</span><span>${(th("md64cdbc503"))}</span></div></section>
 <div class="landing-bottom"><span>${(th('product.settlement'))}</span><button data-${(authenticated?'navigate="/workspace"':'auth="register"')}>${(th("m7865ed1af6"))}</button></div>`;
}

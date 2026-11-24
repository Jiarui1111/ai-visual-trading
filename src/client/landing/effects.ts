import {getLocale,tr} from '../i18n/index.ts';
import {mountLandingBackground} from './background.ts';

interface PublicMetrics {tradingVolumeMicros:string;depositedMicros:string;generatedAt:string}
function formatUsdMicros(value:string):string {
 if(!/^\d{1,78}$/.test(value))throw new Error('invalid_metrics');
 const cents=(BigInt(value)+5000n)/10000n,whole=cents/100n,fraction=cents%100n,locale=getLocale();
 const number=new Intl.NumberFormat(locale,{numberingSystem:'latn',maximumFractionDigits:0}).format(whole);
 const decimal=new Intl.NumberFormat(locale,{minimumFractionDigits:1}).formatToParts(1.1).find(part=>part.type==='decimal')?.value??'.';
 const digits=new Intl.NumberFormat(locale,{numberingSystem:'latn',minimumIntegerDigits:2,useGrouping:false}).format(Number(fraction));
 return `${number}${decimal}${digits} USD`;
}
function isMetrics(value:unknown):value is PublicMetrics {
 if(typeof value!=='object'||value===null)return false;const data=value as Record<string,unknown>;
 return typeof data.tradingVolumeMicros==='string'&&/^\d{1,78}$/.test(data.tradingVolumeMicros)&&typeof data.depositedMicros==='string'&&/^\d{1,78}$/.test(data.depositedMicros)&&typeof data.generatedAt==='string'&&!Number.isNaN(Date.parse(data.generatedAt));
}
function renderMetrics(root:HTMLElement,state:'loading'|'ready'|'unavailable',metrics?:PublicMetrics){
 const region=root.querySelector<HTMLElement>('.public-metrics');if(region){region.setAttribute('aria-busy',state==='loading'?'true':'false');}
 for(const element of root.querySelectorAll<HTMLElement>('[data-public-metric]')){
  element.dataset.state=state;const value=element.querySelector('strong');if(!value)continue;
  if(state==='loading')value.textContent=tr('home.loading');
  else if(state==='unavailable')value.textContent=tr('home.unavailable');
  else value.textContent=formatUsdMicros(element.dataset.publicMetric==='tradingVolume'?metrics!.tradingVolumeMicros:metrics!.depositedMicros);
 }
}
export function mountLandingEffects(root:HTMLElement):()=>void {
 const backgroundCleanup=mountLandingBackground(root),controller=new AbortController();let disposed=false;
 const timeout=setTimeout(()=>controller.abort(),8000);
 renderMetrics(root,'loading');
 void fetch('/api/public/metrics',{method:'GET',credentials:'same-origin',headers:{Accept:'application/json'},signal:controller.signal}).then(async response=>{
  if(!response.ok)throw new Error('metrics_unavailable');const payload:unknown=await response.json();if(!isMetrics(payload))throw new Error('invalid_metrics');return payload;
 }).then(metrics=>{if(!disposed)renderMetrics(root,'ready',metrics);}).catch(()=>{if(!disposed)renderMetrics(root,'unavailable');}).finally(()=>clearTimeout(timeout));
 return()=>{disposed=true;clearTimeout(timeout);controller.abort();backgroundCleanup();};
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {renderObservation} from '../src/client/observation/render.ts';
import {setLocale,tr} from '../src/client/i18n/index.ts';
import {locales} from '../src/client/i18n/locales.ts';
import {observationRun,observedToken} from './fixtures/observation.ts';
import type {ObservationSnapshot} from '../src/shared/observation.ts';

test('risk colors and saved-scan UI statuses remain semantic in every language',()=>{
 const elements=new Map<string,{innerHTML:string;textContent:string;hidden:boolean;value:string;classList:{toggle:()=>void}}>();
 const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
 Object.defineProperty(globalThis,'document',{configurable:true,value:{getElementById(id:string){if(!elements.has(id))elements.set(id,{innerHTML:'',textContent:'',hidden:false,value:'',classList:{toggle(){}}});return elements.get(id);}}});
 try{
  const run=observationRun();run.candidates=[{token:observedToken,status:'rejected',reason:'original 原因',checks:[{code:'liquidity',label:'original metric',value:null,minimum:10,maximum:null,status:'unknown',unit:'USD'}],nextReviewAt:null,judgment:{model:'model',questionVersion:'v1',answers:{momentum_already_spent:1,liquidity_fits_ticket:0},passed:false,input:{},inputTokens:null}}];
  const snapshot:ObservationSnapshot={mode:'observation',chain:'solana',running:false,intervalSeconds:60,nextRunAt:null,judgeConfigured:true,latestRun:run,runs:[{id:run.id,startedAt:run.startedAt,finishedAt:null,status:run.status,candidateCount:1}]};
  for(const locale of locales){setLocale(locale.code);renderObservation(snapshot,run,{role:null,candidate:observedToken.id,runId:''});const html=elements.get('evidenceList')!.innerHTML;
   assert.ok(html.includes(`<div class="evidence-row danger"><span>${tr('m36e6f16e44')}</span>`),locale.code+' failed market judgment');
   assert.ok(html.includes('<div class="evidence-row warning"><span>original metric</span>'),locale.code+' unknown metric');
   assert.ok(html.includes('original 原因'),locale.code+' original reason');
   assert.ok(elements.get('runSelect')!.innerHTML.includes(tr('ma55df7a163')),locale.code+' dropdown status');
  }
 }finally{setLocale('zh-Hans');if(previous)Object.defineProperty(globalThis,'document',previous);else Reflect.deleteProperty(globalThis,'document');}
});

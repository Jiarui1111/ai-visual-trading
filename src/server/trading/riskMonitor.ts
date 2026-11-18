import type {ObservationRun} from '../../shared/observation.ts';
import type {PaperAccountSnapshot,PaperFill} from '../../shared/paperTrading.ts';
import {PAPER_EXIT_POLICY} from '../../shared/paperPolicy.ts';
import type {TradingAccountRepository} from './repository.ts';
import type {PaperQuoteSource} from '../sources/gmgn/quote.ts';
import {UpstreamError} from '../sources/http.ts';
import {PaperTradingError} from './policy.ts';
import {logger as defaultLogger,type Logger} from '../logging/logger.ts';

export class PaperRiskMonitor {
 private store:TradingAccountRepository;private quotes:PaperQuoteSource;private enabled:boolean;private now:()=>number;private logger:Logger;
 private exiting=false;
 private started=false;private stopped=false;private timer:ReturnType<typeof setTimeout>|null=null;
 private active:Promise<boolean>|null=null;private controller:AbortController|null=null;
 constructor(options:{store:TradingAccountRepository;quotes:PaperQuoteSource;autoExecution:boolean;now?:()=>number;logger?:Logger}) {
  this.store=options.store;this.quotes=options.quotes;this.enabled=options.autoExecution;this.now=options.now??Date.now;this.logger=options.logger??defaultLogger;
 }
 accountSnapshot():PaperAccountSnapshot {
  const ready=this.started&&!this.stopped;
  return {...this.store.snapshot(),autoExecution:this.enabled&&ready,executionBlockedReason:!ready?'monitor_not_running':this.enabled?null:'auto_execution_disabled'};
 }
 enter(run:ObservationRun,signal:AbortSignal):PaperFill|null {
  if(this.exiting||!this.enabled||!this.started||this.stopped||signal.aborted)return null;
  if(run.status!=='completed'||run.paperEntry?.status!=='preview')throw new PaperTradingError('paper_invalid_proposal');
  return this.store.fill(run.paperEntry.plan.id,this.now(),run);
 }
 requestExit():void {this.exiting=true;}
 start():void {if(this.started||this.stopped)return;this.started=true;void this.loop();}
 private async loop():Promise<void> {
  try{await this.checkOnce();}catch{this.logger.log('error','agent.event',{role:'RISK',status:'error',title:'持仓检查保存失败',code:'paper_risk_persistence_failed'});}
  if(!this.stopped)this.timer=setTimeout(()=>{void this.loop();},PAPER_EXIT_POLICY.intervalMs);
 }
 checkOnce():Promise<boolean> {
  if(this.active||this.stopped)return Promise.resolve(false);
  const work=this.execute();this.active=work;
  return work.finally(()=>{this.active=null;});
 }
 async stop():Promise<void> {
  this.stopped=true;if(this.timer)clearTimeout(this.timer);this.timer=null;this.controller?.abort();await this.active;
 }
 private async execute():Promise<boolean> {
  const controller=new AbortController();this.controller=controller;
  try{
   const context=this.store.exits.context();
   if(!context){
    const last=this.store.snapshot().risk;
    if(last?.status!=='sold')this.store.exits.setRisk({status:'flat',checkedAt:new Date(this.now()).toISOString(),code:null});
    return true;
   }
   const quote=await this.quotes.collect(context.token,controller.signal);
   if(this.stopped||controller.signal.aborted)return false;
   // A response for a position that changed while fetching cannot value or close its replacement.
   if(this.store.exits.context()?.position.id!==context.position.id)throw new PaperTradingError('paper_position_changed');
   const assessment=this.store.exits.assess(quote,this.now(),this.exiting);
   if(assessment.reason!=='hold'&&this.enabled){this.store.exits.sell(context.position.id,quote,this.now(),this.exiting);}
   const sold=assessment.reason!=='hold'&&this.enabled;
   this.logger.log('info','agent.event',{role:'RISK',status:'completed',title:sold?'持仓已退出':'持仓检查已完成',description:`${context.token.id} · ${assessment.reason}${!this.enabled?' · 自动成交关闭':''}`,candidateId:context.token.id});
   return true;
  }catch(error){
   if(this.stopped||controller.signal.aborted)return false;
   const code=error instanceof PaperTradingError||error instanceof UpstreamError?error.code:'paper_risk_failed';
   this.store.exits.fail(code,this.now());
   this.logger.log('error','agent.event',{role:'RISK',status:'error',title:'持仓检查失败，未卖出',description:code,code});return false;
  }finally{this.controller=null;}
 }
}

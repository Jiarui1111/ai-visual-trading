import {PaperTradingError} from './policy.ts';
import {UpstreamError} from '../sources/http.ts';
import type {ObservationRun} from '../../shared/observation.ts';import {openPositions} from '../../shared/tradingAccount.ts';
import type {TradingAccountRepository} from './repository.ts';import type {PaperEntryWorkflow} from './entryWorkflow.ts';import type {PaperRiskMonitor} from './riskMonitor.ts';import type {EventWriter} from '../observation/decisionWorkflow.ts';
export class BatchEntryWorkflow{
 private store:TradingAccountRepository;private entry:PaperEntryWorkflow;private risk:PaperRiskMonitor;private save:(run:ObservationRun)=>void;
 constructor(store:TradingAccountRepository,entry:PaperEntryWorkflow,risk:PaperRiskMonitor,save:(run:ObservationRun)=>void){this.store=store;this.entry=entry;this.risk=risk;this.save=save;}
 async execute(run:ObservationRun,signal:AbortSignal,event:EventWriter):Promise<void>{
  for(const result of run.candidateResults??[]){
   if(result.status!=='proposed')continue;
   if(signal.aborted){result.status='failed';result.reason='服务停止，本笔尚未成交';result.decision={status:'blocked',reason:result.reason};continue;}
   const held=openPositions(this.store.snapshot()).find(p=>p.tokenId===result.tokenId);
   if(held){result.status='skipped';result.reason='已持有该合约，跳过重复买入';result.positionId=held.id;result.decision=undefined;this.save(run);continue;}
   try{
    event('SIZE','running','正在计算本笔仓位','读取最新现金及主池报价，逐笔核验预算。',result.tokenId);
    const entry=await this.entry.prepare(run,signal,result.tokenId);result.entry=entry;
    if(entry.status==='blocked'){result.status='failed';result.reason=entry.reason;result.decision={status:'blocked',reason:entry.reason};this.save(run);
     event('SIZE','blocked','本笔未成交',entry.reason,result.tokenId);
     if(['rate_limited','unauthorized','not_configured','cancelled','funded_entry_disabled'].includes(entry.code))break;
     continue;
    }
    this.save(run);
    const fill=this.risk.enter(run,signal,result.tokenId);
    if(!fill){result.status='failed';result.reason='后台执行条件未满足，本笔未成交';result.entry={status:'blocked',code:'execution_unavailable',reason:result.reason};result.decision={status:'blocked',reason:result.reason};}
    else{result.status='filled';result.positionId=fill.id;result.reason='买入已成交';result.entry={status:'filled',reason:result.reason,plan:entry.plan,fill};}
    this.save(run);event('FILLS',fill?'completed':'blocked',fill?'买入已成交':'本笔未成交',result.reason,result.tokenId);
   }catch(error){
    // A committed fill must never be overwritten by a subsequent event/transport failure.
    const intent=result.decision;const committed=intent?.status==='proposed'?this.store.snapshot().fills.find(f=>f.proposalId===intent.proposal.id):undefined;
    if(committed&&result.entry?.status!=='blocked'&&result.entry){result.status='filled';result.positionId=committed.id;result.entry={status:'filled',reason:'买入已成交',plan:result.entry.plan,fill:committed};result.reason='买入已成交';}
    else{const code=error instanceof PaperTradingError||error instanceof UpstreamError?error.code:'batch_entry_failed';result.status='failed';result.reason=signal.aborted?'服务停止，本笔尚未成交':`本笔执行未完成（${code}）`;result.entry={status:'blocked',code,reason:result.reason};result.decision={status:'blocked',reason:result.reason};}
    this.save(run);if(signal.aborted)break;
   }
  }
  for(const result of run.candidateResults??[])if(result.status==='proposed'){result.status='failed';result.reason='本轮执行中断，本笔未成交';result.entry={status:'blocked',code:'batch_interrupted',reason:result.reason};result.decision={status:'blocked',reason:result.reason};}
  this.save(run);
 }
}

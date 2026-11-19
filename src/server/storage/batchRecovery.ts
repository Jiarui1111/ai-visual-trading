import type {ObservationRun} from '../../shared/observation.ts';import type {TradingAccountRepository} from '../trading/repository.ts';
/** Funding commits first; office history is repaired from immutable fills after any process interruption. */
export function recoverBatch(run:ObservationRun,repository:TradingAccountRepository):boolean{
 if(run.decision.status!=='batch')return false;
 const fills=repository.snapshot().fills;let changed=false,interrupted=run.status==='running';
 for(const item of run.candidateResults??[]){
  const decision=item.decision;
  const fill=fills.find(f=>f.runId===run.id&&f.tokenId===item.tokenId&&(decision?.status==='proposed'?f.proposalId===decision.proposal.id:item.entry?.status==='filled'&&f.id===item.entry.fill.id));
  if(fill){
   const plan=repository.getPreview(fill.planId);if(!plan||plan.tokenId!==item.tokenId||plan.runId!==run.id||plan.proposalId!==fill.proposalId)throw Error('funded_ledger_inconsistent');
   if(item.status!=='filled'||item.entry?.status!=='filled'){
    item.status='filled';item.positionId=fill.id;item.reason='买入已成交，记录已从账本恢复';item.entry={status:'filled',reason:item.reason,plan,fill};changed=true;
   }
  }else if(item.status==='filled'||item.entry?.status==='filled')throw Error('funded_ledger_inconsistent');
  else if(item.status==='pending'||item.status==='proposed'||item.entry?.status==='preview'){
   item.status='failed';item.reason='服务中断，本笔未成交；等待下一轮重新审查';item.decision={status:'blocked',reason:item.reason,...(decision?.judgment?{judgment:decision.judgment}:{})};
   item.entry={status:'blocked',code:'service_restarted',reason:item.reason};interrupted=true;changed=true;
  }
 }
 if(interrupted){run.status='interrupted';run.finishedAt??=new Date().toISOString();run.error={code:'service_restarted',message:'服务中断，已按账本恢复成交记录；未成交项目等待重新审查。'};changed=true;}
 return changed;
}

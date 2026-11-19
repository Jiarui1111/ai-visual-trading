import {entryIntent} from '../../shared/batchTrading.ts';
import {openPositions} from '../../shared/tradingAccount.ts';
import type { ObservationRun } from '../../shared/observation.ts';
import type { PaperEntryResult } from '../../shared/paperTrading.ts';
import { isObservationRun } from '../../shared/observationValidation.ts';
import { mandatoryEvidence } from '../../shared/aiEvidence.ts';
import type { PaperQuoteSource } from '../sources/gmgn/quote.ts';
import type {TradingAccountRepository} from './repository.ts';
import { UpstreamError } from '../sources/http.ts';
import { PaperTradingError,PAPER_POLICY } from './policy.ts';

export class PaperEntryWorkflow {
  private store: TradingAccountRepository; private quotes: PaperQuoteSource; private now: () => number;
  constructor(store: TradingAccountRepository,quotes: PaperQuoteSource,now: () => number = Date.now) {this.store=store;this.quotes=quotes;this.now=now;}
  async prepare(run: ObservationRun,signal: AbortSignal,tokenId?:string): Promise<PaperEntryResult> {
    if(signal.aborted) throw new PaperTradingError('cancelled');
    const intent=tokenId?entryIntent(run,tokenId):run.decision.status==='proposed'?run.decision:null;
    if(!intent) return {status:'blocked',code:'paper_no_proposal',reason:'本轮没有可计算仓位的拟交易意向'};
    try {
      if(!isObservationRun(run) || !['running','completed'].includes(run.status) || run.error) throw new PaperTradingError('paper_invalid_proposal');
      const proposal=intent.proposal,candidate=run.candidates.find(c=>c.token.id===proposal.tokenId)!;
      const now=this.now(),created=Date.parse(proposal.createdAt);
      if(now<created || now-created>PAPER_POLICY.proposalAgeMs || !mandatoryEvidence(candidate,now)) throw new PaperTradingError('paper_proposal_expired');
      if(openPositions(this.store.snapshot()).some(p=>p.tokenId===proposal.tokenId)) throw new PaperTradingError('paper_position_exists');
      const prior=this.store.getPreview(`paper-plan:${proposal.id}`);
      const quote=prior?.quote ?? await this.quotes.collect(candidate.token,signal);
      if(signal.aborted) throw new PaperTradingError('cancelled');
      const plan=this.store.savePreview(run,quote,this.now());
      return {status:'preview',reason:'仓位与费用已计算，尚未成交；等待扫描完成及后台执行条件复核',plan};
    }catch(error){
      if(signal.aborted) throw new PaperTradingError('cancelled');
      const code=error instanceof PaperTradingError || error instanceof UpstreamError ? error.code : 'paper_preview_failed';
      return {status:'blocked',code,reason:`仓位预览未完成（${code}）；保留 CHIEF 判断，不扣款、不创建持仓`};
    }
  }
}

import type {ObservationRun} from './observation.ts';import type {ObservationDecision} from './aiDecision.ts';import type {PaperEntryResult} from './paperTrading.ts';
export interface BatchDecision{status:'batch';reason:string;judgment?:undefined;}
export interface CandidateTradingResult{
 tokenId:string;status:'pending'|'skipped'|'rejected'|'failed'|'proposed'|'filled';reason:string;
 positionId?:string;decision?:ObservationDecision;entry?:PaperEntryResult;
}
export function entryIntent(run:ObservationRun,tokenId:string):Extract<ObservationDecision,{status:'proposed'}>|null{
 const item=run.candidateResults?.find(r=>r.tokenId===tokenId);
 if(run.decision.status==='batch'&&(!item||!['proposed','filled'].includes(item.status)))return null;
 const d=run.decision.status==='batch'?item?.decision:run.decision;
 return d?.status==='proposed'&&d.proposal.tokenId===tokenId?d:null;
}
export function entryResult(run:ObservationRun,tokenId:string):PaperEntryResult|undefined{return run.decision.status==='batch'?run.candidateResults?.find(r=>r.tokenId===tokenId)?.entry:run.paperEntry;}

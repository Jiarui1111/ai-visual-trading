import {accountCompatibility} from '../../shared/tradingAccount.ts';
import {entryIntent} from '../../shared/batchTrading.ts';
import type {ObservationRun,ObservedToken} from '../../shared/observation.ts';
import type {PaperAccountSnapshot,PaperBuyPlan,PaperQuote,PaperFill,PaperPosition,PaperSale,PaperRiskState,PaperExitAssessment} from '../../shared/paperTrading.ts';
import type {TradingAccountRepository} from '../trading/repository.ts';
import type {FundingStore} from '../funding/store.ts';
import type {FundedStrategyStore} from './strategyStore.ts';
import {transaction} from './schema.ts';
import {buildBuyPlan} from '../trading/amounts.ts';
import {evaluateExit} from '../trading/exits.ts';
import {PaperTradingError} from '../trading/policy.ts';
interface Saved {run:ObservationRun;quote:PaperQuote;plan:PaperBuyPlan;}
export class FundedTradingStore implements TradingAccountRepository {
 private funding:FundingStore;private registry:FundedStrategyStore;private owner:string;readonly taskId:string;
 readonly exits:TradingAccountRepository['exits'];
 constructor(funding:FundingStore,registry:FundedStrategyStore,owner:string,taskId:string){
  this.funding=funding;this.registry=registry;this.owner=owner;this.taskId=taskId;registry.get(owner,taskId);
  // Structural interface: these methods are transaction boundaries, not the legacy exit class.
  this.exits={listPositionIds:()=>this.allOpen().map(p=>p.id),listContexts:()=>this.allOpen().map(p=>this.context(p.id)!),context:(id)=>this.context(id),snapshot:()=>this.exitSnapshot(),setRisk:(s,id)=>this.setRisk(s,id),fail:(c,n,id)=>this.fail(c,n,id),assess:(q,n,m,id)=>this.assess(q,n,m,id),sell:(p,q,n,m)=>this.sell(p,q,n,m),exitRequested:id=>this.registry.pendingSells(this.owner,this.taskId).includes(id)};
 }
 private task(){return this.registry.get(this.owner,this.taskId);}
 private events(kind:string){return this.funding.db.prepare('SELECT payload,created FROM funded_events WHERE task_id=? AND kind=? ORDER BY rowid DESC').all(this.taskId,kind);}
 private allOpen():PaperPosition[]{return this.funding.db.prepare("SELECT payload FROM funded_positions WHERE task_id=? AND state='open' ORDER BY rowid").all(this.taskId).map(r=>JSON.parse(String(r.payload)));}
 private open(id?:string):PaperPosition|null{const all=this.allOpen();if(id)return all.find(p=>p.id===id)??null;if(all.length>1)throw new PaperTradingError('paper_position_required');return all[0]??null;}
 snapshot():PaperAccountSnapshot{
  const task=this.task();this.registry.ledger.reconcile(task.id);const b=this.registry.ledger.balance(task.id);
  return accountCompatibility({...this.exitSnapshot(),mode:'paper',policyVersion:'paper-entry-v1',autoExecution:false,executionBlockedReason:'exit_monitoring_unavailable',initialCashMicros:task.amountMicros,
   cashMicros:Number(b.cash+b.released),version:b.version,positions:this.allOpen(),fills:this.events('buy').map(r=>JSON.parse(String(r.payload)))});
 }
 private saved(id:string):Saved|null{const r=this.funding.db.prepare('SELECT payload FROM funded_plans WHERE task_id=? AND id=?').get(this.taskId,id);return r?JSON.parse(String(r.payload)):null;}
 getPreview(id:string):PaperBuyPlan|null{return this.saved(id)?.plan??null;}
 savePreview(run:ObservationRun,quote:PaperQuote,now:number):PaperBuyPlan{
  return transaction(this.funding.db,()=>{this.entryAllowed();const plan=buildBuyPlan(run,quote,this.snapshot(),now),old=this.saved(plan.id);
   if(old)return old.plan;this.funding.db.prepare('INSERT INTO funded_plans VALUES(?,?,?)').run(this.taskId,plan.id,JSON.stringify({run,quote,plan}));return plan;});
 }
 private entryAllowed(){const t=this.task();if(t.settledAt||t.control!=='run'||!['starting','running','blocked'].includes(t.state))throw new PaperTradingError('funded_entry_disabled');}
 fill(planId:string,now:number,completedRun?:ObservationRun):PaperFill{
  return transaction(this.funding.db,()=>{
   this.registry.ledger.reconcile(this.taskId);const old=this.events('buy').map(r=>JSON.parse(String(r.payload)) as PaperFill).find(f=>f.planId===planId);if(old)return old;
   this.entryAllowed();const s=this.saved(planId);if(!s)throw new PaperTradingError('paper_plan_not_found');
   const run=completedRun??s.run;if(run.status!=='completed'||run.id!==s.run.id||entryIntent(run,s.plan.tokenId)?.proposal.id!==s.plan.proposalId)throw new PaperTradingError('paper_invalid_proposal');
   const current=this.snapshot();const plan=buildBuyPlan(run,s.quote,current,now);
   const {createdAt:_a,...fresh}=plan,{createdAt:_b,...saved}=s.plan;if(JSON.stringify(fresh)!==JSON.stringify(saved))throw new PaperTradingError('paper_account_changed');
   const fill:PaperFill={id:'paper-buy:'+plan.proposalId,planId,runId:plan.runId,proposalId:plan.proposalId,tokenId:plan.tokenId,symbol:plan.symbol,...(plan.imageUrl?{imageUrl:plan.imageUrl}:{}),policyVersion:plan.policyVersion,createdAt:new Date(now).toISOString(),quantityAtoms:plan.quantityAtoms,executionPricePicoUsd:plan.executionPricePicoUsd,notionalMicros:plan.notionalMicros,feeMicros:plan.feeMicros,debitMicros:plan.debitMicros,cashAfterMicros:current.cashMicros-plan.debitMicros};
   const position:PaperPosition={id:fill.id,tokenId:fill.tokenId,symbol:fill.symbol,...(fill.imageUrl?{imageUrl:fill.imageUrl}:{}),openedAt:fill.createdAt,quantityAtoms:fill.quantityAtoms,executionPricePicoUsd:fill.executionPricePicoUsd,costMicros:fill.debitMicros};
   this.funding.db.prepare("INSERT INTO funded_positions VALUES(?,?,'open',?)").run(this.taskId,position.id,JSON.stringify(position));
   this.registry.ledger.move(this.taskId,fill.id,'buy',-BigInt(fill.debitMicros),BigInt(fill.debitMicros),0n,0n,fill,now);this.registry.ledger.reconcile(this.taskId);
   this.setRisk({status:'blocked',checkedAt:fill.createdAt,code:'awaiting_first_quote'},position.id);return fill;
  });
 }
 private context(positionId?:string):{position:PaperPosition;token:ObservedToken;poolAddress:string}|null{
  this.registry.ledger.reconcile(this.taskId);const position=this.open(positionId);if(!position)return null;
  const fill=this.events('buy').map(r=>JSON.parse(String(r.payload)) as PaperFill).find(f=>f.id===position.id),saved=fill?this.saved(fill.planId):null;
  const token=saved?.run.candidates.find(c=>c.token.id===position.tokenId)?.token;if(!token||!saved)throw new PaperTradingError('paper_position_context_missing');
  return {position,token,poolAddress:saved.quote.poolAddress};
 }
 private exitSnapshot():{sales:PaperSale[];realizedPnlMicros:number;positionRisks:Record<string,PaperRiskState>;risk?:PaperRiskState}{
  const r=this.funding.db.prepare('SELECT payload FROM funded_risk WHERE task_id=?').get(this.taskId);
  const positionRisks=Object.fromEntries(this.funding.db.prepare('SELECT position_id,payload FROM funded_position_risk WHERE task_id=? ORDER BY rowid').all(this.taskId).map(r=>[String(r.position_id),JSON.parse(String(r.payload))]));
  return {sales:this.events('sell').map(r=>JSON.parse(String(r.payload))),realizedPnlMicros:Number(this.registry.ledger.balance(this.taskId).pnl),positionRisks,...(r?{risk:JSON.parse(String(r.payload))}:{})};
 }
 private setRisk(r:PaperRiskState,positionId?:string):void{
  const id=positionId??r.assessment?.positionId??this.open()?.id;
  if(id)this.funding.db.prepare('INSERT INTO funded_position_risk VALUES(?,?,?) ON CONFLICT(task_id,position_id) DO UPDATE SET payload=excluded.payload').run(this.taskId,id,JSON.stringify(r));
  else this.funding.db.prepare('INSERT INTO funded_risk VALUES(?,?) ON CONFLICT(task_id) DO UPDATE SET payload=excluded.payload').run(this.taskId,JSON.stringify(r));
 }
 private fail(code:string,now:number,positionId?:string):void{const p=this.open(positionId);const a=p?this.exitSnapshot().positionRisks[p.id]?.assessment:undefined;this.setRisk({status:'error',checkedAt:new Date(now).toISOString(),code,...(a?{assessment:a}:{})},p?.id);}
 private assess(quote:PaperQuote,now:number,manual=false,positionId?:string):PaperExitAssessment{
  return transaction(this.funding.db,()=>{const c=this.context(positionId);if(!c)throw new PaperTradingError('paper_position_missing');const task=this.task(),a=evaluateExit(c.position,quote,c.poolAddress,now,manual||task.control==='stop'||this.registry.pendingSells(this.owner,this.taskId).includes(c.position.id),task.exitPolicy);this.setRisk({status:a.reason==='hold'?'holding':'signal',checkedAt:a.checkedAt,code:null,assessment:a},c.position.id);return a;});
 }
 private sell(positionId:string,quote:PaperQuote,now:number,manual=false):PaperSale{
  return transaction(this.funding.db,()=>{
   this.registry.ledger.reconcile(this.taskId);const old=this.events('sell').map(r=>JSON.parse(String(r.payload)) as PaperSale).find(s=>s.positionId===positionId);if(old)return old;
   const c=this.context(positionId),task=this.task();if(task.settledAt||!c||c.position.id!==positionId)throw new PaperTradingError('paper_position_changed');
   this.registry.ledger.reconcile(task.id);const a=evaluateExit(c.position,quote,c.poolAddress,now,manual||task.control==='stop'||this.registry.pendingSells(this.owner,this.taskId).includes(positionId),task.exitPolicy);if(a.reason==='hold')throw new PaperTradingError('paper_exit_not_triggered');
   const after=this.registry.ledger.balance(task.id).cash+BigInt(a.creditMicros);if(after>BigInt(Number.MAX_SAFE_INTEGER))throw new PaperTradingError('paper_amount_out_of_range');
   const sale:PaperSale={...a,reason:a.reason,id:'paper-sell:'+positionId,symbol:c.position.symbol,...(c.position.imageUrl?{imageUrl:c.position.imageUrl}:{}),createdAt:a.checkedAt,cashAfterMicros:Number(after)};
   const closed=this.funding.db.prepare("UPDATE funded_positions SET state='closed' WHERE task_id=? AND id=? AND state='open'").run(task.id,positionId);if(Number(closed.changes)!==1)throw new PaperTradingError('paper_position_changed');
   this.registry.ledger.move(task.id,sale.id,'sell',BigInt(a.creditMicros),-BigInt(c.position.costMicros),BigInt(a.pnlMicros),0n,sale,now);this.registry.ledger.reconcile(task.id);
   this.setRisk({status:'sold',checkedAt:a.checkedAt,code:null,assessment:a});this.registry.completeSell(task.id,positionId,now);return sale;
  });
 }
}

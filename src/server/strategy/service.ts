import {openPositions,positionRisk} from '../../shared/tradingAccount.ts';
import {FundedStrategyStore} from '../funded/strategyStore.ts';
import {microsToUnits} from '../funded/amounts.ts';
import type {FundedStartInput} from '../../shared/fundedStrategy.ts';
import {AccountError} from '../../shared/account.ts';
import {parseStrategyAmount,activeStrategy,accountEquity,type StrategyTask,type StrategyDetail} from '../../shared/strategy.ts';
import type {ObservationSnapshot,ObservationRun} from '../../shared/observation.ts';
import {StrategyStore} from './store.ts';
import {logger} from '../logging/logger.ts';
import {DEFAULT_EXIT_POLICY,type ExitPolicySnapshot} from '../../shared/exitPolicy.ts';
export interface StrategyRuntime {
 start():void;requestStop():void;settled():boolean;snapshot():ObservationSnapshot;getRun(id:string):ObservationRun|null;close():Promise<void>;
}
export class StrategyService {
 private history?:StrategyService;
 private store:Pick<StrategyStore,'create'|'get'|'list'|'unfinished'|'update'|'sample'|'equity'>;private factory:(task:StrategyTask)=>StrategyRuntime;private now:()=>number;
 private engines=new Map<string,StrategyRuntime>();private timer:ReturnType<typeof setTimeout>|null=null;
 private closed=false;private ticking:Promise<void>|null=null;private samples=new Map<string,number>();
 constructor(store:StrategyService['store'],factory:(task:StrategyTask)=>StrategyRuntime,now:()=>number=Date.now,history?:StrategyService){this.store=store;this.factory=factory;this.now=now;this.history=history;}
 list(owner:string):StrategyTask[]{return [...this.store.list(owner),...(this.history?.list(owner).filter(t=>!activeStrategy(t))??[])].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,30);}
 private historical(owner:string,id:string){return this.history?.list(owner).some(t=>t.id===id&&!activeStrategy(t));}
 get funded():boolean{return this.store instanceof FundedStrategyStore;}
 start(owner:string,amount:unknown,key:string,asset?:Pick<FundedStartInput,'network'|'symbol'>,exitPolicy:ExitPolicySnapshot=DEFAULT_EXIT_POLICY):StrategyTask{
  if(this.closed)throw new AccountError('strategy_unavailable',503);
  const result=this.store instanceof FundedStrategyStore?this.store.start(owner,{amount:typeof amount==='string'?amount:'',idempotencyKey:key,network:asset?.network!,symbol:asset?.symbol!,exitPolicy},this.now()):this.store.create(owner,parseStrategyAmount(amount),key,this.now(),exitPolicy);
  if(!result.created&&(!activeStrategy(result.task)||this.engines.has(result.task.id)))return result.task;
  try{this.launch(result.task);return this.store.get(owner,result.task.id);}
  catch{this.store.update(result.task,'blocked',this.now(),'runtime_unavailable');throw new AccountError('strategy_unavailable',503);}
 }
 private launch(task:StrategyTask){
  const engine=this.factory(task);this.engines.set(task.id,engine);
  try{if(task.state==='stopping')engine.requestStop();engine.start();
   if(task.state!=='stopping')this.store.update(task,'running',this.now());
  }catch(error){this.engines.delete(task.id);void engine.close().catch(()=>{});throw error;}
  logger.log('info','strategy.started',{runId:task.id,status:task.state==='stopping'?'stopping':'running'});
 }
 restore():void{for(const task of this.store.unfinished())if(!this.engines.has(task.id)){try{this.launch(task);}catch{this.store.update(task,task.state==='stopping'?'stopping':'blocked',this.now(),'runtime_unavailable');}}}
 run():void{this.restore();const loop=()=>{this.timer=setTimeout(()=>{void this.tick().finally(()=>{if(!this.closed)loop();});},1000);};loop();}
 stop(owner:string,id:string):StrategyTask{
  if(this.closed)throw new AccountError('strategy_unavailable',503);
  const task=this.store.get(owner,id);if(!activeStrategy(task))return task;
  const updated=this.store instanceof FundedStrategyStore?this.store.requestControl(owner,id,'stop','stop-'+id,this.now()):this.store.update(task,'stopping',this.now());const engine=this.engines.get(id);engine?.requestStop();if(!engine&&this.store instanceof FundedStrategyStore&&this.store.ledger.balance(id).cost===0n)return this.store.settle(owner,id,this.now());return updated;
 }
 sell(owner:string,id:string,key:string,positionId:string):StrategyTask{if(!(this.store instanceof FundedStrategyStore))throw new AccountError('funded_mode_required',409);return this.store.requestControl(owner,id,'sell',key,this.now(),positionId);}
 private result(task:StrategyTask,engine:StrategyRuntime):StrategyDetail{
  const snapshot=engine.snapshot();const detail:StrategyDetail={task,snapshot,equity:this.store.equity(task.id)};
  if(this.store instanceof FundedStrategyStore&&snapshot.paperAccount){const t=this.store.get(task.ownerId,task.id);detail.task=t;detail.fundedAccount={kind:'funded',control:t.control,taskId:t.id,funding:t.funding,account:snapshot.paperAccount,allocatedUnits:microsToUnits(BigInt(t.amountMicros),t.funding.decimals),settledAt:t.settledAt,pendingSellPositionIds:this.store.pendingSells(task.ownerId,task.id)};}return detail;
 }
 detail(owner:string,id:string):StrategyDetail{
  if(this.historical(owner,id))return this.history!.detail(owner,id);
  const task=this.store.get(owner,id);let engine=this.engines.get(id);
  if(!engine){if(activeStrategy(task))throw new AccountError('strategy_unavailable',503);engine=this.factory(task);try{return this.result(task,engine);}finally{void engine.close();}}
  return this.result(task,engine);
 }
 getRun(owner:string,id:string,runId:string):ObservationRun|null{
  if(this.historical(owner,id))return this.history!.getRun(owner,id,runId);
  const task=this.store.get(owner,id);const existing=this.engines.get(id);if(existing)return existing.getRun(runId);
  if(activeStrategy(task))throw new AccountError('strategy_unavailable',503);
  const engine=this.factory(task);try{return engine.getRun(runId);}finally{void engine.close();}
 }
 tick():Promise<void>{if(this.ticking)return this.ticking;this.ticking=this.check().finally(()=>{this.ticking=null;});return this.ticking;}
 private async check():Promise<void>{
  for(const task of this.store.unfinished()){
   if(this.closed)return;
   let engine=this.engines.get(task.id);
   if(!engine){try{this.launch(task);engine=this.engines.get(task.id);}catch{this.store.update(task,task.state==='stopping'?'stopping':'blocked',this.now(),'runtime_unavailable');}if(!engine)continue;}
   try{
    const snapshot=engine.snapshot(),account=snapshot.paperAccount;
    const value=account?accountEquity(account,this.now()):null;
    if(value!==null&&(this.now()-(this.samples.get(task.id)??0)>=30000||task.state==='stopping'&&(!account||openPositions(account).length===0))){
     this.store.sample(task.id,value,this.now());this.samples.set(task.id,this.now());
    }
    if(task.state==='stopping'){
     if(engine.settled()&&account&&openPositions(account).length===0){try{await engine.close();}finally{this.engines.delete(task.id);}if(this.store instanceof FundedStrategyStore)this.store.settle(task.ownerId,task.id,this.now());else this.store.update(task,'stopped',this.now());}
    }else{
     const failed=snapshot.latestRun?.status==='failed'||Boolean(account&&openPositions(account).some(p=>positionRisk(account,p.id)?.status==='error'));
     this.store.update(task,failed?'blocked':'running',this.now(),failed?'upstream_unavailable':null);
    }
   }catch(error){if(this.store instanceof FundedStrategyStore){const code=error instanceof Error&&['funded_ledger_inconsistent','funding_ledger_inconsistent'].includes(error.message)?'funded_ledger_inconsistent':'funded_account_unavailable';this.store.update(task,'blocked',this.now(),code);}
    logger.log('error','strategy.check.failed',{runId:task.id,code:'strategy_check_failed'});}
  }
 }
 async close():Promise<void>{this.closed=true;if(this.timer)clearTimeout(this.timer);await this.ticking;await this.history?.close();const results=await Promise.allSettled([...this.engines.values()].map(e=>e.close()));this.engines.clear();if(results.some(r=>r.status==='rejected'))throw Error('strategy_shutdown_failed');}
}

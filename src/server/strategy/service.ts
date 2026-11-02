import {AccountError} from '../../shared/account.ts';
import {parseStrategyAmount,activeStrategy,accountEquity,type StrategyTask,type StrategyDetail} from '../../shared/strategy.ts';
import type {ObservationSnapshot,ObservationRun} from '../../shared/observation.ts';
import {StrategyStore} from './store.ts';
import {logger} from '../logging/logger.ts';
export interface StrategyRuntime {
 start():void;requestStop():void;settled():boolean;snapshot():ObservationSnapshot;getRun(id:string):ObservationRun|null;close():Promise<void>;
}
export class StrategyService {
 private store:StrategyStore;private factory:(task:StrategyTask)=>StrategyRuntime;private now:()=>number;
 private engines=new Map<string,StrategyRuntime>();private timer:ReturnType<typeof setTimeout>|null=null;
 private closed=false;private ticking:Promise<void>|null=null;private samples=new Map<string,number>();
 constructor(store:StrategyStore,factory:(task:StrategyTask)=>StrategyRuntime,now:()=>number=Date.now){this.store=store;this.factory=factory;this.now=now;}
 list(owner:string):StrategyTask[]{return this.store.list(owner);}
 start(owner:string,amount:unknown,key:string):StrategyTask{
  if(this.closed)throw new AccountError('strategy_unavailable',503);
  const result=this.store.create(owner,parseStrategyAmount(amount),key,this.now());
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
  const updated=this.store.update(task,'stopping',this.now());this.engines.get(id)?.requestStop();return updated;
 }
 detail(owner:string,id:string):StrategyDetail{
  const task=this.store.get(owner,id);let engine=this.engines.get(id);
  if(!engine){if(activeStrategy(task))throw new AccountError('strategy_unavailable',503);engine=this.factory(task);try{return {task,snapshot:engine.snapshot(),equity:this.store.equity(id)};}finally{void engine.close();}}
  return {task,snapshot:engine.snapshot(),equity:this.store.equity(id)};
 }
 getRun(owner:string,id:string,runId:string):ObservationRun|null{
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
    if(value!==null&&(this.now()-(this.samples.get(task.id)??0)>=30000||task.state==='stopping'&&!account?.position)){
     this.store.sample(task.id,value,this.now());this.samples.set(task.id,this.now());
    }
    if(task.state==='stopping'){
     if(engine.settled()&&account&&!account.position){try{await engine.close();}finally{this.engines.delete(task.id);}this.store.update(task,'stopped',this.now());}
    }else{
     const failed=snapshot.latestRun?.status==='failed'||account?.risk?.status==='error';
     this.store.update(task,failed?'blocked':'running',this.now(),failed?'upstream_unavailable':null);
    }
   }catch{logger.log('error','strategy.check.failed',{runId:task.id,code:'strategy_check_failed'});}
  }
 }
 async close():Promise<void>{this.closed=true;if(this.timer)clearTimeout(this.timer);await this.ticking;const results=await Promise.allSettled([...this.engines.values()].map(e=>e.close()));this.engines.clear();if(results.some(r=>r.status==='rejected'))throw Error('strategy_shutdown_failed');}
}

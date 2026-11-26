import {join} from 'node:path';
import type {StrategyTask} from '../../shared/strategy.ts';
import type {MarketSource} from '../sources/types.ts';
import type {TokenEvidenceSource} from '../sources/gmgn/evidence.ts';
import type {PaperQuoteSource} from '../sources/gmgn/quote.ts';
import type {MarketJudge} from '../judgments/marketJudge.ts';
import type {ChainJudge} from '../judgments/chainJudge.ts';
import type {CandidatePicker} from '../judgments/candidatePicker.ts';
import {ObservationStore} from '../storage/observationStore.ts';
import {ObservationRunner} from '../observation/runner.ts';
import {PaperRiskMonitor} from '../trading/riskMonitor.ts';
import {PaperEntryWorkflow} from '../trading/entryWorkflow.ts';
import {stopWorkers} from '../lifecycle.ts';
import type {StrategyRuntime} from './service.ts';
export interface Dependencies {accountFactory?:(task:StrategyTask)=>import('../trading/repository.ts').TradingAccountRepository;source:MarketSource;evidence?:TokenEvidenceSource;quotes:PaperQuoteSource;judge:MarketJudge;chainJudge?:ChainJudge;picker?:CandidatePicker;intervalMs:number;}
export function createStrategyRuntimeFactory(directory:string,dependencies:Dependencies):(task:StrategyTask)=>StrategyRuntime {
 return task=>{
  // Registry IDs are server-generated; never derive storage paths from email or request data.
  if(!/^[a-f0-9-]{36}$/.test(task.id))throw Error('invalid_strategy_id');
  const store=new ObservationStore(join(directory,'strategies',task.id,'office.sqlite'),task.amountMicros,dependencies.accountFactory?.(task),task.exitPolicy);
  const risk=new PaperRiskMonitor({store:store.paper,quotes:dependencies.quotes,autoExecution:true});
  const runner=new ObservationRunner({store,...dependencies,batchTrading:true,paperEntry:new PaperEntryWorkflow(store.paper,dependencies.quotes),riskMonitor:risk});
  let started=false,stopping=false,settled=false,closed=false;
  let draining:Promise<void>|null=null;
  return {
   start(){if(started||closed)return;started=true;risk.start();if(!stopping)runner.start();},
   requestStop(){
    if(stopping||closed)return;stopping=true;risk.requestExit();
    draining=runner.stop().finally(()=>{settled=true;if(started)void risk.checkOnce();});
    void draining.catch(()=>{});
   },
   settled:()=>settled,
   snapshot:()=>runner.snapshot(),getRun:id=>store.get(id),
   async close(){
    if(closed)return;closed=true;
    if(!started&&!draining){store.close();return;}
    try{await stopWorkers([runner,risk]);await draining;}finally{store.close();}
   },
  };
 };
}

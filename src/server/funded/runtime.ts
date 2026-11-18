import type {FundingStore} from '../funding/store.ts';
import type {FundedStrategyStore} from './strategyStore.ts';
import {FundedTradingStore} from './tradingStore.ts';
import {createStrategyRuntimeFactory,type Dependencies} from '../strategy/runtime.ts';
export function createFundedRuntimeFactory(directory:string,funding:FundingStore,registry:FundedStrategyStore,dependencies:Dependencies){
 return createStrategyRuntimeFactory(directory,{...dependencies,accountFactory:task=>new FundedTradingStore(funding,registry,task.ownerId,task.id)});
}

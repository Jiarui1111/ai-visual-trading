import {WithdrawalService} from '../withdrawals/service.ts';
import {inspectFundingConfig} from './configuration.ts';import {join} from 'node:path';import {FundingStore} from './store.ts';import {FundingService} from './service.ts';import {logger} from '../logging/logger.ts';
export function createFundingApplication(directory:string,env:Record<string,string|undefined>){
 const {config,status}=inspectFundingConfig(env.FUNDING_CONFIG_FILE);
 logger.log(status==='configured'?'info':'warn','funding.config.status',{code:status,status:status==='configured'?'configured':'unavailable'});
 const store=new FundingStore(join(directory,'funding.sqlite'));const service=new FundingService(store,config);
 return {store,service,withdrawals:new WithdrawalService(store,service,config)};
}

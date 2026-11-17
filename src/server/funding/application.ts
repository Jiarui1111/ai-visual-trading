import {readFileSync} from 'node:fs';
import {readWithdrawalConfig} from '../withdrawals/config.ts';
import {WithdrawalService} from '../withdrawals/service.ts';
import {withdrawalDelivery} from '../withdrawals/verification.ts';
import {readIdentityConfig} from '../identity/config.ts';
import {inspectFundingConfig} from './configuration.ts';import {join} from 'node:path';import {FundingStore} from './store.ts';import {FundingService} from './service.ts';import {logger} from '../logging/logger.ts';
export function createFundingApplication(directory:string,env:Record<string,string|undefined>){
 const {config,status}=inspectFundingConfig(env.FUNDING_CONFIG_FILE);
 logger.log(status==='configured'?'info':'warn','funding.config.status',{code:status,status:status==='configured'?'configured':'unavailable'});
 const store=new FundingStore(join(directory,'funding.sqlite'));const service=new FundingService(store,config);
 const identity=readIdentityConfig(env,Number(env.PORT??8000));let settings:unknown;
 try{if(env.WITHDRAWAL_CONFIG_FILE)settings=JSON.parse(readFileSync(env.WITHDRAWAL_CONFIG_FILE,'utf8'));}catch{settings={};}
 let policy:ReturnType<typeof readWithdrawalConfig>;try{policy=readWithdrawalConfig(settings,identity);}catch{policy={enabled:false,admins:[],policies:[]};logger.log('error','withdrawal.config.failed',{code:'withdrawal_invalid_config'});}
 return {store,service,withdrawals:new WithdrawalService(store,service,config,policy,withdrawalDelivery(identity))};
}

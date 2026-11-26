import {openPositions,positionRisk} from './tradingAccount.ts';
import {AccountError} from './account.ts';
import type {ObservationSnapshot} from './observation.ts';
import type {PaperAccountSnapshot} from './paperTrading.ts';
import {PAPER_ENTRY_POLICY} from './paperPolicy.ts';
import type {ExitPolicySnapshot} from './exitPolicy.ts';
export const STRATEGY_LIMITS=Object.freeze({minimum:'1',maximum:'1000000',defaultAmount:'1000'});
export type StrategyState='starting'|'running'|'blocked'|'stopping'|'stopped'|'failed';
export interface StrategyTask {id:string;ownerId:string;amountMicros:number;exitPolicy:ExitPolicySnapshot;state:StrategyState;createdAt:string;finishedAt:string|null;error:string|null;}
export interface EquitySample {time:string;equityMicros:number;}
export interface StrategyDetail {task:StrategyTask;snapshot:ObservationSnapshot;equity:EquitySample[];fundedAccount?:import('./fundedStrategy.ts').FundedAccountView;}
export const activeStrategy=(task:StrategyTask)=>!['stopped','failed'].includes(task.state);
export function parseStrategyAmount(value:unknown):number {
 if(typeof value!=='string'||!/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(value))throw new AccountError('invalid_strategy_amount');
 const [whole,decimal='']=value.split('.');const micros=Number(BigInt(whole)*1000000n+BigInt(decimal.padEnd(2,'0'))*10000n);
 if(micros<1000000||micros>1000000000000)throw new AccountError('invalid_strategy_amount');return micros;
}
export function accountEquity(account:PaperAccountSnapshot,now=Date.now()):number|null {
 let equity=account.cashMicros;
 for(const position of openPositions(account)){
  const risk=positionRisk(account,position.id),a=risk?.assessment;
  if(!a||a.positionId!==position.id||!['holding','signal'].includes(risk!.status))return null;
  const age=now-Date.parse(a.quote.fetchedAt);if(age<0||age>PAPER_ENTRY_POLICY.quoteAgeMs)return null;
  equity+=a.creditMicros;if(!Number.isSafeInteger(equity))return null;
 }
 return equity;
}

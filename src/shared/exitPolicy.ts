import {AccountError} from './account.ts';

export interface ExitPolicySnapshot {
  version:'paper-exit-v1';
  stopLossBps:number;
  takeProfitBps:number;
  maximumHoldMs:number;
}

export const LEGACY_EXIT_POLICY_V1:Readonly<ExitPolicySnapshot>=Object.freeze({
  version:'paper-exit-v1',stopLossBps:1000,takeProfitBps:2000,maximumHoldMs:60*60*1000,
});
export const DEFAULT_EXIT_POLICY:Readonly<ExitPolicySnapshot>=LEGACY_EXIT_POLICY_V1;

export function isExitPolicySnapshot(value:unknown):value is ExitPolicySnapshot {
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const policy=value as Record<string,unknown>;
  return policy.version==='paper-exit-v1'
    &&Number.isSafeInteger(policy.stopLossBps)&&Number(policy.stopLossBps)>=100&&Number(policy.stopLossBps)<=3000&&Number(policy.stopLossBps)%100===0
    &&Number.isSafeInteger(policy.takeProfitBps)&&Number(policy.takeProfitBps)>=100&&Number(policy.takeProfitBps)<=10000&&Number(policy.takeProfitBps)%100===0
    &&Number.isSafeInteger(policy.maximumHoldMs)&&Number(policy.maximumHoldMs)>=300000&&Number(policy.maximumHoldMs)<=86400000&&Number(policy.maximumHoldMs)%300000===0;
}

export function parseExitPolicy(value:unknown):ExitPolicySnapshot {
  if(value===undefined)return {...DEFAULT_EXIT_POLICY};
  if(!value||typeof value!=='object'||Array.isArray(value))throw new AccountError('invalid_strategy_policy');
  const input=value as Record<string,unknown>,allowed=['stopLossBps','takeProfitBps','maximumHoldMs'];
  if(Object.keys(input).length===4&&isExitPolicySnapshot(input))return {...input};
  if(Object.keys(input).length!==allowed.length||Object.keys(input).some(key=>!allowed.includes(key)))throw new AccountError('invalid_strategy_policy');
  const policy={version:'paper-exit-v1' as const,stopLossBps:input.stopLossBps as number,takeProfitBps:input.takeProfitBps as number,maximumHoldMs:input.maximumHoldMs as number};
  if(!isExitPolicySnapshot(policy))throw new AccountError('invalid_strategy_policy');
  return policy;
}

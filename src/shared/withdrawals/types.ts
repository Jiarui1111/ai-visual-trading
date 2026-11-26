import type {FundingNetwork,FundingSymbol,FundingAsset} from '../funding/types.ts';
export interface WithdrawalPolicy extends FundingAsset {network:FundingNetwork;feeUnits:string;minUnits:string;maxUnits:string;senders?:string[];}
export interface WithdrawalInput {network:FundingNetwork;symbol:FundingSymbol;address:string;units:string;}
export interface WithdrawalQuote extends WithdrawalInput {id:string;ownerId:string;contract:string;decimals:6|18;feeUnits:string;totalUnits:string;createdAt:number;expiresAt:number;policy:WithdrawalPolicy;}
export const WITHDRAWAL_STATES=['pending_review','approved','sending','confirming','completed','rejected','cancelled','needs_attention'] as const;
export type WithdrawalState=typeof WITHDRAWAL_STATES[number];
export interface PayoutAttempt {hash:string;index:number;actor:string;createdAt:number;observations:{result:string;time:number}[];}
export interface Withdrawal {attempts?:PayoutAttempt[];id:string;ownerId:string;quote:WithdrawalQuote;state:WithdrawalState;createdAt:number;updatedAt:number;claimedBy:string|null;baseline:number|null;transactionHash:string|null;logIndex:number|null;reason:string;payoutReference?:string;}
export interface WithdrawalSnapshot {enabled:boolean;admin:boolean;policies:WithdrawalPolicy[];requests:Withdrawal[];}

import {isRecord} from '../../shared/judgmentValidation.ts';import type {Withdrawal} from '../../shared/withdrawals/types.ts';import {evmDeposits} from '../funding/receipts.ts';import {rpcHeight} from '../funding/rpc.ts';
export type PayoutResult={status:'pending'}|{status:'mismatch';reason:string}|{status:'confirmed';eventId:string};
export function verifyPayout(row:Withdrawal,receipt:unknown,canonicalHash:string,confirmedHeight:number):PayoutResult{
 if(receipt===null)return {status:'pending'};if(!isRecord(receipt))throw Error('withdrawal_invalid_receipt');
 const height=rpcHeight(receipt.blockNumber);if(height>confirmedHeight||String(receipt.blockHash).toLowerCase()!==canonicalHash.toLowerCase())return {status:'pending'};
 if(row.baseline===null||height<=row.baseline||receipt.status!=='0x1')return {status:'mismatch',reason:'withdrawal_failed_or_historical'};
 const q=row.quote;const events=evmDeposits(receipt,{network:q.network,hash:row.transactionHash!,receiver:q.address,asset:{symbol:q.symbol,contract:q.contract,decimals:q.decimals},after:row.baseline,finalized:confirmedHeight,canonicalHash});
 const event=events.find(e=>e.id===`${q.network}:${row.transactionHash}:${row.logIndex}`);
 if(!event||event.units!==q.units||!Array.isArray(receipt.logs))return {status:'mismatch',reason:'withdrawal_transfer_mismatch'};
 const log=receipt.logs.find(l=>isRecord(l)&&rpcHeight(l.logIndex)===row.logIndex);
 if(!isRecord(log)||!Array.isArray(log.topics)||typeof log.topics[1]!=='string'||!(q.policy.senders??[]).some(sender=>(log.topics as unknown[])[1]==='0x'+sender.slice(2).padStart(64,'0')))return {status:'mismatch',reason:'withdrawal_sender_mismatch'};
 return {status:'confirmed',eventId:event.id};
}

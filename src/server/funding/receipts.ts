import {isRecord} from '../../shared/judgmentValidation.ts';
import {normalizeAddress,positiveUnits,type FundingAsset,type FundingNetwork,type DepositEvent} from '../../shared/funding/types.ts';
const transfer='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const hex=(v:unknown):v is string=>typeof v==='string'&&/^0x[0-9a-f]+$/i.test(v);
const number=(v:unknown):number=>hex(v)&&BigInt(v)<=BigInt(Number.MAX_SAFE_INTEGER)?Number(BigInt(v)):-1;
export function evmDeposits(value:unknown,ctx:{network:'ethereum'|'bsc';hash:string;receiver:string;asset:FundingAsset;after:number;finalized:number;canonicalHash:string}):DepositEvent[]{
 if(!isRecord(value)||value.status!=='0x1'||String(value.transactionHash).toLowerCase()!==ctx.hash.toLowerCase()||String(value.blockHash).toLowerCase()!==ctx.canonicalHash.toLowerCase()||number(value.blockNumber)<=ctx.after||number(value.blockNumber)>ctx.finalized||!Array.isArray(value.logs))return [];
 return value.logs.flatMap(log=>{
  if(!isRecord(log)||log.removed===true||String(log.address).toLowerCase()!==ctx.asset.contract||String(log.transactionHash).toLowerCase()!==ctx.hash.toLowerCase()||log.blockHash!==value.blockHash||log.blockNumber!==value.blockNumber||!Array.isArray(log.topics)||log.topics.length!==3||log.topics[0]!==transfer||log.topics[2]!=='0x'+ctx.receiver.slice(2).padStart(64,'0')||typeof log.data!=='string'||!/^0x[0-9a-f]{64}$/i.test(log.data)||number(log.logIndex)<0)return [];
  const units=BigInt(log.data).toString();if(!positiveUnits(units))return [];
  return [{id:`${ctx.network}:${ctx.hash.toLowerCase()}:${number(log.logIndex)}`,network:ctx.network,symbol:ctx.asset.symbol,contract:ctx.asset.contract,receiver:ctx.receiver,transactionHash:ctx.hash.toLowerCase(),units}];
 });
}

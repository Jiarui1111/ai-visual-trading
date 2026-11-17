import {randomUUID} from 'node:crypto';
import {isRecord} from '../../shared/judgmentValidation.ts';
import type {FundingNetworkConfig} from '../../shared/funding/types.ts';
export type FundingRpc=(method:string,params:unknown[],network:FundingNetworkConfig)=>Promise<unknown>;
export const fundingRpc:FundingRpc=async(method,params,network)=>{
 const id=randomUUID();const response=await fetch(network.rpcUrl,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id,method,params}),signal:AbortSignal.timeout(12000)});
 if(!response.ok||!response.body)throw Error('funding_rpc_unavailable');
 const reader=response.body.getReader();const chunks:Uint8Array[]=[];let length=0;
 try{for(;;){const part=await reader.read();if(part.done)break;length+=part.value.length;if(length>4*1024*1024)throw Error('funding_rpc_payload');chunks.push(part.value);}}finally{await reader.cancel().catch(()=>{});}
 const data:unknown=JSON.parse(Buffer.concat(chunks).toString());if(!isRecord(data)||data.id!==id||data.error||!Object.hasOwn(data,'result'))throw Error('funding_rpc_invalid');return data.result;
};
export function rpcHeight(value:unknown):number{
 if(typeof value==='number'&&Number.isSafeInteger(value)&&value>=0)return value;
 if(typeof value==='string'&&/^0x[0-9a-f]+$/i.test(value)&&BigInt(value)<=BigInt(Number.MAX_SAFE_INTEGER))return Number(BigInt(value));throw Error('funding_rpc_height');
}

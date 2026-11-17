import {isRecord} from '../../shared/judgmentValidation.ts';
import type {FundingNetworkConfig} from '../../shared/funding/types.ts';
import {FundingStore,type Binding} from './store.ts';import type {FundingRpc} from './rpc.ts';import {rpcHeight} from './rpc.ts';
const transfer='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
export async function scanAddress(store:FundingStore,network:FundingNetworkConfig,binding:Binding,head:number,rpc:FundingRpc):Promise<void>{
 const call=(method:string,params:unknown[])=>rpc(method,params,network);

  const from=binding.cursor?rpcHeight(binding.cursor):binding.after;const end=Math.min(head-network.confirmations,from+500);if(end<=from)return;
  const result=await call('eth_getLogs',[{fromBlock:'0x'+(from+1).toString(16),toBlock:'0x'+end.toString(16),address:network.assets.map(a=>a.contract),topics:[transfer,null,'0x'+binding.address.slice(2).padStart(64,'0')]}]);
  if(!Array.isArray(result))throw Error('funding_rpc_logs');
  for(const log of result){if(!isRecord(log)||typeof log.transactionHash!=='string'||!/^0x[0-9a-f]{64}$/i.test(log.transactionHash))throw Error('funding_rpc_logs');const asset=network.assets.find(a=>a.contract===String(log.address).toLowerCase());if(asset)store.queue(binding.userId,network.id,asset.symbol,log.transactionHash.toLowerCase(),Date.now(),true);}
  store.cursor(binding,'0x'+end.toString(16));
}

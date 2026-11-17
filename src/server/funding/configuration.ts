import {readFileSync} from 'node:fs';
import {parseFundingConfig,type FundingConfig} from '../../shared/funding/types.ts';
export type FundingConfigStatus='not_configured'|'unreadable'|'invalid'|'empty'|'addresses_missing'|'configured';
/** Diagnostics expose status only, never RPC credentials or configuration contents. */
export function inspectFundingConfig(path:string|undefined,read:(path:string)=>string=p=>readFileSync(p,'utf8')):{status:FundingConfigStatus;config:FundingConfig}{
 const empty:FundingConfig={networks:[]};if(!path?.trim())return {status:'not_configured',config:empty};
 let text:string;try{text=read(path);}catch{return {status:'unreadable',config:empty};}
 let config:FundingConfig;try{config=parseFundingConfig(JSON.parse(text));}catch{return {status:'invalid',config:empty};}
 return {status:!config.networks.length?'empty':config.networks.every(n=>!n.receivers.length)?'addresses_missing':'configured',config};
}

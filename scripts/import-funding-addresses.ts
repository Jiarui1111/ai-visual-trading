/** Public addresses only. Example: node --experimental-strip-types scripts/import-funding-addresses.ts <database> <network> <addresses.json> [--apply] */
import {readFileSync} from 'node:fs';
import {FundingStore} from '../src/server/funding/store.ts';
import {AddressPool} from '../src/server/funding/addressPool.ts';
import {isNetwork,normalizeAddress} from '../src/shared/funding/types.ts';
const [database,network,file,mode]=process.argv.slice(2);
if(!database||!isNetwork(network)||!file||mode!==undefined&&mode!=='--apply')throw Error('Usage: <database> <ethereum|bsc> <addresses.json> [--apply]');
const value:unknown=JSON.parse(readFileSync(file,'utf8'));
if(!Array.isArray(value)||value.length>10000)throw Error('Expected a JSON array of public addresses.');
const addresses=value.map(a=>normalizeAddress(network,a));
if(mode!=='--apply')console.log(JSON.stringify({dryRun:true,network,validAddresses:new Set(addresses).size}));
else {const store=new FundingStore(database);try{console.log(JSON.stringify({dryRun:false,network,...new AddressPool(store).import(network,addresses,'address-import',Date.now())}));}finally{store.close();}}

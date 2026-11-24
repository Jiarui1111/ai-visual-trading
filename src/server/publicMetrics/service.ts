import type {DatabaseSync} from 'node:sqlite';

export interface PublicMetrics {
  tradingVolumeMicros: string;
  depositedMicros: string;
  generatedAt: string;
}

const tableExists=(db:DatabaseSync,name:string):boolean=>Boolean(db.prepare("SELECT 1 AS present FROM sqlite_master WHERE type='table' AND name=?").get(name));
const rawInteger=(value:unknown):bigint=>{
  const text=String(value);
  if(!/^\d{1,78}$/.test(text))throw new Error('public_metrics_integrity');
  return BigInt(text);
};
const decimalCount=(value:unknown):number=>{
  const decimals=Number(value);
  if(!Number.isInteger(decimals)||decimals<0||decimals>36)throw new Error('public_metrics_integrity');
  return decimals;
};
function usdMicros(units:bigint,decimals:number):bigint{
  return decimals<=6?units*10n**BigInt(6-decimals):units/10n**BigInt(decimals-6);
}
function depositedMicros(db:DatabaseSync):bigint{
  if(!tableExists(db,'funding_deposits'))return 0n;
  const rows=db.prepare("SELECT network,symbol,units FROM funding_deposits WHERE symbol IN ('USDT','USDC')").all();
  if(!rows.length)return 0n;
  if(!tableExists(db,'funding_assets'))throw new Error('public_metrics_integrity');
  const asset=db.prepare('SELECT decimals FROM funding_assets WHERE network=? AND symbol=?');
  return rows.reduce((total,row)=>{
    const metadata=asset.get(String(row.network),String(row.symbol));
    if(!metadata)throw new Error('public_metrics_integrity');
    return total+usdMicros(rawInteger(row.units),decimalCount(metadata.decimals));
  },0n);
}
function tradingVolumeMicros(db:DatabaseSync):bigint{
  if(!tableExists(db,'funded_events'))return 0n;
  const rows=db.prepare("SELECT payload FROM funded_events WHERE kind IN ('buy','sell')").all();
  return rows.reduce((total,row)=>{
    let payload:unknown;
    try{payload=JSON.parse(String(row.payload));}catch{throw new Error('public_metrics_integrity');}
    if(typeof payload!=='object'||payload===null||Array.isArray(payload))throw new Error('public_metrics_integrity');
    const notional=(payload as Record<string,unknown>).notionalMicros;
    if(typeof notional!=='number'||!Number.isSafeInteger(notional)||notional<0)throw new Error('public_metrics_integrity');
    return total+BigInt(notional);
  },0n);
}

/** Aggregate only public-safe totals; never return individual account or event data. */
export function readPublicMetrics(db:DatabaseSync,now=Date.now()):PublicMetrics{
  if(!Number.isFinite(now))throw new Error('public_metrics_integrity');
  return {
    tradingVolumeMicros:tradingVolumeMicros(db).toString(),
    depositedMicros:depositedMicros(db).toString(),
    generatedAt:new Date(now).toISOString(),
  };
}

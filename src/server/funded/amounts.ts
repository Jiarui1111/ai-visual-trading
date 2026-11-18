const valid=(units:string)=>{if(!/^\d{1,78}$/.test(units))throw Error('funded_invalid_amount');return BigInt(units);};
const factor=(decimals:6|18)=>{if(decimals!==6&&decimals!==18)throw Error('funded_invalid_decimals');return 10n**BigInt(decimals-6);};
export function unitsToMicros(units:string,decimals:6|18):{micros:bigint;remainderUnits:bigint}{const n=valid(units),f=factor(decimals);return {micros:n/f,remainderUnits:n%f};}
export function microsToUnits(micros:bigint,decimals:6|18):string{if(micros<0n)throw Error('funded_invalid_amount');const units=(micros*factor(decimals)).toString();valid(units);return units;}

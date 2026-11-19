import type {PaperAccountSnapshot,PaperPosition,PaperRiskState} from './paperTrading.ts';
export function openPositions(a:PaperAccountSnapshot):PaperPosition[]{return a.positions??(a.position?[a.position]:[]);}
export function positionRisk(a:PaperAccountSnapshot,id:string):PaperRiskState|undefined{
 const risk=a.positionRisks?.[id]??(a.risk?.assessment?.positionId===id?a.risk:undefined);
 const p=openPositions(a).find(p=>p.id===id),x=risk?.assessment;
 return x&&(x.positionId!==id||p&&(x.tokenId!==p.tokenId||x.costMicros!==p.costMicros||x.quantityAtoms!==p.quantityAtoms))?undefined:risk;
}
/** Derived aliases are not serialized or stored; canonical state remains arrays/maps. */
export function accountCompatibility(a:PaperAccountSnapshot):PaperAccountSnapshot{
 const legacyRisk=a.risk;
 Object.defineProperty(a,'position',{enumerable:false,get:()=>a.positions?.length===1?a.positions[0]:null});
 Object.defineProperty(a,'risk',{enumerable:false,get:()=>a.positions?.length===1?a.positionRisks?.[a.positions[0].id]:Object.values(a.positionRisks??{}).at(-1)??legacyRisk});
 return a;
}

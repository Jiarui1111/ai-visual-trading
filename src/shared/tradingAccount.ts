import type {PaperAccountSnapshot,PaperPosition,PaperRiskState} from './paperTrading.ts';
export function openPositions(a:PaperAccountSnapshot):PaperPosition[]{return a.positions??(a.position?[a.position]:[]);}
export function positionRisk(a:PaperAccountSnapshot,id:string):PaperRiskState|undefined{
 const risk=a.positionRisks?.[id]??(a.risk?.assessment?.positionId===id?a.risk:undefined);
 return risk?.assessment&&risk.assessment.positionId!==id?undefined:risk;
}
/** Derived aliases are not serialized or stored; canonical state remains arrays/maps. */
export function accountCompatibility(a:PaperAccountSnapshot):PaperAccountSnapshot{
 const legacyRisk=a.risk;
 Object.defineProperty(a,'position',{enumerable:false,get:()=>a.positions?.length===1?a.positions[0]:null});
 Object.defineProperty(a,'risk',{enumerable:false,get:()=>a.positions?.length===1?a.positionRisks?.[a.positions[0].id]:Object.values(a.positionRisks??{}).at(-1)??legacyRisk});
 return a;
}

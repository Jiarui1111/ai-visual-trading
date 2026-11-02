import {tr,th,trText,getLocale,formatNumber,formatDate} from '../i18n/index.ts';
import type {StrategyTask,StrategyDetail} from '../../shared/strategy.ts';
import {isObservationRun,isObservationSnapshot} from '../../shared/observationValidation.ts';
import {isRecord} from '../../shared/judgmentValidation.ts';
export class AuthenticationRequired extends Error{}
const messages:Record<string,string>={invalid_strategy_amount:'请输入 $1–$1,000,000 的模拟金额，最多两位小数。',strategy_already_running:'你已有运行中的任务，请先查看或停止该任务。',idempotency_conflict:'运行金额已变化，请刷新确认当前任务。',strategy_capacity:'当前运行名额已满，请稍后再试。',rate_limited:'启动次数过多，请稍后再试。',strategy_not_found:'该运行不存在或不属于当前账户。',strategy_unavailable:'运行服务暂不可用，已开始的任务请勿重复创建。',invalid_origin:'访问地址不一致，请使用服务配置的地址。'};
async function request(path:string,body?:unknown,signal?:AbortSignal):Promise<unknown>{
 const response=await fetch(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',headers:body===undefined?{}:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000)});
 if(response.status===401)throw new AuthenticationRequired(tr("m18b4f39557"));
 const data:unknown=await response.json();if(!response.ok)throw Error(isRecord(data)?(messages[String(data.error)]?trText(messages[String(data.error)]):undefined)??tr("m8c2dc7ac6b"):tr("m8c2dc7ac6b"));return data;
}
const date=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v));
function isTask(v:unknown):v is StrategyTask{return isRecord(v)&&typeof v.id==='string'&&/^[a-f0-9-]{36}$/.test(v.id)&&typeof v.ownerId==='string'&&typeof v.amountMicros==='number'&&Number.isSafeInteger(v.amountMicros)&&v.amountMicros>0&&['starting','running','blocked','stopping','stopped','failed'].includes(String(v.state))&&date(v.createdAt)&&(v.finishedAt===null||date(v.finishedAt))&&(v.error===null||typeof v.error==='string');}
export async function getTasks(signal?:AbortSignal):Promise<StrategyTask[]>{const data=await request('/api/strategy/tasks',undefined,signal);if(!isRecord(data)||!Array.isArray(data.tasks)||data.tasks.length>30||!data.tasks.every(isTask))throw Error(tr("mdc41297b23"));return data.tasks;}
export async function getTask(id:string,signal?:AbortSignal):Promise<StrategyDetail>{
 const data=await request('/api/strategy/tasks/'+encodeURIComponent(id),undefined,signal);
 if(!isRecord(data)||!isTask(data.task)||data.task.id!==id||!isObservationSnapshot(data.snapshot)||!Array.isArray(data.equity)||data.equity.length>240||!data.equity.every(v=>isRecord(v)&&date(v.time)&&typeof v.equityMicros==='number'&&Number.isSafeInteger(v.equityMicros)&&v.equityMicros>=0))throw Error(tr("medfba6ad80"));
 return data as unknown as StrategyDetail;
}
export async function getScan(task:string,id:string,signal?:AbortSignal){const data=await request(`/api/strategy/tasks/${encodeURIComponent(task)}/scans/${encodeURIComponent(id)}`,undefined,signal);if(!isObservationRun(data)||data.id!==id)throw Error(tr("m214ff0ced5"));return data;}
export async function startTask(amount:string,idempotencyKey:string){const data=await request('/api/strategy/tasks',{amount,idempotencyKey});if(!isRecord(data)||!isTask(data.task))throw Error(tr("m17995f9fe7"));return data.task;}
export async function stopTask(id:string){await request(`/api/strategy/tasks/${encodeURIComponent(id)}/stop`,{});}

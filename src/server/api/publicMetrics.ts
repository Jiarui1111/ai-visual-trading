import type {DatabaseSync} from 'node:sqlite';
import {readPublicMetrics,type PublicMetrics} from '../publicMetrics/service.ts';

const MAX_AGE_MS=30_000;
const cache=new WeakMap<DatabaseSync,{expiresAt:number;value:PublicMetrics}>();
const cacheHeaders={'Cache-Control':'public, max-age=30, stale-while-revalidate=60','Content-Type':'application/json; charset=utf-8'};

export function handlePublicMetricsRequest(request:Request,db?:DatabaseSync):Response|null{
  const url=new URL(request.url);
  if(!url.pathname.startsWith('/api/public/metrics'))return null;
  const json=(body:unknown,status=200,headers:Record<string,string>={})=>Response.json(body,{status,headers:{...cacheHeaders,...headers}});
  if(url.pathname!=='/api/public/metrics')return json({error:'not_found'},404,{'Cache-Control':'no-store'});
  if(request.method!=='GET')return json({error:'method_not_allowed'},405,{Allow:'GET','Cache-Control':'no-store'});
  if(url.search)return json({error:'invalid_request'},400,{'Cache-Control':'no-store'});
  if(!db)return json({error:'public_metrics_unavailable'},503,{'Cache-Control':'no-store'});
  const now=Date.now(),prior=cache.get(db);
  if(prior&&prior.expiresAt>now)return json(prior.value);
  try{
    const value=readPublicMetrics(db,now);
    cache.set(db,{expiresAt:now+MAX_AGE_MS,value});
    return json(value);
  }catch{
    return json({error:'public_metrics_unavailable'},503,{'Cache-Control':'no-store'});
  }
}

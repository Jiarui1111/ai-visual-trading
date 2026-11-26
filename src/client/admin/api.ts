export class AdminApiError extends Error {
  status:number;
  constructor(status:number,code:string){super(code);this.status=status;}
}

let csrfToken='';
export function setCsrfToken(value:string){csrfToken=value;}

export async function adminRequest<T=unknown>(path:string,body?:unknown):Promise<T>{
  const response=await fetch(`/api/admin/${path}`,{
    method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(20000),
    headers:body===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),
  });
  const value:unknown=await response.json().catch(()=>null);
  if(!response.ok){const code=value&&typeof value==='object'&&'error'in value?String(value.error):'request_failed';throw new AdminApiError(response.status,code);}
  return value as T;
}

export function escapeHtml(value:unknown):string{return String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));}
export function formatDate(value:string|number):string{const date=new Date(value);return Number.isFinite(date.getTime())?new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(date):'—';}

import {isNetwork,isSymbol,type FundingNetwork,type FundingSymbol} from '../../shared/funding/types.ts';
import {WITHDRAWAL_STATES,type Withdrawal,type WithdrawalState} from '../../shared/withdrawals/types.ts';
import {FundingStore,type AdminCreditInput} from '../funding/store.ts';
import {IdentityStore} from '../identity/store.ts';
import type {AdminSession} from './store.ts';
import type {WithdrawalService} from '../withdrawals/service.ts';

const maximumPageSize=50;
const maximumRangeMs=3660*24*60*60*1000;
type Cursor={at:number|string;id:string};

function normalizedQuery(value:string|null,max=200):string{
  const query=(value??'').trim();
  if(query.length>max||/[\u0000-\u001f\u007f]/.test(query))throw new Error('admin_invalid_request');
  return query;
}

function parseDate(value:string|null):number|null{
  if(value===null||value==='')return null;
  if(value.length>40||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value))throw new Error('admin_invalid_request');
  const time=Date.parse(value);if(!Number.isSafeInteger(time))throw new Error('admin_invalid_request');
  return time;
}

function parseRange(params:URLSearchParams):{from:number|null;to:number|null}{
  const from=parseDate(params.get('from')),to=parseDate(params.get('to'));
  if(from!==null&&to!==null&&(from>to||to-from>maximumRangeMs))throw new Error('admin_invalid_request');
  if(from!==null&&to===null&&Date.now()-from>maximumRangeMs)throw new Error('admin_invalid_request');
  if(from===null&&to!==null&&to-Date.now()>maximumRangeMs)throw new Error('admin_invalid_request');
  return {from,to};
}

function parseLimit(value:string|null):number{
  if(value===null)return 25;
  if(!/^\d{1,2}$/.test(value))throw new Error('admin_invalid_request');
  const limit=Number(value);if(limit<1||limit>maximumPageSize)throw new Error('admin_invalid_request');return limit;
}

function readCursor(value:string|null,kind:'number'|'string'):Cursor|null{
  if(!value)return null;
  if(value.length>512||!/^[A-Za-z0-9_-]+$/.test(value))throw new Error('admin_invalid_request');
  let parsed:unknown;try{parsed=JSON.parse(Buffer.from(value,'base64url').toString('utf8'));}catch{throw new Error('admin_invalid_request');}
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error('admin_invalid_request');
  const row=parsed as Record<string,unknown>;
  if(Object.keys(row).sort().join(',')!=='at,id'||typeof row.id!=='string'||row.id.length<1||row.id.length>100)throw new Error('admin_invalid_request');
  if(kind==='number'&&(!Number.isSafeInteger(row.at)||Number(row.at)<0)||kind==='string'&&(typeof row.at!=='string'||!Number.isFinite(Date.parse(row.at))))throw new Error('admin_invalid_request');
  return {at:row.at as number|string,id:row.id};
}

function encodeCursor(at:number|string,id:string):string{return Buffer.from(JSON.stringify({at,id})).toString('base64url');}
function cursorNumber(cursor:Cursor|null):{createdAt:number;id:string}|null{return cursor?{createdAt:Number(cursor.at),id:cursor.id}:null;}
function cursorString(cursor:Cursor|null):{createdAt:string;id:string}|null{return cursor?{createdAt:String(cursor.at),id:cursor.id}:null;}
function emptyPage<T>(){return {items:[] as T[],nextCursor:null as string|null};}

export function maskAddress(address:string):string{
  return address.length<18?'••••••••':`${address.slice(0,8)}…${address.slice(-6)}`;
}

export class AdminQueryService {
  private identity:IdentityStore;
  private funds:FundingStore;
  private withdrawals:WithdrawalService;
  constructor(identity:IdentityStore,funds:FundingStore,withdrawals:WithdrawalService){this.identity=identity;this.funds=funds;this.withdrawals=withdrawals;}

  users(params:URLSearchParams){
    const query=normalizedQuery(params.get('query'),254),{from,to}=parseRange(params),limit=parseLimit(params.get('limit'));
    const cursor=readCursor(params.get('cursor'),'number');
    const page=this.identity.adminListUsers({query,from,to,cursor:cursorNumber(cursor),limit});
    const last=page.items.at(-1);
    return {items:page.items,nextCursor:page.hasMore&&last?encodeCursor(Date.parse(last.registeredAt),last.id):null};
  }

  deposits(params:URLSearchParams){
    const query=normalizedQuery(params.get('query'),200),{from,to}=parseRange(params),limit=parseLimit(params.get('limit'));
    const networkValue=params.get('network'),symbolValue=params.get('symbol');
    if(networkValue&&!isNetwork(networkValue)||symbolValue&&!isSymbol(symbolValue))throw new Error('admin_invalid_request');
    const cursor=readCursor(params.get('cursor'),'string');
    const email=query.includes('@')?this.identity.adminUserByEmail(query):null;
    if(query.includes('@')&&!email)return emptyPage();
    const page=this.funds.adminListDeposits({ownerId:email?.id,network:networkValue as FundingNetwork|undefined,symbol:symbolValue as FundingSymbol|undefined,
      from:from===null?undefined:new Date(from).toISOString(),to:to===null?undefined:new Date(to).toISOString(),hashQuery:query.includes('@')?'':query,cursor:cursorString(cursor),limit});
    const owners=this.identity.adminUsersByIds([...new Set(page.items.map(item=>item.ownerId))]);
    const usersById=new Map(owners.map(user=>[user.id,user]));
    const items=page.items.map(item=>{
      const owner=usersById.get(item.ownerId);if(!owner)throw new Error('admin_data_integrity');
      return {...item,email:owner.email,receiverMasked:maskAddress(item.receiver)};
    });
    const last=page.items.at(-1);
    return {items,nextCursor:page.hasMore&&last?encodeCursor(last.createdAt,last.id):null};
  }

  fundingAssets(){return this.funds.adminAssets();}

  credits(params:URLSearchParams){
    const query=normalizedQuery(params.get('query'),500),{from,to}=parseRange(params),limit=parseLimit(params.get('limit'));
    const networkValue=params.get('network'),symbolValue=params.get('symbol');
    if(networkValue&&!isNetwork(networkValue)||symbolValue&&!isSymbol(symbolValue))throw new Error('admin_invalid_request');
    const cursor=readCursor(params.get('cursor'),'string');
    const email=query.includes('@')?this.identity.adminUserByEmail(query):null;
    if(query.includes('@')&&!email)return emptyPage();
    const page=this.funds.adminListCredits({ownerId:email?.id,network:networkValue as FundingNetwork|undefined,symbol:symbolValue as FundingSymbol|undefined,
      from:from===null?undefined:new Date(from).toISOString(),to:to===null?undefined:new Date(to).toISOString(),query:query.includes('@')?'':query,cursor:cursorString(cursor),limit});
    const owners=this.identity.adminUsersByIds([...new Set(page.items.map(item=>item.ownerId))]);
    const usersById=new Map(owners.map(user=>[user.id,user]));
    const items=page.items.map(item=>{const owner=usersById.get(item.ownerId);if(!owner)throw new Error('admin_data_integrity');return {...item,email:owner.email};});
    const last=page.items.at(-1);
    return {items,nextCursor:page.hasMore&&last?encodeCursor(last.createdAt,last.id):null};
  }

  credit(ownerId:string,input:AdminCreditInput){
    if(!this.identity.adminUserById(ownerId))throw new Error('funding_user_not_found');
    return this.funds.adminCredit(ownerId,input);
  }

  withdrawalsPage(session:AdminSession,token:string,params:URLSearchParams){
    const query=normalizedQuery(params.get('query'),254),emailQuery=normalizedQuery(params.get('email'),254)||(query.includes('@')?query:''),idOrHash=query.includes('@')?'':query,{from,to}=parseRange(params),limit=parseLimit(params.get('limit'));
    const networkValue=params.get('network'),symbolValue=params.get('symbol'),stateValue=params.get('state');
    if(networkValue&&!isNetwork(networkValue)||symbolValue&&!isSymbol(symbolValue)||stateValue&&!WITHDRAWAL_STATES.includes(stateValue as WithdrawalState))throw new Error('admin_invalid_request');
    const owner=emailQuery?this.identity.adminUserByEmail(emailQuery):null;
    if(emailQuery&&!owner)return emptyPage();
    const cursor=readCursor(params.get('cursor'),'number');
    const page=this.withdrawals.adminList({ownerId:owner?.id,network:networkValue as FundingNetwork|undefined,symbol:symbolValue as FundingSymbol|undefined,
      state:stateValue as WithdrawalState|undefined,from:from??undefined,to:to??undefined,query:idOrHash,cursor:cursorNumber(cursor),limit});
    const users=this.identity.adminUsersByIds([...new Set(page.items.map(item=>item.ownerId))]);
    const usersById=new Map(users.map(user=>[user.id,user]));
    const items=page.items.map(row=>{
      const user=usersById.get(row.ownerId);if(!user)throw new Error('admin_data_integrity');
      return this.withdrawalListItem(row,user.email);
    });
    const last=page.items.at(-1);
    return {items,nextCursor:page.hasMore&&last?encodeCursor(last.createdAt,last.id):null};
  }

  withdrawalDetail(session:AdminSession,token:string,id:string){
    const result=this.withdrawals.adminDetail(id),row=result.request;
    const owner=this.identity.adminUserById(row.ownerId);if(!owner)throw new Error('admin_data_integrity');
    return {request:{...this.withdrawalListItem(row,owner.email),receiver:row.quote.address,contract:row.quote.contract,decimals:row.quote.decimals,expiresAt:row.quote.expiresAt,
      updatedAt:row.updatedAt,claimedBy:row.claimedBy,baseline:row.baseline,transactionHash:row.transactionHash,logIndex:row.logIndex,reason:row.reason,payoutReference:row.payoutReference??null,attempts:row.attempts??[]},audit:result.audit};
  }

  private withdrawalListItem(row:Withdrawal,email:string){
    return {id:row.id,userId:row.ownerId,email,network:row.quote.network,symbol:row.quote.symbol,decimals:row.quote.decimals,units:row.quote.units,feeUnits:row.quote.feeUnits,totalUnits:row.quote.totalUnits,
      createdAt:row.createdAt,state:row.state,receiverMasked:maskAddress(row.quote.address),transactionHash:row.transactionHash};
  }
}

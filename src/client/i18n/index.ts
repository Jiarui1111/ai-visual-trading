import {legacyCopy} from './legacyCopy.ts';
import {dictionaries} from './dictionaries.ts';
import {sourceMessages} from './source.ts';
import {isLocale,type Locale} from './locales.ts';
import {escapeHtml} from '../render/html.ts';
let locale:Locale='zh-Hans';
export function getLocale():Locale{return locale;}
export function setLocale(next:string):void{if(isLocale(next))locale=next;}
export function tr(key:string,params:Record<string,unknown>={}):string{
 const own=(values:Record<string,string>|undefined)=>values&&Object.hasOwn(values,key)?values[key]:undefined;
 const value=own(dictionaries[locale])??own(dictionaries.en)??own(sourceMessages)??key;
 return value.replace(/\{(\w+)\}/g,(match,name)=>Object.hasOwn(params,name)?String(params[name]):match);
}
export function th(key:string,params:Record<string,unknown>={}):string{return escapeHtml(tr(key,params));}
let aliases:Map<string,string>|null=null;
export function trText(value:string):string {
 if(!aliases){aliases=new Map();for(const values of [legacyCopy,sourceMessages,...Object.values(dictionaries)])for(const [key,text] of Object.entries(values??{}))if(!aliases.has(text))aliases.set(text,key);}
 const key=aliases.get(value);return key?tr(key):value;
}
export function formatNumber(value:number,options:Intl.NumberFormatOptions={}):string{return new Intl.NumberFormat(locale,{numberingSystem:'latn',...options}).format(value);}
export function formatDate(value:string,options:Intl.DateTimeFormatOptions={}):string{return new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short',...options}).format(new Date(value));}

export function thText(value:string):string{return escapeHtml(trText(value));}

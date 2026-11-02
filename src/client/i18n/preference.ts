import {isLocale,resolveLocale,type Locale} from './locales.ts';
export const LANGUAGE_STORAGE_KEY='ai-trading.locale';
export function loadPreference(storage:Pick<Storage,'getItem'>|undefined,languages:readonly string[]):Locale{
 try{const saved=storage?.getItem(LANGUAGE_STORAGE_KEY);if(isLocale(saved))return saved;}catch{ /* Browser privacy mode can deny storage. */ }
 return resolveLocale(languages);
}
export function savePreference(storage:Pick<Storage,'setItem'>|undefined,locale:Locale):boolean{
 try{if(!storage)return false;storage.setItem(LANGUAGE_STORAGE_KEY,locale);return true;}catch{return false;}
}

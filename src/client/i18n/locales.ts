export const locales=[
 {code:'en',name:'English',english:'English'},
 {code:'zh-Hans',name:'简体中文',english:'Simplified Chinese'}, {code:'zh-Hant',name:'繁體中文',english:'Traditional Chinese'},
 {code:'ja',name:'日本語',english:'Japanese'}, {code:'ko',name:'한국어',english:'Korean'},
 {code:'es',name:'Español',english:'Spanish'}, {code:'fr',name:'Français',english:'French'}, {code:'de',name:'Deutsch',english:'German'},
 {code:'it',name:'Italiano',english:'Italian'}, {code:'pt',name:'Português',english:'Portuguese'}, {code:'ru',name:'Русский',english:'Russian'},
 {code:'ar',name:'العربية',english:'Arabic'}, {code:'hi',name:'हिन्दी',english:'Hindi'}, {code:'vi',name:'Tiếng Việt',english:'Vietnamese'},
 {code:'th',name:'ไทย',english:'Thai'}, {code:'id',name:'Bahasa Indonesia',english:'Indonesian'}, {code:'tr',name:'Türkçe',english:'Turkish'},
 {code:'pl',name:'Polski',english:'Polish'}, {code:'nl',name:'Nederlands',english:'Dutch'}, {code:'uk',name:'Українська',english:'Ukrainian'},
] as const;
export type Locale=typeof locales[number]['code'];
export function isLocale(value:unknown):value is Locale{return locales.some(l=>l.code===value);}
export function resolveLocale(preferences:readonly string[]):Locale{
 for(const value of preferences){const tag=value.toLowerCase().replaceAll('_','-');
  if(tag==='zh'||tag.startsWith('zh-'))return /(?:^|-)(hant|tw|hk|mo)(?:-|$)/.test(tag)?'zh-Hant':'zh-Hans';
  const found=locales.find(l=>l.code===tag.split('-')[0]);if(found)return found.code;
 }return 'en';
}

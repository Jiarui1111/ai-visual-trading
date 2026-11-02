import {locales,isLocale,type Locale} from './locales.ts';
import {getLocale,setLocale,tr} from './index.ts';
import {LANGUAGE_STORAGE_KEY,loadPreference,savePreference} from './preference.ts';
import {escapeHtml as e} from '../render/html.ts';
let storage:Storage|undefined;try{storage=window.localStorage;}catch{ /* Still allow in-memory selection. */ }
setLocale(loadPreference(storage,navigator.languages));
const trigger=document.createElement('button');trigger.id='languageOpen';trigger.className='language-trigger';trigger.type='button';trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls','languageDialog');trigger.setAttribute('aria-expanded','false');
const tools=document.createElement('div');tools.className='header-tools';const account=document.querySelector('.product-header .account-entry-actions')!;account.before(tools);tools.append(trigger,account);
const globe='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M5 6.5h14M5 17.5h14"/></svg>';
let returnFocus:HTMLElement=trigger;
const drawerTrigger=document.createElement('button');drawerTrigger.type='button';drawerTrigger.id='accountLanguageOpen';drawerTrigger.className='language-in-drawer';drawerTrigger.innerHTML=globe;drawerTrigger.setAttribute('aria-haspopup','dialog');drawerTrigger.setAttribute('aria-controls','languageDialog');drawerTrigger.setAttribute('aria-expanded','false');document.getElementById('accountClose')!.before(drawerTrigger);
const dialog=document.createElement('dialog');dialog.id='languageDialog';dialog.className='language-dialog';dialog.setAttribute('aria-labelledby','languageTitle');document.body.append(dialog);
function staticLabels(scope:ParentNode){
 for(const el of scope.querySelectorAll<HTMLElement>('[data-i18n]'))el.textContent=tr(el.dataset.i18n!);
 for(const attr of ['aria-label','title','placeholder'])for(const el of scope.querySelectorAll<HTMLElement>(`[data-i18n-${attr}]`))el.setAttribute(attr,tr(el.getAttribute('data-i18n-'+attr)!));
}
function updateShell(){
 const locale=getLocale();document.documentElement.lang=locale;document.documentElement.dir=locale==='ar'?'rtl':'ltr';
 staticLabels(document);for(const template of document.querySelectorAll('template'))staticLabels(template.content);
 trigger.innerHTML=`<span class="language-globe" aria-hidden="true">${globe}</span><span class="language-current">${e(locales.find(l=>l.code===locale)!.name)}</span><span class="language-chevron" aria-hidden="true">⌄</span>`;trigger.setAttribute('aria-label',tr('locale.title'));trigger.title=tr('locale.title');drawerTrigger.setAttribute('aria-label',tr('locale.title'));drawerTrigger.title=tr('locale.title');
}
function list(query=''){
 const normalize=(value:string)=>value.normalize('NFKD').replace(/\p{M}/gu,'').toLocaleLowerCase();
 const needle=normalize(query.trim());const matches=locales.filter(l=>normalize(l.name+' '+l.english+' '+l.code).includes(needle));
 const target=document.getElementById('languageList')!;
 target.innerHTML=matches.length?matches.map(l=>`<button type="button" class="language-option" data-locale="${l.code}" aria-pressed="${l.code===getLocale()}"><span><b lang="${l.code}" dir="auto">${e(l.name)}</b><small lang="en" dir="ltr">${e(l.english)}</small></span><span aria-hidden="true">${l.code===getLocale()?'✓':''}</span></button>`).join(''):`<p class="language-empty" role="status">${e(tr('locale.empty'))}</p>`;
}
function renderDialog(){dialog.innerHTML=`<header><h2 id="languageTitle">${e(tr('locale.title'))}</h2><button class="language-close" type="button" aria-label="${e(tr('locale.close'))}">×</button></header><label class="language-search-label" for="languageSearch">${e(tr('locale.search'))}</label><input id="languageSearch" type="search" autocomplete="off" placeholder="${e(tr('locale.search'))}"/><div id="languageList" class="language-list"></div>`;list();}
export function chooseLanguage(locale:Locale,persist=true){if(!isLocale(locale))return;setLocale(locale);if(persist)savePreference(storage,locale);updateShell();window.dispatchEvent(new Event('language:change'));}
function openLanguage(opener:HTMLElement){returnFocus=opener;renderDialog();dialog.showModal();document.body.classList.add('language-dialog-open');trigger.setAttribute('aria-expanded','true');drawerTrigger.setAttribute('aria-expanded',String(opener===drawerTrigger));document.getElementById('languageSearch')!.focus();}
trigger.addEventListener('click',()=>openLanguage(trigger));drawerTrigger.addEventListener('click',()=>openLanguage(drawerTrigger));
dialog.addEventListener('input',event=>{if((event.target as HTMLElement).id==='languageSearch')list((event.target as HTMLInputElement).value);});
dialog.addEventListener('click',event=>{const button=event.target instanceof Element?event.target.closest<HTMLButtonElement>('button'):null;if(button?.classList.contains('language-close'))dialog.close();const locale=button?.dataset.locale;if(isLocale(locale)){chooseLanguage(locale);dialog.close();}});
dialog.addEventListener('close',()=>{trigger.setAttribute('aria-expanded','false');drawerTrigger.setAttribute('aria-expanded','false');document.body.classList.remove('language-dialog-open');returnFocus.focus();});
window.addEventListener('storage',event=>{if(event.key!==LANGUAGE_STORAGE_KEY)return;const locale=isLocale(event.newValue)?event.newValue:loadPreference(undefined,navigator.languages);if(locale!==getLocale()){chooseLanguage(locale,false);if(dialog.open){renderDialog();document.getElementById('languageSearch')!.focus();}}});
updateShell();

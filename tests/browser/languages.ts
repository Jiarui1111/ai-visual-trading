import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {locales} from '../../src/client/i18n/locales.ts';
type Send=(method:string,params?:Record<string,unknown>)=>Promise<any>;
export async function verifyLanguages(send:Send,evaluate:(s:string)=>Promise<any>,wait:(s:string)=>Promise<void>,debugPort:string,origin:string,shot:(name:string)=>Promise<void>){
 async function choose(code:string,drawer=false){
  await evaluate(`document.getElementById(${JSON.stringify(drawer?'accountLanguageOpen':'languageOpen')}).click()`);await wait('document.getElementById("languageDialog").open');
  await evaluate(`document.querySelector('[data-locale="${code}"]').click()`);await wait(`document.documentElement.lang===${JSON.stringify(code)} && !document.getElementById('languageDialog').open`);
 }
 await evaluate(`document.getElementById('languageOpen').click()`);await wait('document.getElementById("languageDialog").open');
 await evaluate(`document.getElementById('languageSearch').value='Deutsch';document.getElementById('languageSearch').dispatchEvent(new Event('input',{bubbles:true}))`);assert.equal(await evaluate('document.querySelectorAll("#languageList [data-locale]").length'),1);assert.equal(await evaluate('document.querySelector("#languageList [data-locale]").dataset.locale'),'de');
 await evaluate(`document.getElementById('languageSearch').value='no-such-language';document.getElementById('languageSearch').dispatchEvent(new Event('input',{bubbles:true}))`);assert.ok(await evaluate('Boolean(document.querySelector(".language-empty"))'));
 await evaluate(`document.getElementById('languageSearch').value='';document.querySelector('.language-close').focus()`);
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await wait('!document.getElementById("languageDialog").open');await wait('document.activeElement.id==="languageOpen"');
 await evaluate(`document.getElementById('strategyAmount').value='250.25';document.getElementById('strategyAmount').dispatchEvent(new Event('input',{bubbles:true}))`);
 for(const locale of locales){
  await choose(locale.code);assert.equal(await evaluate('document.getElementById("strategyAmount").value'),'250.25',locale.code+' draft');
  assert.equal(await evaluate('document.documentElement.dir'),locale.code==='ar'?'rtl':'ltr');
  for(const width of [320,390,1440]){await send('Emulation.setDeviceMetricsOverride',{width,height:width<500?844:1100,deviceScaleFactor:1,mobile:width<500});assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),locale.code+' overflow '+width);if(locale.code==='de'&&width===390)assert.ok(await evaluate('document.querySelector(".strategy-card-head .task-status").getBoundingClientRect().height<30'),'short mobile status label must not break across lines');}
  if(locale.code==='de')assert.ok(await evaluate('document.querySelector(".strategy-card-head .task-status").getBoundingClientRect().height<30'),'short status label must not break across lines');
  if(['de','ar','zh-Hant'].includes(locale.code)){await shot('language-'+locale.code+'-desktop');await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await shot('language-'+locale.code+'-mobile');}
  if(!['zh-Hans','zh-Hant','ja'].includes(locale.code))assert.equal(await evaluate('/\\p{Script=Han}/u.test(document.getElementById("productApp").innerText)'),false,locale.code+' untranslated workspace');
 }
 await choose('zh-Hant');assert.match(await evaluate('document.querySelector(".paper-mode").textContent'),/策略/);
 await choose('en');assert.match(await evaluate('document.querySelector(".workspace-heading h1").textContent'),/workspace/i);
 // Account modal can change language without losing user-entered form values or closing the modal.
 await evaluate('document.getElementById("accountOpen").click()');await wait('document.querySelector("#accountContent [data-view=profile]")');
 await choose('de',true);assert.equal(await evaluate('document.getElementById("accountDialog").open'),true);await evaluate('document.getElementById("accountClose").click()');
 await choose('fr');const target=await(await fetch(`http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent(origin+'/workspace')}`,{method:'PUT'})).json();
 async function secondLocale(){const socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise<void>(r=>socket.addEventListener('open',()=>r(),{once:true}));return await new Promise<string>((resolve,reject)=>{socket.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression:'document.documentElement.lang',returnByValue:true}}));socket.addEventListener('message',event=>{const m=JSON.parse(String(event.data));if(m.id===1){socket.close();if(m.error)reject(m.error);else resolve(m.result.result.value);}});});}
 try{for(let i=0;i<100&&await secondLocale()!=='fr';i++)await delay(50);assert.equal(await secondLocale(),'fr','stored locale after new tab');await choose('ar');for(let i=0;i<100&&await secondLocale()!=='ar';i++)await delay(50);assert.equal(await secondLocale(),'ar','cross-tab language event');}
 finally{await fetch(`http://127.0.0.1:${debugPort}/json/close/${target.id}`);}
 await choose('zh-Hans');await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});console.log('PASS20 languages: draft retention, zh-Hant, search/dialog, RTL,320/390/1440px and cross-tab persistence.');
}

export async function verifyPublicLanguages(send:Send,evaluate:(s:string)=>Promise<any>,wait:(s:string)=>Promise<void>,shot:(name:string)=>Promise<void>){
 await evaluate('document.getElementById("accountRegister").click()');await wait('document.getElementById("accountEmail") && !document.getElementById("accountEmail").disabled');
 await evaluate(`document.getElementById('accountEmail').value='language+draft@example.com';document.getElementById('accountEmail').dispatchEvent(new Event('input',{bubbles:true}))`);
 for(const locale of locales){
  await evaluate('document.getElementById("accountLanguageOpen").click()');await wait('document.getElementById("languageDialog").open');await evaluate(`document.querySelector('[data-locale="${locale.code}"]').click()`);await wait(`document.documentElement.lang===${JSON.stringify(locale.code)} && !document.getElementById('languageDialog').open`);
  assert.equal(await evaluate('document.getElementById("accountEmail").value'),'language+draft@example.com',locale.code+' email draft');
  for(const width of [320,390,1440]){await send('Emulation.setDeviceMetricsOverride',{width,height:width<500?844:1100,deviceScaleFactor:1,mobile:width<500});assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),locale.code+' public overflow '+width);assert.ok(await evaluate('document.getElementById("accountDialog").scrollWidth<=document.getElementById("accountDialog").clientWidth'),locale.code+' auth overflow '+width);}
  if(!['zh-Hans','zh-Hant','ja'].includes(locale.code))assert.equal(await evaluate('/\\p{Script=Han}/u.test(document.querySelector("#accountContent").innerText+document.getElementById("productApp").innerText)'),false,locale.code+' untranslated public view');
  if(locale.code==='ar'){await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await shot('language-ar-register-mobile');}
 }
 await evaluate('document.getElementById("accountClose").click();document.getElementById("languageOpen").click()');await wait('document.getElementById("languageDialog").open');await evaluate('document.querySelector("[data-locale=zh-Hans]").click()');await wait('document.documentElement.lang==="zh-Hans"');
 console.log('PASS20 languages: public landing/auth layout and email draft retention.');
}

export async function verifyOfficeLanguages(send:Send,evaluate:(s:string)=>Promise<any>,wait:(s:string)=>Promise<void>){
 await evaluate('document.querySelector(".agent-card[data-role=CHIEF]").click()');
 const original=await evaluate('document.getElementById("eventTitle").textContent');
 for(const locale of locales){
  await evaluate('document.getElementById("languageOpen").click()');await wait('document.getElementById("languageDialog").open');await evaluate(`document.querySelector('[data-locale="${locale.code}"]').click()`);await wait(`document.documentElement.lang===${JSON.stringify(locale.code)} && !document.getElementById('languageDialog').open`);
  assert.equal(await evaluate('Boolean(document.querySelector(".agent-card[data-role=CHIEF].selected"))'),true,locale.code+' selected role');assert.equal(await evaluate('document.getElementById("eventTitle").textContent'),original,locale.code+' original event');assert.equal(await evaluate('document.querySelectorAll(".original-language-note").length'),1);
  for(const width of [320,390,1440]){await send('Emulation.setDeviceMetricsOverride',{width,height:width<500?844:1100,deviceScaleFactor:1,mobile:width<500});assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),locale.code+' office overflow '+width);}
 }
 await evaluate('document.getElementById("languageOpen").click()');await wait('document.getElementById("languageDialog").open');await evaluate('document.querySelector("[data-locale=zh-Hans]").click()');await wait('document.documentElement.lang==="zh-Hans"');await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 console.log('PASS20 languages: office layout, selected role and original event retention.');
}

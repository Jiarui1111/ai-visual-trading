import assert from 'node:assert/strict';import jsQR from 'jsqr';
type Send=(m:string,p?:Record<string,unknown>)=>Promise<any>;
export async function verifyFunding(send:Send,evaluate:(s:string)=>Promise<any>,wait:(s:string)=>Promise<void>,shot:(name:string)=>Promise<void>,address:string){
 await evaluate('document.getElementById("accountOpen").click()');await wait('document.querySelector(".funding-balances")?.textContent.includes("1.234567")');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await shot('account-overview-redesign-mobile');
 await evaluate('document.querySelector("#accountContent [data-view=deposit]").click();document.querySelector("[data-funding-symbol=USDC]").click()');await wait('document.querySelector(".funding-qr img")?.complete');
 assert.equal(await evaluate('document.querySelector(".funding-address").textContent'),address);
 const pixels=await evaluate(`(()=>{const img=document.querySelector('.funding-qr img'),c=document.createElement('canvas');c.width=256;c.height=256;const ctx=c.getContext('2d');ctx.imageSmoothingEnabled=false;ctx.drawImage(img,0,0,256,256);return [...ctx.getImageData(0,0,256,256).data]})()`);
 assert.equal(jsQR(new Uint8ClampedArray(pixels),256,256)?.data,address,'QR must decode to the exact configured receive address');
 for(const locale of ['zh-Hans','zh-Hant','en','de','ar']){
  await evaluate('document.getElementById("accountLanguageOpen").click()');await wait('document.getElementById("languageDialog").open');await evaluate(`document.querySelector('[data-locale="${locale}"]').click()`);await wait(`document.documentElement.lang===${JSON.stringify(locale)} && !document.getElementById('languageDialog').open`);
  for(const width of [320,390,1440]){await send('Emulation.setDeviceMetricsOverride',{width,height:width<500?844:1100,deviceScaleFactor:1,mobile:width<500});assert.ok(await evaluate('document.getElementById("accountDialog").scrollWidth<=document.getElementById("accountDialog").clientWidth'),locale+' funding overflow '+width);}
 }
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await shot('funding-ar-deposit-mobile');
 assert.equal(await evaluate('Boolean(document.querySelector("[data-funding-network=solana]"))'),false);await evaluate('document.querySelector("[data-funding-network=bsc]").click()');assert.equal(await evaluate('Boolean(document.querySelector(".funding-qr"))'),false);
 await evaluate('document.querySelector("[data-funding-network=ethereum]").click()');await wait('document.querySelector(".funding-qr img")?.complete');
 await evaluate('document.getElementById("accountLanguageOpen").click()');await wait('document.getElementById("languageDialog").open');await evaluate('document.querySelector("[data-locale=zh-Hans]").click()');await wait('document.documentElement.lang==="zh-Hans"');await shot('funding-deposit-mobile');await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});await shot('account-deposit-redesign-desktop');await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await evaluate('document.getElementById("accountBack").click();document.querySelector("#accountContent [data-view=records]").click()');assert.ok(await evaluate('document.querySelector(".funding-records").textContent.includes("1.234567")'));
 await shot('account-records-redesign-mobile');await evaluate('document.getElementById("accountBack").click();document.querySelector("#accountContent [data-view=profile]").click()');await shot('account-profile-redesign-mobile');await evaluate('document.getElementById("accountBack").click();document.getElementById("accountClose").click()');await wait('!document.getElementById("accountDialog").open');
 console.log('PASS funding: real database credit display, exact QR decode, unavailable chains, deposit history and RTL/mobile layout.');
}

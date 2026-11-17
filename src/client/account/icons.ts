/** Shared account icon vocabulary. All paths are static, decorative and inherit currentColor. */
const paths={
 wallet:'<path d="M20 8V5a2 2 0 0 0-2-2H5a3 3 0 0 0 0 6h15v11H5a3 3 0 0 1-3-3V6"/><path d="M20 12h-5v5h5"/><circle cx="16.5" cy="14.5" r=".5"/>',
 deposit:'<path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/>',
 withdraw:'<path d="M12 16V4m-4 4 4-4 4 4M4 16v5h16v-5"/>',
 grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
 history:'<path d="M3 11a9 9 0 1 1 2.6 7.4M3 4v7h7m2-5v6l4 2"/>',
 user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
 shield:'<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z"/><path d="m8 12 3 3 5-6"/>',
 copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 8V3H3v13h5"/>',
 arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>',
 chevron:'<path d="m9 5 7 7-7 7"/>',
 close:'<path d="m6 6 12 12M6 18 18 6"/>',
 back:'<path d="M19 12H5m6-6-6 6 6 6"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
 logout:'<path d="M9 4H4v16h5m4-13 5 5-5 5m-5-5h13"/>',
 layers:'<path d="m12 3 10 5-10 5L2 8l10-5Zm-9 9 9 5 9-5m-18 5 9 5 9-5"/>',
} as const;
export type AccountIcon=keyof typeof paths;
export function accountIcon(name:AccountIcon,className=''):string{return `<svg class="account-svg ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths[name]}</svg>`;}
export function tokenIcon(symbol:'USDT'|'USDC'):string {
 const path=symbol==='USDT'?'<path d="M7 7h10M12 7v11M9 10h6m-8 2c0 2 10 2 10 0"/>':'<path d="M14.5 8.5c-4-2-7 2-2.5 3.5s1.5 5.5-2.5 3.5M12 6v2m0 8v2M6.5 6a8 8 0 0 0 0 12m11-12a8 8 0 0 1 0 12"/>';
 return `<span class="token-icon token-${symbol.toLowerCase()}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">${path}</svg></span>`;
}
export function networkIcon(network:'ethereum'|'bsc'):string{return `<span class="network-icon network-${network}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round">${network==='ethereum'?'<path d="m12 2 6 10-6 4-6-4 6-10Zm-6 12 6 8 6-8-6 4-6-4Z"/>':'<path d="m12 3 4 4-4 4-4-4 4-4Zm-5 5 4 4-4 4-4-4 4-4Zm10 0 4 4-4 4-4-4 4-4Zm-5 5 4 4-4 4-4-4 4-4Z"/>'}</svg></span>`;}

/** Canonicalize only the two loopback aliases, never arbitrary Host headers or API requests. */
export function localDocumentRedirect(host:string|undefined,method:string,path:string,search:string,configuredOrigin:string):string|null {
 if(method!=='GET'&&method!=='HEAD'||!host)return null;
 const expected=new URL(configuredOrigin),aliases=['127.0.0.1','localhost'];
 if(expected.protocol!=='http:'||!aliases.includes(expected.hostname))return null;
 const alternate=expected.hostname==='localhost'?'127.0.0.1':'localhost';
 if(host!==alternate+(expected.port?':'+expected.port:''))return null;
 // The caller only supplies whitelisted HTML paths. Set pathname/search separately to prevent open redirects.
 const target=new URL(expected.origin);target.pathname=path;target.search=search;return target.href;
}

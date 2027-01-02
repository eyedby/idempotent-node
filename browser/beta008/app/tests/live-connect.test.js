'use strict';const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{generateKeyPairSync,sign,createHash}=require('node:crypto');const {createService}=require('../server');const origin=require('../extension-origin.json').origin,web='https://beta.keepaion.com';const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function base58(b){let n=BigInt('0x'+b.toString('hex')),s='';while(n>0n){s=alphabet[Number(n%58n)]+s;n/=58n;}let zeros=0;while(zeros<b.length&&b[zeros]===0)zeros++;return '1'.repeat(zeros)+s;}
function wallet(){const k=generateKeyPairSync('ed25519');return {key:k.privateKey,address:base58(k.publicKey.export({type:'spki',format:'der'}).subarray(-32))};}
async function fixture(t,options={}){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'idempotent-live-'));let now=Date.now();const server=createService({dbFile:path.join(dir,'state.sqlite'),now:()=>now,...options});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(async()=>{await new Promise(r=>{server.close(r);server.closeAllConnections();});fs.rmSync(dir,{recursive:true,force:true});});const call=(p,body,opts={})=>new Promise((resolve,reject)=>{const method=opts.method||'POST',data=body===undefined?'':JSON.stringify(body);const headers={Host:opts.host||'beta.keepaion.com',...(method==='POST'?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}:{}),...(opts.origin===null?{}:{Origin:opts.origin||origin}),...(opts.token?{Authorization:'Bearer '+opts.token}:{}),...(opts.site?{'Sec-Fetch-Site':opts.site}:{})};const req=http.request({host:'127.0.0.1',port:server.address().port,path:'/connect'+p,method,headers},res=>{let text='';res.setEncoding('utf8');res.on('data',c=>text+=c);res.on('end',()=>{let json;try{json=JSON.parse(text);}catch{}resolve({status:res.statusCode,json,text,headers:res.headers});});});req.on('error',reject);req.end(data);});return {call,advance:ms=>now+=ms};}
async function start(f){const r=await f.call('/api/pair/create',{});assert.equal(r.status,201);return r.json;}
async function challenge(f,p,w){const r=await f.call('/api/challenge',{id:p.id,wallet:w.address},{origin:web});assert.equal(r.status,200);return r.json;}
async function authenticate(f,p,w,c,key=w.key){return f.call('/api/authenticate',{id:p.id,wallet:w.address,signature:sign(null,Buffer.from(c.message),key).toString('hex')},{origin:web});}
async function claim(f,p,w){return f.call('/api/pair/claim',{id:p.id,key:p.key,wallet:w.address});}
async function connected(f){const p=await start(f),w=wallet(),c=await challenge(f,p,w);assert.equal((await authenticate(f,p,w,c)).status,200);const s=await claim(f,p,w);assert.equal(s.status,200);return {p,w,s:s.json};}
test('health and real wallet connection page reachable on mounted path',async t=>{const f=await fixture(t);const h=await f.call('/health',undefined,{method:'GET'});assert.equal(h.json.application,'IDEMPOTENT-LIVE-CONNECT');assert.equal(h.json.amok_configured,false);assert.equal(h.json.permanent_writes,false);const page=await f.call('/',undefined,{method:'GET'});assert.match(page.text,/Connect Phantom/);assert.match(page.headers['content-security-policy'],/frame-ancestors 'none'/);assert.equal((await f.call('/server.js',undefined,{method:'GET'})).status,404);});
test('real Ed25519 wallet proof returns exact address to requesting extension then establishes session',async t=>{const f=await fixture(t);const p=await start(f),w=wallet(),c=await challenge(f,p,w);assert.match(c.message,/No token transfer/);assert.match(c.message,new RegExp(p.id));assert.equal((await f.call('/api/pair/poll',{id:p.id,key:p.key})).json.state,'challenge');assert.equal((await authenticate(f,p,w,c)).status,200);const poll=await f.call('/api/pair/poll',{id:p.id,key:p.key});assert.equal(poll.json.wallet,w.address);const s=await claim(f,p,w);assert.equal(s.json.wallet,w.address);assert.equal((await f.call('/api/status',{},{token:s.json.token})).json.wallet_authenticated,true);});
test('missing mint refuses AMOK and archive handoff; no synthetic credential',async t=>{const f=await fixture(t);const {s}=await connected(f);const r=await f.call('/api/status',{},{token:s.token});assert.equal(r.json.amok_reason,'AMOK_MINT_NOT_CONFIGURED');assert.equal(r.json.amok_eligible,false);assert.equal(r.json.action_permitted,false);f.advance(3001);assert.equal((await f.call('/api/archive',{},{token:s.token})).status,403);assert.equal((await f.call('/api/gateway',{},{token:s.token})).status,403);});
test('configured balance adapter is called with exact wallet and mint; eligible archive handoff, still no applet authority',async t=>{const mint=wallet().address;let seen;const f=await fixture(t,{amokMint:mint,balanceCheck:async o=>{seen=o;return {verified:true,eligible:true};}});const {s,w}=await connected(f);const r=await f.call('/api/status',{},{token:s.token});assert.equal(seen.owner,w.address);assert.equal(seen.mint,mint);assert.equal(r.json.amok_eligible,true);assert.equal(r.json.action_permitted,false);f.advance(3001);assert.equal((await f.call('/api/archive',{},{token:s.token})).json.url,'https://idempotent.ar.io/');});
test('wrong signer, forged signature, replay and expired challenge cannot establish session',async t=>{const f=await fixture(t);const p=await start(f),w=wallet(),c=await challenge(f,p,w);assert.equal((await authenticate(f,p,w,c,wallet().key)).status,403);assert.equal((await authenticate(f,p,w,c)).status,403);assert.equal((await claim(f,p,w)).status,403);const c2=await challenge(f,p,w);f.advance(90001);assert.equal((await authenticate(f,p,w,c2)).status,403);});
test('secret and correct candidate wallet required; repeat claim returns same token without a second session',async t=>{const f=await fixture(t);const p=await start(f),w=wallet(),c=await challenge(f,p,w);await authenticate(f,p,w,c);assert.equal((await f.call('/api/pair/poll',{id:p.id,key:'a'.repeat(64)})).status,403);assert.equal((await claim(f,p,wallet())).status,403);const a=await claim(f,p,w),b=await claim(f,p,w);assert.equal(a.status,200);assert.equal(a.json.token,b.json.token);assert.equal(a.json.expires,b.json.expires);await f.call('/api/logout',{},{token:a.json.token});assert.equal((await claim(f,p,w)).status,403);});
test('origin and host deny wrong website or extension and unknown route returns 404',async t=>{const f=await fixture(t);assert.equal((await f.call('/api/pair/create',{},{origin:'https://evil.invalid'})).status,403);assert.equal((await f.call('/api/pair/create',{},{host:'wrong.invalid'})).status,403);const p=await start(f);assert.equal((await f.call('/api/challenge',{id:p.id,wallet:wallet().address},{origin:'https://evil.invalid'})).status,403);assert.equal((await f.call('/api/mint',{})).status,404);});
test('logout and expiry deny every subsequent status or gateway call',async t=>{const f=await fixture(t);const {s}=await connected(f);await f.call('/api/logout',{},{token:s.token});assert.equal((await f.call('/api/status',{},{token:s.token})).status,403);const next=await connected(f);f.advance(300001);assert.equal((await f.call('/api/gateway',{},{token:next.s.token})).status,403);});
test('gateway read uses only fixed loopback gateway and public archive and no user address, token, body or cookie',async t=>{const calls=[];const f=await fixture(t,{amokMint:wallet().address,balanceCheck:async()=>({verified:true,eligible:true}),gatewayFetch:async (u,o)=>{calls.push([u,o]);return {status:200,headers:new Headers({'content-type':'text/html'})};}});const {s,w}=await connected(f);const r=await f.call('/api/gateway',{},{token:s.token});assert.equal(r.json.gateway.http,200);assert.equal(r.json.permanent_write,false);assert.deepEqual(calls.map(c=>c[0]),['http://127.0.0.1:4000/ar-io/healthcheck','https://idempotent.ar.io/']);for(const [u,o] of calls){assert.equal(o.method,u.startsWith('http://127.0.0.1:4000/')?'GET':'HEAD');assert.equal(o.credentials,'omit');assert.equal(o.redirect,'manual');assert.equal(o.headers,undefined);assert.equal(o.body,undefined);assert.ok(!u.includes(w.address)&&!u.includes(s.token));}assert.equal((await f.call('/api/gateway',{},{token:s.token})).status,429);});
test('pair cancellation prevents subsequent challenge',async t=>{const f=await fixture(t),p=await start(f);assert.equal((await f.call('/api/pair/cancel',{id:p.id,key:p.key})).status,200);assert.equal((await f.call('/api/challenge',{id:p.id,wallet:wallet().address},{origin:web})).status,403);});
test('Chrome manifest stable public key matches service allowlisted origin and permission is narrowly scoped',()=>{const m=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../extension/manifest.json'),'utf8'));const id=createHash('sha256').update(Buffer.from(m.key,'base64')).digest('hex').slice(0,32).replace(/[0-9a-f]/g,x=>String.fromCharCode(97+parseInt(x,16)));assert.equal('chrome-extension://'+id,origin);assert.deepEqual(m.host_permissions,['https://example-codespace-3000.app.github.dev/*']);assert.equal(m.content_scripts,undefined);assert.equal(m.permissions,undefined);});

test('wallet without eligible AMOK cannot trigger a gateway request or platform archive handoff',async t=>{let calls=0;const f=await fixture(t,{amokMint:wallet().address,balanceCheck:async()=>({verified:true,eligible:false}),gatewayFetch:async()=>{calls++;throw Error('should not be called');}});const {s}=await connected(f);assert.equal((await f.call('/api/gateway',{},{token:s.token})).status,403);assert.equal((await f.call('/api/archive',{},{token:s.token})).status,403);assert.equal(calls,0);});

test('Codespace origin matches forwarded app; other origins and gateway URLs refused',async t=>{
const publicUrl='https://example-codespace-3000.app.github.dev/connect/';
const f=await fixture(t,{publicUrl});
const p=await f.call('/api/pair/create',{}, {host:new URL(publicUrl).host});
assert.equal(p.status,201);
assert.equal(p.json.connect_url,publicUrl+'#pair='+p.json.id);
assert.equal((await f.call('/api/pair/create',{}, {host:'beta.keepaion.com'})).status,403);
assert.throws(()=>createService({publicUrl:'https://evil.invalid/connect/',dbFile:':memory:'}),/INVALID_PUBLIC_URL/);
assert.throws(()=>createService({gatewayHealthUrl:'https://evil.invalid/',dbFile:':memory:'}),/INVALID_GATEWAY_ADDRESS/);
});

test('direct bookmarks can sign in without an extension pair; browser pair secret and channel required',async t=>{
 const f=await fixture(t,{amokMint:wallet().address,balanceCheck:async()=>({verified:true,eligible:true})});
 const p=await f.call('/api/browser/pair/create',{},{origin:web});assert.equal(p.status,201);
 const w=wallet();
 assert.equal((await f.call('/api/challenge',{id:p.json.id,wallet:w.address},{origin:web})).status,403);
 const c=await f.call('/api/challenge',{id:p.json.id,wallet:w.address,key:p.json.key},{origin:web});assert.equal(c.status,200);
 const signature=sign(null,Buffer.from(c.json.message),w.key).toString('hex');
 assert.equal((await f.call('/api/authenticate',{id:p.json.id,wallet:w.address,signature,key:p.json.key},{origin:web})).status,200);
 assert.equal((await f.call('/api/pair/claim',{id:p.json.id,key:p.json.key,wallet:w.address})).status,403);
 const s=await f.call('/api/browser/pair/claim',{id:p.json.id,key:p.json.key,wallet:w.address},{origin:web});assert.equal(s.status,200);
 assert.equal((await f.call('/api/status',{},{token:s.json.token})).status,403);
 assert.equal((await f.call('/api/browser/status',{},{origin:web,token:s.json.token})).json.amok_eligible,true);
 assert.equal((await f.call('/api/browser/logout',{},{origin:web,token:s.json.token})).status,200);
 assert.equal((await f.call('/api/browser/status',{},{origin:web,token:s.json.token})).status,403);
});
test('browser endpoints reject foreign or absent origins and extension sessions',async t=>{
 const f=await fixture(t);
 for(const o of ['https://evil.invalid',null,origin])assert.equal((await f.call('/api/browser/pair/create',{},{origin:o})).status,403);
 const {s}=await connected(f);assert.equal((await f.call('/api/browser/status',{},{origin:web,token:s.token})).status,403);
});

test('Codespace Host exception is scoped', async t=>{
 const prev=process.env.CODESPACE_NAME;
 t.after(()=>{if(prev===undefined)delete process.env.CODESPACE_NAME;else process.env.CODESPACE_NAME=prev;});
 process.env.CODESPACE_NAME='example-codespace';
 const f=await fixture(t,{publicUrl:'https://example-codespace-3000.app.github.dev/connect/'});
 assert.equal((await f.call('/health',undefined,{method:'GET',host:'localhost:3000'})).status,200);
 assert.equal((await f.call('/health',undefined,{method:'GET',host:'wrong.invalid'})).status,403);
 const prod=await fixture(t);
 assert.equal((await prod.call('/health',undefined,{method:'GET',host:'localhost:3000'})).status,403);
 process.env.CODESPACE_NAME='wrong-codespace';
 assert.equal((await f.call('/health',undefined,{method:'GET',host:'localhost:3000'})).status,403);
});
test('Rewritten origin completes signed wallet session', async t=>{
 const prev=process.env.CODESPACE_NAME;
 t.after(()=>{if(prev===undefined)delete process.env.CODESPACE_NAME;else process.env.CODESPACE_NAME=prev;});
 process.env.CODESPACE_NAME='example-codespace';
 const f=await fixture(t,{publicUrl:'https://example-codespace-3000.app.github.dev/connect/'});
 const ext={host:'localhost:3000'},web={...ext,origin:'https://localhost:3000',site:'same-origin'};
 const p=(await f.call('/api/pair/create',{},ext)).json,w=wallet(),b={id:p.id,wallet:w.address};
 for(const o of [{...web,site:'cross-site'},{...web,site:undefined},{...web,origin:'https://evil.invalid'},{...web,origin:null}])
  assert.equal((await f.call('/api/challenge',b,o)).json.reason,'ORIGIN_DENIED');
 const c=await f.call('/api/challenge',b,web);assert.equal(c.status,200);
 const sig=sign(null,Buffer.from(c.json.message),w.key).toString('hex');
 assert.equal((await f.call('/api/authenticate',{...b,signature:sig},web)).status,200);
 const s=await f.call('/api/pair/claim',{...b,key:p.key},ext);assert.equal(s.status,200);
 const r=await f.call('/api/status',{}, {...ext,token:s.json.token});
 assert.equal(r.json.wallet_authenticated,true);
 assert.equal(r.json.amok_eligible,false);
 assert.equal(r.json.action_permitted,false);
});

test('Hosted preview: strict origin and authenticated session',async t=>{
 const url='https://example.preview.c37.airoapp.ai/connect/',host=new URL(url).host,origin=new URL(url).origin;
 let writes=0;
 const f=await fixture(t,{walletRegistry:{observe:async()=>{writes++;throw Error("UNEXPECTED_PREVIEW_WRITE");}},publicUrl:url,hostedPreviewUrl:url,amokMint:wallet().address,balanceCheck:async()=>({verified:true,eligible:true}),gatewayFetch:async()=>{throw Error('unexpected gateway call');}});
 assert.throws(()=>createService({publicUrl:'https://evil.invalid/connect/',hostedPreviewUrl:'https://evil.invalid/connect/',dbFile:':memory:'}),/INVALID_HOSTED_PREVIEW_URL/);
 const h=await f.call('/health',undefined,{method:'GET',host:'localhost:20010'});
 assert.equal(h.status,200);
 assert.equal(h.json.authentication_host_verified,false);
 assert.equal((await f.call('/',undefined,{method:'GET',host:'localhost:20010'})).status,403);
 assert.equal((await f.call('/api/browser/pair/create',{}, {host:'localhost:20010',origin})).status,403);
 assert.equal((await f.call('/api/browser/pair/create',{}, {host,origin:'https://evil.invalid'})).status,403);
 const b={host,origin};
 const w=wallet(),p=(await f.call('/api/browser/pair/create',{},b)).json;
 const input={id:p.id,key:p.key,wallet:w.address};
 const c=await f.call('/api/challenge',input,b);
 assert.equal(c.status,200);
 const signature=sign(null,Buffer.from(c.json.message),w.key).toString('hex');
 assert.equal((await f.call('/api/authenticate',{...input,signature},b)).status,200);
 const r=await f.call('/api/browser/pair/claim',input,b);
 assert.equal(r.status,200);
 const auth={...b,token:r.json.token};
 const status=await f.call('/api/browser/status',{},auth);
 assert.equal(status.status,200);
 assert.equal(writes,0);
 assert.equal(status.json.registry,null);
 assert.equal(status.json.amok_eligible,true);
 assert.equal(status.json.action_permitted,false);
 assert.equal((await f.call('/api/browser/gateway',{},auth)).json.reason,'PRIVATE_GATEWAY_NOT_CONFIGURED');
});

async function connectedBrowser(f){const p=await f.call("/api/browser/pair/create",{},{origin:web});assert.equal(p.status,201);const w=wallet(),input={id:p.json.id,key:p.json.key,wallet:w.address};const c=await f.call("/api/challenge",input,{origin:web});assert.equal(c.status,200);const signature=sign(null,Buffer.from(c.json.message),w.key).toString("hex");assert.equal((await f.call("/api/authenticate",{...input,signature},{origin:web})).status,200);const s=await f.call("/api/browser/pair/claim",input,{origin:web});assert.equal(s.status,200);return {w,s:s.json};}

test("Applet access granted without financial authority",async t=>{let seen;const f=await fixture(t,{amokMint:wallet().address,balanceCheck:async()=>({verified:true,eligible:true}),walletRegistry:{lookupApplet:async(w,c)=>{seen=[w,c];return {amok_status:"eligible",account_status:"active",applet_code:c,applet_enabled:true,permission_status:"granted"};}}});const {w,s}=await connectedBrowser(f);const r=await f.call("/api/browser/applets/open",{applet_code:"TOKE"},{origin:web,token:s.token});assert.equal(r.status,200);assert.equal(r.json.reason,"PERMISSION_GRANTED");assert.equal(r.json.applet_permitted,true);assert.equal(r.json.action_permitted,false);assert.deepEqual(seen,[w.address,"TOKE"]);});

for(const permission of ["pending","denied","revoked",null]){test("Applet refuses permission "+permission,async t=>{const f=await fixture(t,{amokMint:wallet().address,balanceCheck:async()=>({verified:true,eligible:true}),walletRegistry:{lookupApplet:async()=>({amok_status:"eligible",account_status:"active",applet_code:"TOKE",applet_enabled:true,permission_status:permission})}});const {s}=await connectedBrowser(f);const r=await f.call("/api/browser/applets/open",{applet_code:"TOKE"},{origin:web,token:s.token});assert.equal(r.status,403);assert.equal(r.json.reason,"PERMISSION_DENIED");assert.equal(r.json.applet_permitted,false);assert.equal(r.json.action_permitted,false);});}

for(const [label,override] of [["suspended",{account_status:"suspended"}],["revoked",{account_status:"revoked"}],["disabled",{applet_enabled:false}],["ineligible",{amok_status:"ineligible"}]]){test("Applet refuses "+label,async t=>{const f=await fixture(t,{amokMint:wallet().address,balanceCheck:async()=>({verified:true,eligible:true}),walletRegistry:{lookupApplet:async()=>({amok_status:"eligible",account_status:"active",applet_code:"TOKE",applet_enabled:true,permission_status:"granted",...override})}});const {s}=await connectedBrowser(f);const r=await f.call("/api/browser/applets/open",{applet_code:"TOKE"},{origin:web,token:s.token});assert.equal(r.status,403);assert.equal(r.json.reason,({suspended:"ACCOUNT_NOT_ACTIVE",revoked:"ACCOUNT_NOT_ACTIVE",disabled:"APPLET_DISABLED",ineligible:"AMOK_INELIGIBLE"})[label]);assert.equal(r.json.applet_permitted,false);assert.equal(r.json.action_permitted,false);});}

test("Applet refuses missing registry record",async t=>{const f=await fixture(t,{amokMint:wallet().address,balanceCheck:async()=>({verified:true,eligible:true}),walletRegistry:{lookupApplet:async()=>null}});const {s}=await connectedBrowser(f);const r=await f.call("/api/browser/applets/open",{applet_code:"TOKE"},{origin:web,token:s.token});assert.equal(r.status,403);assert.equal(r.json.reason,"APPLET_REGISTRATION_NOT_FOUND");assert.equal(r.json.applet_permitted,false);assert.equal(r.json.action_permitted,false);});

test("Applet rejects invalid codes before registry lookup",async t=>{let calls=0;const f=await fixture(t,{amokMint:wallet().address,balanceCheck:async()=>({verified:true,eligible:true}),walletRegistry:{lookupApplet:async()=>{calls++;return null;}}});const {s}=await connectedBrowser(f);const r=await f.call("/api/browser/applets/open",{applet_code:"TOKE INVALID"},{origin:web,token:s.token});assert.equal(r.status,400);assert.equal(r.json.reason,"INVALID_APPLET_CODE");assert.equal(calls,0);});

test("Applet refuses unavailable registry",async t=>{const f=await fixture(t,{amokMint:wallet().address,balanceCheck:async()=>({verified:true,eligible:true}),walletRegistry:{}});const {s}=await connectedBrowser(f);const r=await f.call("/api/browser/applets/open",{applet_code:"TOKE"},{origin:web,token:s.token});assert.equal(r.status,503);assert.equal(r.json.reason,"REGISTRY_UNAVAILABLE");assert.notEqual(r.json.applet_permitted,true);assert.notEqual(r.json.action_permitted,true);});

test("Applet fails closed on database error",async t=>{const f=await fixture(t,{amokMint:wallet().address,balanceCheck:async()=>({verified:true,eligible:true}),walletRegistry:{lookupApplet:async()=>{throw new Error("PRIVATE_DATABASE_ERROR");}}});const {s}=await connectedBrowser(f);const r=await f.call("/api/browser/applets/open",{applet_code:"TOKE"},{origin:web,token:s.token});assert.equal(r.status,503);assert.notEqual(r.json.applet_permitted,true);assert.notEqual(r.json.action_permitted,true);assert.equal(JSON.stringify(r.json).includes("PRIVATE_DATABASE_ERROR"),false);});

test("Applet refuses unauthenticated request",async t=>{let calls=0;const f=await fixture(t,{amokMint:wallet().address,balanceCheck:async()=>({verified:true,eligible:true}),walletRegistry:{lookupApplet:async()=>{calls++;return null;}}});const r=await f.call("/api/browser/applets/open",{applet_code:"TOKE"},{origin:web});assert.equal(r.status,403);assert.notEqual(r.json.applet_permitted,true);assert.notEqual(r.json.action_permitted,true);assert.equal(calls,0);});

test("Browser applet refuses extension session",async t=>{let calls=0;const f=await fixture(t,{amokMint:wallet().address,balanceCheck:async()=>({verified:true,eligible:true}),walletRegistry:{lookupApplet:async()=>{calls++;return null;}}});const {s}=await connected(f);const r=await f.call("/api/browser/applets/open",{applet_code:"TOKE"},{origin:web,token:s.token});assert.equal(r.status,403);assert.notEqual(r.json.applet_permitted,true);assert.equal(calls,0);});

test("Browser applet refuses foreign origin",async t=>{let calls=0;const f=await fixture(t,{amokMint:wallet().address,balanceCheck:async()=>({verified:true,eligible:true}),walletRegistry:{lookupApplet:async()=>{calls++;return null;}}});const {s}=await connectedBrowser(f);const r=await f.call("/api/browser/applets/open",{applet_code:"TOKE"},{origin:"https://evil.invalid",token:s.token});assert.equal(r.status,403);assert.notEqual(r.json.applet_permitted,true);assert.equal(calls,0);});

test("Applet refuses wallet without current AMOK eligibility",async t=>{let calls=0;const f=await fixture(t,{amokMint:wallet().address,balanceCheck:async()=>({verified:true,eligible:false}),walletRegistry:{lookupApplet:async()=>{calls++;return {amok_status:"eligible",account_status:"active",applet_code:"TOKE",applet_enabled:true,permission_status:"granted"};}}});const {s}=await connectedBrowser(f);const r=await f.call("/api/browser/applets/open",{applet_code:"TOKE"},{origin:web,token:s.token});assert.equal(r.status,403);assert.notEqual(r.json.applet_permitted,true);assert.notEqual(r.json.action_permitted,true);assert.equal(calls,0);});

test("Applet refuses unverified AMOK credential",async t=>{let calls=0;const f=await fixture(t,{amokMint:wallet().address,balanceCheck:async()=>({verified:false,eligible:true}),walletRegistry:{lookupApplet:async()=>{calls++;return null;}}});const {s}=await connectedBrowser(f);const r=await f.call("/api/browser/applets/open",{applet_code:"TOKE"},{origin:web,token:s.token});assert.equal(r.status,403);assert.notEqual(r.json.applet_permitted,true);assert.notEqual(r.json.action_permitted,true);assert.equal(calls,0);});

test("Applet registry uses authenticated wallet despite spoofed body",async t=>{let observed=null;const f=await fixture(t,{amokMint:wallet().address,balanceCheck:async()=>({verified:true,eligible:true}),walletRegistry:{lookupApplet:async(address)=>{observed=address;return null;}}});const {w,s}=await connectedBrowser(f);const other=wallet().address;const r=await f.call("/api/browser/applets/open",{applet_code:"TOKE",wallet:other,wallet_address:other},{origin:web,token:s.token});assert.equal(r.status,403);assert.equal(observed,w.address);assert.notEqual(observed,other);assert.notEqual(r.json.action_permitted,true);});

test("Applet refuses session expired during registry lookup",async t=>{const f=await fixture(t,{amokMint:wallet().address,balanceCheck:async()=>({verified:true,eligible:true}),walletRegistry:{lookupApplet:async()=>{f.advance(86400000);return {amok_status:"eligible",account_status:"active",applet_code:"TOKE",applet_enabled:true,permission_status:"granted"};}}});const {s}=await connectedBrowser(f);const r=await f.call("/api/browser/applets/open",{applet_code:"TOKE"},{origin:web,token:s.token});assert.equal(r.status,403);assert.equal(r.json.reason,"SESSION_EXPIRED");assert.notEqual(r.json.applet_permitted,true);assert.notEqual(r.json.action_permitted,true);});

test("Read-only registry permits authentication and applet lookup without registration writes",async t=>{
  let writes=0,lookups=0;
  const f=await fixture(t,{
    amokMint:wallet().address,
    balanceCheck:async()=>({verified:true,eligible:true}),
    walletRegistry:{
      readOnly:true,
      observe:async()=>{writes++;throw Error("UNEXPECTED_WRITE");},
      lookupApplet:async()=>{
        lookups++;
        return {amok_status:"eligible",account_status:"active",applet_code:"TOKE",applet_enabled:false,permission_status:"pending"};
      }
    }
  });
  const {s}=await connectedBrowser(f);
  const r=await f.call("/api/browser/status",{},{origin:web,token:s.token});
  assert.equal(r.status,200);
  assert.equal(r.json.amok_verified,true);
  assert.equal(r.json.amok_eligible,true);
  f.advance(3001);
  const a=await f.call("/api/browser/applets/open",{applet_code:"TOKE"},{origin:web,token:s.token});
  assert.equal(a.status,403);
  assert.equal(a.json.reason,"APPLET_DISABLED");
  assert.equal(a.json.applet_permitted,false);
  assert.equal(a.json.action_permitted,false);
  assert.equal(writes,0);
  assert.equal(lookups,1);
});

test("Normal registry mode preserves authenticated registration",async t=>{
  let writes=0;
  const f=await fixture(t,{
    amokMint:wallet().address,
    balanceCheck:async()=>({verified:true,eligible:true}),
    walletRegistry:{
      readOnly:false,
      observe:async()=>{
        writes++;
        return {recorded:true};
      }
    }
  });
  const {s}=await connectedBrowser(f);
  const r=await f.call("/api/browser/status",{},{origin:web,token:s.token});
  assert.equal(r.status,200);
  assert.equal(r.json.amok_eligible,true);
  assert.equal(r.json.registry.recorded,true);
  assert.equal(writes,1);
});

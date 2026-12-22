const {test,before,after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const http = require('node:http');
const {createHash,webcrypto} = require('node:crypto');
const root=path.resolve(__dirname,'..');
const read=(p)=>fs.readFileSync(path.join(root,p),'utf8');
const source=read('source/probe-core.js');
const scope=vm.createContext({URL,AbortController,setTimeout,clearTimeout,performance,TextDecoder,fetch,crypto:webcrypto});
vm.runInContext(source+'\nthis.api={probeTarget,navigationMetrics,runProbe};',scope);
const {probeTarget,navigationMetrics,runProbe}=scope.api;
const panel=read('extension/panel.js');
const sim=vm.createContext({});
vm.runInContext(panel.split('let e=makeEngine()')[0]+'\n'+panel.slice(panel.indexOf('function selftest(){'),panel.indexOf("$('selftest').onclick"))+'\nthis.checks=selftest();',sim);
for(const entry of sim.checks) test('Panel: '+entry.replace(/^PASS\s+|^FAIL\s+/g,''),()=>assert.match(entry,/^PASS/));
const htmlPath=fs.existsSync(path.join(root,'connection-test.html'))?path.join(root,'connection-test.html'):path.join(root,'../deliverables/IDEMPOTENT-BETA-006-CONNECTION-TEST.html');
const html=fs.readFileSync(htmlPath,'utf8');
let server,base,seen=[];
before(async()=>{
  server=http.createServer((req,res)=>{
    seen.push({url:req.url,method:req.method,headers:req.headers});
    if(req.url==='/slow'){setTimeout(()=>res.end('late'),180);return;}
    if(req.url==='/redirect'){res.writeHead(302,{location:'/test'});res.end();return;}
    if(req.url==='/404'){res.writeHead(404);res.end('missing');return;}
    if(req.url==='/big'){res.writeHead(200,{'content-type':'text/html'});res.write('x'.repeat(70000));res.end('x'.repeat(70000));return;}
    if(req.url==='/announced'){res.writeHead(200,{'content-type':'text/html','content-length':200000});res.end('short');return;}
    res.setHeader('content-type',req.url==='/wrong-type'?'text/plain':'text/html; charset=utf-8');
    res.setHeader('cf-cache-status','DYNAMIC');res.setHeader('cf-ray','fixture-ray-LOCAL');
    if(req.url==='/wrong')return res.end('<title>stale page</title>');
    if(req.url==='/script-only')return res.end('<script>const marker=\'<meta name="idempotent-beta" content="006-connection-20261221">\';</script>');
    res.end(html);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  base='http://127.0.0.1:'+server.address().port;
});
after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
test('Remote target uses same path without query or hash',()=>assert.equal(probeTarget({href:'https://example.test/p?secret=abc#fragment'}),'https://example.test/p'));
test('File, insecure remote HTTP and other schemes are refused',()=>{
  for(const href of ['file:///tmp/index.html','http://example.test/','javascript:alert(1)','https://user:pass@example.test/'])assert.equal(probeTarget({href}),null);
});
test('Navigation timing distinguishes missing TLS and zero DNS',()=>{
  const r=navigationMetrics({startTime:0,loadEventEnd:110,domainLookupStart:10,domainLookupEnd:10,connectStart:10,connectEnd:20,secureConnectionStart:0,requestStart:20,responseStart:50,transferSize:1000,redirectCount:0});
  assert.equal(r.dns_ms,0);assert.equal(r.tls_ms,null);assert.equal(r.ttfb_ms,30);assert.equal(r.page_load_ms,110);
});
test('Live HTTP fixture: fetch correct HTML, timing, SHA-256, edge headers',async()=>{
  const r=await runProbe(base+'/test','no-store');assert.equal(r.outcome,'MATCH');assert.equal(r.http,200);assert.equal(r.marker,true);
  assert.equal(r.sha256,createHash('sha256').update(html).digest('hex'));assert.equal(r.bytes,Buffer.byteLength(html));assert.equal(r.edge_cache,'DYNAMIC');assert.equal(r.ray,'fixture-ray-LOCAL');assert.ok(r.headers_ms>=0 && r.total_ms>=r.headers_ms);
});
test('Live HTTP fixture: no cookies or referrer',async()=>{
  let options;await runProbe(base+'/test','no-store',{fetcher:(url,o)=>{options=o;return fetch(url,o)}});
  assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');assert.equal(options.method,'GET');assert.equal(options.cache,'no-store');assert.equal(options.redirect,'error');
  assert.equal(seen.at(-1).headers.cookie,undefined);assert.equal(seen.at(-1).headers.referer,undefined);
});
test('Live HTTP fixture: normal cache selectable',async()=>{
  let opt;await runProbe(base+'/test','default',{fetcher:(url,o)=>{opt=o;return fetch(url,o)}});assert.equal(opt.cache,'default');
});
test('Live HTTP fixture: 404 refuses content match',async()=>{const r=await runProbe(base+'/404','no-store');assert.equal(r.outcome,'HTTP_ERROR');assert.equal(r.http,404);});
test('Live HTTP fixture: stale content denied',async()=>assert.equal((await runProbe(base+'/wrong','no-store')).outcome,'UNEXPECTED_CONTENT'));
test('Live HTTP fixture: wrong MIME type denied',async()=>assert.equal((await runProbe(base+'/wrong-type','no-store')).outcome,'UNEXPECTED_CONTENT'));
test('Live HTTP fixture: marker only in script does not pass',async()=>assert.equal((await runProbe(base+'/script-only','no-store')).outcome,'UNEXPECTED_CONTENT'));
test('Live HTTP fixture: redirect not followed',async()=>{
 const start=seen.length;const r=await runProbe(base+'/redirect','no-store');assert.equal(r.outcome,'NETWORK_ERROR');assert.equal(seen.length,start+1);
});
test('Live HTTP fixture: streamed oversized body denied',async()=>assert.equal((await runProbe(base+'/big','no-store')).outcome,'BODY_TOO_LARGE'));
test('Live HTTP fixture: oversized declared body denied',async()=>assert.equal((await runProbe(base+'/announced','no-store')).outcome,'BODY_TOO_LARGE'));
test('Live HTTP fixture: timeout detected',async()=>assert.equal((await runProbe(base+'/slow','no-store',{timeoutMs:50})).outcome,'TIMEOUT'));
test('Page CSP hashes match the exact embedded script and CSS',()=>{
  for(const [name,tag] of [['script','script'],['style','style']]){
    const content=html.match(new RegExp('<'+tag+'>([\\s\\S]*?)</'+tag+'>'))[1];
    const hash=createHash('sha256').update(content).digest('base64');
    assert.ok(html.includes(name+"-src 'sha256-"+hash+"'"));
  }
});
test('Manifest V3 has no site permissions, background, content scripts, storage, or external connections',()=>{
 const m=JSON.parse(read('extension/manifest.json'));assert.equal(m.manifest_version,3);
 for(const k of ['permissions','host_permissions','optional_permissions','optional_host_permissions','content_scripts','background','externally_connectable','web_accessible_resources'])assert.equal(m[k],undefined);
 assert.match(m.content_security_policy.extension_pages,/connect-src 'none'/);assert.equal(m.action.default_popup,'popup.html');
});
test('Packaged extension pages contain no inline scripts or handlers',()=>{
 for(const f of ['panel.html','popup.html']){const s=read('extension/'+f);assert.doesNotMatch(s,/<script\s*>|\son\w+\s*=/i);assert.match(s,/<script src="[^"]+"><\/script>/);}
});
function testPopup(kind){
 const handlers={},calls=[],els={};
 const doc={getElementById(id){return els[id] ||= {textContent:'',addEventListener:(event,fn)=>{handlers[id]=fn}};}};
 const api={runtime:{getURL:p=>'extension://local/'+p},tabs:{create:(o,cb)=>{calls.push(o.url);if(cb)cb();return Promise.resolve();}}};
 vm.runInNewContext(read('extension/popup.js'),{document:doc,[kind]:api,Promise});
 handlers.panel();handlers.probe();
 assert.deepEqual(calls,['extension://local/panel.html','https://beta.keepaion.com/connection-test.html']);
}
test('Popup works with mocked Chromium callback API',()=>testPopup('chrome'));
test('Popup works with mocked Firefox/Safari promise API',()=>testPopup('browser'));
test('Firefox variant matches shared UI code and has explicit no-collection declaration',()=>{
 const m=JSON.parse(read('firefox-extension/manifest.json'));
 assert.deepEqual(m.browser_specific_settings.gecko.data_collection_permissions.required,['none']);
 assert.equal(m.permissions,undefined);assert.equal(m.host_permissions,undefined);
 for(const f of ['panel.html','panel.css','panel.js','popup.html','popup.css','popup.js'])assert.equal(read('extension/'+f),read('firefox-extension/'+f));
});
test('Page script bindings refer to actual markup IDs',()=>{
 const script=read('source/page.js');
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);assert.equal(new Set(ids).size,ids.length);
 for(const m of script.matchAll(/(?:\$|show)\('([^']+)'/g))assert.ok(ids.includes(m[1]),'missing '+m[1]);
});

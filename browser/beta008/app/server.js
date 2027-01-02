'use strict';
// Deployable real wallet authentication service. No private wallet keys, minting or transaction signing.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomBytes,createHash,createHmac,createPublicKey,verify,timingSafeEqual}=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const {checkAmokBalance,isSolanaAddress}=require('./amok-balance');
const {evaluatePermission}=require('./applets/permissions');
const extensionOrigin=require('./extension-origin.json').origin;
const codespaceName=process.env.IDEMPOTENT_TEST_CODESPACE_NAME||'example-codespace';
if(!/^[a-z0-9-]+$/.test(codespaceName))throw Error('INVALID_CODESPACE_NAME');
const codespaceUrl='https://'+codespaceName+'-3000.app.github.dev/connect/';
const allowedPublicUrls=new Set(['https://keepaion.com/connect/','https://beta.keepaion.com/connect/',codespaceUrl]);
const B58='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const digest=x=>createHash('sha256').update(x).digest('hex'),random=()=>randomBytes(32).toString('hex');
const hex64=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function decodeAddress(x){if(!isSolanaAddress(x))throw Error('INVALID_WALLET');let n=0n;for(const c of x)n=n*58n+BigInt(B58.indexOf(c));let h=n.toString(16);if(h.length%2)h='0'+h;return Buffer.concat([Buffer.alloc(x.match(/^1*/)[0].length),n===0n?Buffer.alloc(0):Buffer.from(h,'hex')]);}
function verifyWallet(wallet,message,signature){try{if(typeof signature!=='string'||!/^[a-f0-9]{128}$/.test(signature))return false;const raw=decodeAddress(wallet);const pk=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),raw]),format:'der',type:'spki'});return verify(null,Buffer.from(message,'utf8'),pk,Buffer.from(signature,'hex'));}catch{return false;}}
function createService({publicUrl='https://beta.keepaion.com/connect/',dbFile,walletRegistry=null,hostedPreviewUrl='',amokMint='',amokProgram,amokDecimals=9,rpc='https://api.mainnet-beta.solana.com',now=Date.now,balanceCheck=checkAmokBalance,gatewayFetch=fetch,gatewayHealthUrl='http://127.0.0.1:4000/ar-io/healthcheck'}={}){
 const url=new URL(publicUrl);
 const hostedPreview=hostedPreviewUrl===url.href && /^https:\/\/[a-z0-9-]+\.preview\.[a-z0-9-]+\.airoapp\.ai\/connect\/$/.test(url.href);
 if(hostedPreviewUrl&&!hostedPreview)throw Error('INVALID_HOSTED_PREVIEW_URL');
 if(!allowedPublicUrls.has(url.href)&&!hostedPreview)throw Error('INVALID_PUBLIC_URL');
 if(gatewayHealthUrl!=='http://127.0.0.1:4000/ar-io/healthcheck')throw Error('INVALID_GATEWAY_ADDRESS');
 if(amokMint&&!isSolanaAddress(amokMint))throw Error('INVALID_AMOK_MINT');
 if(new URL(rpc).protocol!=='https:')throw Error('INVALID_RPC');
 if(!dbFile)throw Error('PRIVATE_DB_REQUIRED');
 const db=new DatabaseSync(dbFile);db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');
 db.exec(`CREATE TABLE IF NOT EXISTS pairs(id TEXT PRIMARY KEY, secret_hash TEXT NOT NULL, expires INTEGER NOT NULL, state TEXT NOT NULL, wallet TEXT, message TEXT, challenge_expires INTEGER, attempts INTEGER NOT NULL DEFAULT 0, polls INTEGER NOT NULL DEFAULT 0) STRICT;
 CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, wallet TEXT NOT NULL, expires INTEGER NOT NULL, checked_at INTEGER NOT NULL DEFAULT 0, gateway_at INTEGER NOT NULL DEFAULT 0) STRICT;`);
 for(const table of ['pairs','sessions']){if(!db.prepare('PRAGMA table_info('+table+')').all().some(x=>x.name==='channel'))db.exec("ALTER TABLE "+table+" ADD COLUMN channel TEXT NOT NULL DEFAULT 'extension'");}
 const run=(s,...p)=>db.prepare(s).run(...p),get=(s,...p)=>db.prepare(s).get(...p);
 const status=(http,reason,extra={})=>({http,json:{ok:http>=200&&http<300,reason,...extra}});
 const pair=(id)=>hex64(id)?get('SELECT * FROM pairs WHERE id=? AND expires>?',id,now()):undefined;
 const secretOk=(row,key)=>row&&hex64(key)&&timingSafeEqual(Buffer.from(row.secret_hash,'hex'),Buffer.from(digest(key),'hex'));
 const bearer=req=>/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||'')?.[1];
 const session=(req,channel='extension')=>{const token=bearer(req);return token&&get('SELECT * FROM sessions WHERE token_hash=? AND expires>? AND channel=?',digest(token),now(),channel);};
 const cleanup=()=>{run('DELETE FROM pairs WHERE expires<=?',now());run('DELETE FROM sessions WHERE expires<=?',now());};
 const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const x=fn();db.exec('COMMIT');return x;}catch(e){db.exec('ROLLBACK');throw e;}};
 async function balance(s){if(!amokMint)return {verified:false,eligible:false,reason:'AMOK_MINT_NOT_CONFIGURED'};const b=await balanceCheck({owner:s.wallet,mint:amokMint,rpc,decimals:amokDecimals,program:amokProgram??(amokMint===require('./token-config.json').amok_mint?require('./token-config.json').amok_program:undefined)});return {verified:b.verified===true,eligible:b.verified===true&&b.eligible===true,reason:b.reason||(b.eligible?'AMOK_HELD':'AMOK_NOT_HELD')};}
 const assets={'/':['index.html','text/html; charset=utf-8'],'/connect.js':['connect.js','text/javascript; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8']};
 const directRoutes=new Map([['/api/browser/pair/create','/api/pair/create'],['/api/browser/pair/claim','/api/pair/claim'],['/api/browser/pair/cancel','/api/pair/cancel'],['/api/browser/status','/api/status'],['/api/browser/gateway','/api/gateway'],['/api/browser/logout','/api/logout']]);
 directRoutes.set('/api/browser/applets/open','/api/applets/open');
 const websiteRoutes=new Set(['/api/challenge','/api/authenticate',...directRoutes.keys()]);
 const extensionRoutes=new Set(['/api/pair/create','/api/pair/poll','/api/pair/claim','/api/pair/cancel','/api/status','/api/gateway','/api/archive','/api/logout']);
 const server=http.createServer(async(req,res)=>{
  const finish=(code,value)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));};
  const origin=req.headers.origin;res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  // cPanel's public HTTPS reverse proxy must preserve the original public Host.
  const proxyHost = url.href === codespaceUrl &&
    process.env.CODESPACE_NAME === codespaceName &&
    ['localhost:3000','127.0.0.1:3000','[::1]:3000','localhost','127.0.0.1','[::1]'].includes(req.headers.host);
  if(hostedPreview && req.headers.host!==url.host && req.method==='GET' && ['/','/health','/connect/health'].includes(req.url)){
    if(req.url==='/connect/health')console.warn('PREVIEW_HEALTH_HOST',JSON.stringify({host:req.headers.host,expected:url.host}));
    return finish(200,{ok:true,application:'IDEMPOTENT-LIVE-CONNECT',version:'0.8.3',mode:'hosted-preview',authentication_host_verified:false,permanent_writes:false,payout_enabled:false});
  }
  if(req.headers.host !== url.host && !proxyHost){
    console.warn('HOST_DENIED', JSON.stringify({host:req.headers.host,forwardedHost:req.headers['x-forwarded-host'],expected:url.host}));
    return finish(403,{ok:false,reason:'HOST_DENIED'});
  }
  if(origin===extensionOrigin){res.setHeader('Access-Control-Allow-Origin',extensionOrigin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');}
  let route=req.url;if(typeof route!=='string'||route.includes('?')||route.includes('#'))return finish(404,{ok:false,reason:'NOT_FOUND'});
  // Supports Passenger forwarding either its mount-relative path or the full /connect prefix.
  if(route==='/connect')route='/';else if(route.startsWith('/connect/'))route=route.slice('/connect'.length);
  if(req.method==='GET'&&req.url==='/connect'){res.writeHead(308,{Location:'/connect/'});return res.end();}
  if(req.method==='GET'&&route==='/health')return finish(200,{ok:true,application:'IDEMPOTENT-LIVE-CONNECT',version:'0.8.3',wallet_signature:'ed25519',amok_configured:!!amokMint,permanent_writes:false,zkp_enabled:false,payout_enabled:false});
  if(req.method==='GET'&&Object.hasOwn(assets,route)){const [file,type]=assets[route];res.writeHead(200,{'Content-Type':type});return res.end(fs.readFileSync(path.join(__dirname,'public',file)));}
  if(req.method==='OPTIONS'&&extensionRoutes.has(route)&&origin===extensionOrigin){res.writeHead(204);return res.end();}
  if(req.method!=='POST'||!websiteRoutes.has(route)&&!extensionRoutes.has(route))return finish(404,{ok:false,reason:'NOT_FOUND'});
  const websiteOriginOK = origin===url.origin || (proxyHost && req.headers.host==="localhost:3000" && origin==="https://localhost:3000" && req.headers["sec-fetch-site"]==="same-origin");
  if(websiteRoutes.has(route)&&!websiteOriginOK) console.warn("ORIGIN_DENIED", JSON.stringify({route,origin:origin??null,expected:url.origin,host:req.headers.host,fetchSite:req.headers["sec-fetch-site"]}));
  if(websiteRoutes.has(route)&&!websiteOriginOK)return finish(403,{ok:false,reason:'ORIGIN_DENIED'});
  // Chrome extension-origin POST may omit Origin under privileged extension fetch. A supplied origin must match exactly.
  // Every subsequent claim/status operation also requires its unguessable capability; no cookies are accepted.
  if(extensionRoutes.has(route)&&origin!==undefined&&origin!==extensionOrigin)return finish(403,{ok:false,reason:'ORIGIN_DENIED'});
  const browserChannel=directRoutes.has(route);if(browserChannel)route=directRoutes.get(route);
  if(req.headers['content-type']!=='application/json')return finish(415,{ok:false,reason:'JSON_REQUIRED'});
  let body;try{let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>4096)return finish(413,{ok:false,reason:'BODY_TOO_LARGE'});chunks.push(chunk);}body=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!body||typeof body!=='object'||Array.isArray(body))throw Error();}catch{return finish(400,{ok:false,reason:'INVALID_JSON'});}
  try{
   cleanup();let out;const channel=browserChannel?'browser':'extension';
   if(route==='/api/pair/create')out=transaction(()=>{
    if(get('SELECT count(*) AS n FROM pairs WHERE expires>?',now()).n>=100)return status(429,'PAIR_CAPACITY');
    const id=random(),key=random(),expiry=now()+300000;run('INSERT INTO pairs(id,secret_hash,expires,state,channel) VALUES(?,?,?,?,?)',id,digest(key),expiry,'new',channel);return status(201,'PAIR_CREATED',{id,key,expires:expiry,connect_url:browserChannel?undefined:url.href+'#pair='+id});
   });
   else if(route==='/api/challenge')out=transaction(()=>{
    const p=pair(body.id);if(!p||!['new','challenge'].includes(p.state)||p.attempts>=3||(p.channel==='browser'&&!secretOk(p,body.key)))return status(403,'PAIR_NOT_AVAILABLE');
    if(!isSolanaAddress(body.wallet))return status(400,'INVALID_PUBLIC_KEY');
    const expiry=Math.min(p.expires,now()+90000);const message=`${url.hostname} wants you to sign in with your Solana account:\n${body.wallet}\n\nKeepAIon wallet ownership verification only. No token transfer or spending approval.\n\nURI: ${url.href}\nVersion: 1\nChain ID: solana:mainnet\nNonce: ${random()}\nIssued At: ${new Date(now()).toISOString()}\nExpiration Time: ${new Date(expiry).toISOString()}\nRequest ID: ${p.id}`;
    run("UPDATE pairs SET state='challenge',wallet=?,message=?,challenge_expires=?,attempts=attempts+1 WHERE id=?",body.wallet,message,expiry,p.id);return status(200,'SIGN_MESSAGE',{message,expires:expiry});
   });
   else if(route==='/api/authenticate')out=transaction(()=>{
    const p=pair(body.id);if(!p||p.state!=='challenge'||p.challenge_expires<=now()||body.wallet!==p.wallet||(p.channel==='browser'&&!secretOk(p,body.key)))return status(403,'CHALLENGE_INVALID_OR_EXPIRED');
    // Consume challenge before verification. An invalid signature cannot reuse the challenge.
    run("UPDATE pairs SET state='new',message=NULL,challenge_expires=NULL WHERE id=?",p.id);
    if(!verifyWallet(p.wallet,p.message,body.signature))return status(403,'SIGNATURE_INVALID');
    run("UPDATE pairs SET state='verified' WHERE id=?",p.id);return status(200,'WALLET_AUTHENTICATED',{wallet:p.wallet});
   });
   else if(route==='/api/pair/poll')out=transaction(()=>{const p=pair(body.id);if(!secretOk(p,body.key)||p.channel!==channel||p.state==='claimed'||p.state==='cancelled')return status(403,'PAIR_INVALID');if(p.polls>=170)return status(429,'PAIR_POLL_LIMIT');run('UPDATE pairs SET polls=polls+1 WHERE id=?',p.id);return status(200,p.state==='verified'?'WALLET_AUTHENTICATED':'PAIR_PENDING',{state:p.state,wallet:p.state==='verified'?p.wallet:undefined});});
   else if(route==='/api/pair/cancel')out=transaction(()=>{const p=pair(body.id);if(!secretOk(p,body.key)||p.channel!==channel||p.state==='claimed')return status(403,'PAIR_INVALID');run('DELETE FROM pairs WHERE id=?',p.id);return status(200,'PAIR_CANCELLED');});
   else if(route==='/api/pair/claim')out=transaction(()=>{const p=pair(body.id);if(!secretOk(p,body.key)||p.channel!==channel||!['verified','claimed'].includes(p.state)||body.wallet!==p.wallet)return status(403,'PAIR_NOT_VERIFIED');const token=createHmac('sha256',Buffer.from(body.key,'hex')).update('idempotent-live-session:'+p.id).digest('hex');if(p.state==='claimed'){const existing=get('SELECT * FROM sessions WHERE token_hash=? AND expires>?',digest(token),now());return existing?status(200,'SESSION_ESTABLISHED',{token,wallet:p.wallet,expires:existing.expires}):status(403,'SESSION_EXPIRED');}if(get('SELECT count(*) AS n FROM sessions WHERE expires>?',now()).n>=200)return status(429,'SESSION_CAPACITY');const expires=now()+300000;run('INSERT INTO sessions(token_hash,wallet,expires,channel) VALUES(?,?,?,?)',digest(token),p.wallet,expires,channel);run("UPDATE pairs SET state='claimed' WHERE id=?",p.id);return status(200,'SESSION_ESTABLISHED',{token,wallet:p.wallet,expires});});
   else{const s=session(req,channel);if(!s)return finish(403,{ok:false,reason:'SESSION_REQUIRED'});
    if(route==='/api/logout'){run('DELETE FROM sessions WHERE token_hash=?',s.token_hash);out=status(200,'LOGGED_OUT');}
    else if(route==='/api/gateway'){
      const ts=now();const lock=run('UPDATE sessions SET gateway_at=? WHERE token_hash=? AND gateway_at<=? AND expires>?',ts,s.token_hash,ts-10000,ts);if(lock.changes!==1)return finish(429,{ok:false,reason:'WAIT_BEFORE_GATEWAY_RECHECK'});
      const eligibility=await balance(s);if(!session(req,channel))return finish(403,{ok:false,reason:'SESSION_EXPIRED'});if(!eligibility.eligible)return finish(403,{ok:false,reason:eligibility.reason});
      if(hostedPreview)return finish(503,{ok:false,reason:'PRIVATE_GATEWAY_NOT_CONFIGURED'});
      const started=Date.now();
      // Real public read. Fixed destinations; never forward a user's wallet, token or cookies.
      const probe=async(target)=>{try{const r=await gatewayFetch(target,{method:target===gatewayHealthUrl?'GET':'HEAD',redirect:'manual',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(5000)});return {url:target,http:r.status,content_type:r.headers.get('content-type'),arns_ttl:r.headers.get('x-arns-ttl-seconds'),arns_resolved_id:r.headers.get('x-arns-resolved-id')};}catch{return {url:target,http:null,reason:'GATEWAY_UNREACHABLE'};}};
      const [gateway,archive]=await Promise.all([probe(gatewayHealthUrl),probe('https://idempotent.ar.io/')]);
      if(!session(req,channel))return finish(403,{ok:false,reason:'SESSION_EXPIRED'});
      out=status(200,'GATEWAY_READ_CHECK',{gateway,archive,elapsed_ms:Date.now()-started,permanent_write:false});
    }
    else {const ts=now();const lock=run('UPDATE sessions SET checked_at=? WHERE token_hash=? AND checked_at<=? AND expires>?',ts,s.token_hash,ts-3000,ts);if(lock.changes!==1)return finish(429,{ok:false,reason:'WAIT_BEFORE_RECHECK'});const b=await balance(s);const current=session(req,channel);if(!current)return finish(403,{ok:false,reason:'SESSION_EXPIRED'});
     if(route==='/api/archive')out=b.eligible?status(200,'ARCHIVE_HANDOFF',{url:'https://idempotent.ar.io/'}):status(403,b.reason);
     else if(route==="/api/applets/open"){
       if(typeof body.applet_code!=="string"||!/^[A-Z0-9_]{1,32}$/.test(body.applet_code)||/\s/.test(body.applet_code))return finish(400,{ok:false,reason:"INVALID_APPLET_CODE"});
       if(b.verified!==true||b.eligible!==true)return finish(403,{ok:false,reason:b.reason});
       if(typeof walletRegistry?.lookupApplet!=="function")return finish(503,{ok:false,reason:"REGISTRY_UNAVAILABLE"});
       const record=await walletRegistry.lookupApplet(s.wallet,body.applet_code);
       if(!session(req,channel))return finish(403,{ok:false,reason:"SESSION_EXPIRED"});
       if(record===null)return finish(403,{ok:false,reason:"APPLET_REGISTRATION_NOT_FOUND",applet_code:body.applet_code,applet_permitted:false,action_permitted:false});
       const permission=evaluatePermission({...record,amok_verified:b.verified,amok_eligible:b.eligible===true&&record?.amok_status==="eligible"});
       out=status(permission.permitted?200:403,permission.reason,{applet_code:body.applet_code,applet_permitted:permission.permitted,action_permitted:false});
     }
     else {
        let registry=null;
        if(!hostedPreview && walletRegistry && walletRegistry.readOnly!==true && b.verified===true){
          try{
            registry=await walletRegistry.observe(s.wallet,b);
          }catch(err){
        console.error('MYSQL_REGISTRY_ERROR',err.code||err.name,err.errno||'');
        return finish(503,{ok:false,reason:'DATABASE_UNAVAILABLE'});
          }
          if(!session(req,channel))
            return finish(403,{ok:false,reason:'SESSION_EXPIRED'});
        }
        out=status(200,'SESSION_STATUS',{...(walletRegistry?{registry}:{}),wallet:s.wallet,wallet_authenticated:true,amok_verified:b.verified,amok_eligible:b.eligible,amok_reason:b.reason,consent_active:false,zk_proof_verified:false,action_permitted:false,expires:s.expires});}
    }
   }
   finish(out.http,out.json);
  }catch(err){console.error('IDEMPOTENT live connect request failed:',err.code||err.name);finish(503,{ok:false,reason:'SERVICE_UNAVAILABLE'});}
 });
 server.on('close',()=>{
          db.close();
          if(walletRegistry?.close)
            Promise.resolve(walletRegistry.close()).catch(()=>{});
        });return server;
}
if(require.main===module){
 const hostedPreviewUrl=process.env.GODADDY_PREVIEW_URL||'';
 const cfg=require('./token-config.json');
 const privateDir=hostedPreviewUrl?fs.mkdtempSync(path.join(os.tmpdir(),'idempotent-preview-')):path.join(os.homedir(),'.idempotent-live-connect');
 fs.mkdirSync(privateDir,{recursive:true,mode:0o700});fs.chmodSync(privateDir,0o700);
 const walletRegistry=require('./mysql-registry').fromEnvironment();
 const server=createService({walletRegistry,hostedPreviewUrl,publicUrl:hostedPreviewUrl||process.env.PUBLIC_URL||codespaceUrl,dbFile:path.join(privateDir,'sessions.sqlite'),amokMint:process.env.AMOK_MINT||cfg.amok_mint,amokProgram:cfg.amok_program,rpc:process.env.SOLANA_RPC||'https://api.mainnet-beta.solana.com'});
 server.listen(process.env.PORT||3000,'0.0.0.0',()=>console.log('IDEMPOTENT 0.8.3 listening on port '+server.address().port+'; mode: '+(hostedPreviewUrl?'hosted preview; private gateway disabled':'standalone')));
}
module.exports={createService,verifyWallet,decodeAddress};

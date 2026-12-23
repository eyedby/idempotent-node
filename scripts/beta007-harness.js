'use strict';
// BETA 007 integration fixture. Never a deployment or a real ANS-104 encoder.
// Only ephemeral keys, in-memory synthetic AMOK, and loopback HTTP.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { randomUUID, randomBytes, generateKeyPairSync, sign, verify, createHash } = require('node:crypto');
const { createAmokOnboarding } = require('../core/amok-onboarding');
const { createWalletBetaServer } = require('./wallet-beta');
const { createBetaOperations } = require('../core/beta-operations');
const { createVoiceBallot } = require('../core/voice-ballot');
const defaultRules = require('../config/applet-rules.json');
const hash = data => createHash('sha256').update(data).digest('hex');
const deny = reason => ({ accepted: false, reason });
const json = value => JSON.stringify(value);
const publicKeyHex = key => key.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex');
const same = (a, b) => json(a) === json(b);
const validChoice = choice => ['yes','no','abstain'].includes(choice);
const recordFields = ['routine','sandbox','kind','ballot','status','yes','no','abstain','total','proposal_approved'];

async function listen(server) {
  await new Promise((resolve,reject) => { server.once('error',reject); server.listen(0,'127.0.0.1',resolve); });
  return 'http://127.0.0.1:' + server.address().port;
}
async function closeServer(server) {
  if (!server.listening) return;
  await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
}
function loadPanel(variant, now) {
  if (!['extension','firefox-extension'].includes(variant)) throw Error('UNKNOWN_VARIANT');
  const source = fs.readFileSync(path.join(__dirname,'../browser/beta006',variant,'panel.js'),'utf8');
  const boundary = source.indexOf('let e=makeEngine()');
  if (boundary < 0) throw Error('PANEL_FIXTURE_BOUNDARY_CHANGED');
  const ctx = vm.createContext({ fixtureNow: now });
  vm.runInContext(source.slice(0,boundary) + '\nthis.panel=makeEngine(fixtureNow);',ctx,{ timeout:1000 });
  return ctx.panel;
}
function publisherEnvelope(record, signer) {
  const payload = json(record);
  const signature = sign(null,Buffer.from(payload),signer.privateKey).toString('hex');
  const id = hash(Buffer.from(signature,'hex')); // local fixture ID, not an Arweave data-item ID
  const bytes = Buffer.from(json({format:'idempotent-fixture-v1',id,payload,signature}));
  return {id,bytes,digest:hash(bytes)};
}
function validEnvelope(bytes, key, expectedId) {
  try {
    const e = JSON.parse(bytes.toString('utf8'));
    if (!same(Object.keys(e).sort(),['format','id','payload','signature']) ||
        e.format !== 'idempotent-fixture-v1' || e.id !== expectedId ||
        typeof e.payload !== 'string' || !/^[a-f0-9]{128}$/.test(e.signature) ||
        hash(Buffer.from(e.signature,'hex')) !== e.id ||
        !verify(null,Buffer.from(e.payload),key,Buffer.from(e.signature,'hex'))) return false;
    const p = JSON.parse(e.payload);
    if (!same(Object.keys(p).sort(),[...recordFields].sort()) || p.sandbox !== true ||
        p.kind !== 'aggregate-ballot-resolution' || p.routine !== 'BETA TEST ROUTINE 007' ||
        typeof p.ballot !== 'string' || !['APPROVED','REJECTED','DNF'].includes(p.status) ||
        ![p.yes,p.no,p.abstain,p.total].every(n => Number.isSafeInteger(n) && n >= 0) ||
        p.total !== p.yes+p.no+p.abstain || p.proposal_approved !== (p.status === 'APPROVED')) return false;
    return true;
  } catch { return false; }
}
// Simulated bundler + retrieval endpoint. It never forwards a request outside localhost.
function storageFixture(publicKey) {
  const items = new Map();
  let submissions = 0, loseAck = false, unavailable = false, tamper = false;
  const server = http.createServer(async (req,res) => {
    const reply = (code,obj) => {res.writeHead(code,{'content-type':'application/json','cache-control':'no-store'});res.end(json(obj));};
    if (req.headers.host !== '127.0.0.1:'+req.socket.localPort) return reply(403,{error:'LOCAL_ONLY'});
    if (unavailable) return reply(503,{error:'FIXTURE_UNAVAILABLE'});
    if (req.method === 'POST' && req.url === '/bundler/fixture/items') {
      if (req.headers['content-type'] !== 'application/json') return reply(415,{error:'TYPE'});
      const chunks=[]; let size=0;
      try {
        for await (const chunk of req) { size+=chunk.length; if(size>8192) return reply(413,{error:'LIMIT'}); chunks.push(chunk); }
        const bytes = Buffer.concat(chunks), id = JSON.parse(bytes.toString()).id;
        if (!/^[a-f0-9]{64}$/.test(id) || !validEnvelope(bytes,publicKey,id)) return reply(403,{error:'UNAUTHORIZED_ENVELOPE'});
        submissions++;
        const prior=items.get(id);
        if(prior && !prior.bytes.equals(bytes)) return reply(409,{error:'CONFLICT'});
        if(!prior) items.set(id,{bytes,settled:false});
        if(loseAck) {loseAck=false;res.destroy();return;}
        return reply(prior?200:202,{id,duplicate:!!prior,sandbox:true});
      } catch { return reply(400,{error:'INVALID_BODY'}); }
    }
    const match = /^\/fixture\/items\/([a-f0-9]{64})$/.exec(req.url);
    if(req.method !== 'GET' || !match || !items.has(match[1])) return reply(404,{error:'NOT_FOUND'});
    const item=items.get(match[1]);
    const bytes=tamper?Buffer.concat([item.bytes,Buffer.from(' ')]):item.bytes;
    res.writeHead(200,{'content-type':'application/json','cache-control':'no-store','x-fixture-settled':String(item.settled)});
    res.end(bytes);
  });
  return {server, settle(id){if(!items.has(id))return false;items.get(id).settled=true;return true;},
    loseNextAck(){loseAck=true;}, unavailable(value){unavailable=value;}, tamper(value){tamper=value;},
    stats(){return {items:items.size,submissions};}, bytes(id){return items.has(id)?Buffer.from(items.get(id).bytes):null;}};
}

async function createPipeline({variant='extension', privacyMinimum=2, enabled=true}={}) {
  if(!Number.isSafeInteger(privacyMinimum)||privacyMinimum<2)throw Error('INVALID_FIXTURE_PRIVACY_MINIMUM');
  let clock=1000;
  const now=()=>clock;
  const ballotId='beta007-public-ballot';
  const closesAt=11000;
  const signer=generateKeyPairSync('ed25519');
  const auth=createAmokOnboarding({now,audience:'idempotent-beta007-fixture'});
  const walletServer=createWalletBetaServer({engine:auth});
  const storage=storageFixture(signer.publicKey);
  let walletBase,storageBase;
  try { walletBase=await listen(walletServer);storageBase=await listen(storage.server); }
  catch(e){await closeServer(walletServer);await closeServer(storage.server);throw e;}
  const clients=new WeakMap(), approvals=new WeakMap(), completion=new WeakMap(), acceptedAcks=new Set(), intents=new Map();
  const salt=randomBytes(32).toString('hex');
  const rules=structuredClone(defaultRules);rules.applets.voice.enabled=enabled;
  const installation={schema_version:'0.1.0',mode:'selected',selected:['voice']};
  let publication, confirmed=false, privatelyReconciled=false;
  const request=async (route,body,session,origin=walletBase)=>{
    const headers={'content-type':'application/json',origin};
    if(session)headers.authorization='Bearer '+session;
    const r=await fetch(walletBase+route,{method:'POST',headers,body:json(body),redirect:'error',signal:AbortSignal.timeout(2000)});
    return r.json();
  };
  function validClient(c){
    const s=clients.get(c);
    if(!s||!s.panel.snapshot().active||!s.session)return null;
    const v=auth.status(s.session);
    return v.ok&&v.amok_held?s:null;
  }
  function verified(e,operation){
    const a=approvals.get(e), s=a&&validClient(a.client);
    if(!s||!a.consent||a.session!==s.session||!a.executing||!same(a.operation,operation))return null;
    // This private adapter is an explicitly SYNTHETIC proof verifier. No client flags accepted.
    return {credential_valid:true,zk_proof_verified:true,subject:s.wallet,expires_at:s.expires,
      consent_active:true,action_permitted:true,operation_id:operation.id,action:operation.action,
      scope:operation.scope,mode:operation.mode,nullifier:hash(salt+s.wallet+ballotId)};
  }
  const ops=createBetaOperations({registry:rules,installation,now,verify:verified,
    verifyCompletion:(proof,ack)=>completion.get(proof)?.has(ack)===true});
  const ballot=createVoiceBallot({ballotId,opensAt:0,closesAt,quorum:2,approvalBps:5001,now,
    verifyVote:(proof,query)=>{
      const a=approvals.get(proof),v=a&&verified(proof,a.operation);
      return v&&a.choice===query.choice&&query.ballotId===ballotId?
        {...v,vote_permitted:true,ballotId,choice:query.choice}:null;
    }});
  function newClient(){
    const c=Object.freeze({}),keys=generateKeyPairSync('ed25519');
    clients.set(c,{keys,wallet:publicKeyHex(keys.publicKey),panel:loadPanel(variant,now),session:null});
    return c;
  }
  const panel=c=>clients.get(c).panel;
  async function authenticate(c,{wrongSigner=false,origin=walletBase}={}){
    const s=clients.get(c);
    const challenge=await request('/api/challenge',{wallet:s.wallet},null,origin);
    if(!challenge.ok)return challenge;
    const key=wrongSigner?generateKeyPairSync('ed25519').privateKey:s.keys.privateKey;
    const sig=sign(null,Buffer.from(challenge.message),key).toString('hex');
    const result=await request('/api/authenticate',{challenge_id:challenge.challenge_id,signature:sig},null,origin);
    if(result.ok){if(s.session)auth.logout(s.session);s.prepared=null;s.session=result.session;s.expires=result.expires_at;}
    // Return no private session bearer to the simulated extension UI.
    return {ok:result.ok,reason:result.reason,amok_held:result.amok_held};
  }
  const enroll=(c,consent)=>request('/api/enroll',{consent},clients.get(c).session);
  function disconnect(c){const s=clients.get(c);s.panel.end();if(s.session)auth.logout(s.session);s.session=null;s.prepared=null;}
  function prepare(c,{choice='yes',consent=false,id=randomUUID(),scope=ballotId,action='voice.vote',mode='transaction'}={}){
    const s=validClient(c);
    if(!s)return deny('SESSION_OR_AMOK_REQUIRED');
    if(consent!==true)return deny('CONSENT_REQUIRED');
    if(!validChoice(choice)||scope!==ballotId||action!=='voice.vote'||mode!=='transaction')return deny('SCOPE_MISMATCH');
    if(now()>=closesAt)return deny('BALLOT_CLOSED');
    if(!s.panel.select('voice','vote')||s.panel.review()!=='AUTHORIZATION_REQUIRED')return deny('PANEL_REFUSED');
    const token=Object.freeze({});
    approvals.set(token,{client:c,session:s.session,consent,choice,operation:Object.freeze({id,action,mode,scope}),executing:false,used:false});
    s.prepared=token;
    return {accepted:true,token};
  }
  function execute(c,token,override={}){
    const a=approvals.get(token),s=validClient(c);
    if(!s||!a||a.client!==c||a.session!==s.session||!a.consent)return deny('AUTHORIZATION_REQUIRED');
    if(!same({...a.operation,...override},a.operation))return deny('SCOPE_MISMATCH');
    if(now()>=closesAt)return deny('BALLOT_CLOSED');
    const intent=json([s.wallet,a.choice,a.operation]);
    if(intents.has(a.operation.id)&&intents.get(a.operation.id)!==intent)return deny('REQUEST_CONFLICT');
    if(!a.used){
      if(s.prepared!==token||s.panel.execute(true)!=='RECONCILIATION_PENDING')return deny('PANEL_REFUSED');
      s.prepared=null;
    }
    a.executing=true;
    try {
      const result=ops.submit(a.operation,token);
      if(!result.accepted){a.consent=false;return result;}
      a.used=true;intents.set(a.operation.id,intent);
      if(!result.duplicate){
        const vote=ballot.cast(a.choice,token);
        if(!vote.accepted)throw Error('FIXTURE_INVARIANT_VOTE_REJECTED');
        acceptedAcks.add(result.acknowledgment);
      }
      return result;
    } finally { a.executing=false; }
  }
  // A separate step, never called by the user or applet. Only approved aggregate
  // fields, no user ID, vote receipt, session, proof, signature or raw vote.
  async function publish(){
    const outcome=ballot.finalize();
    if(outcome.status==='OPEN')return deny('BALLOT_OPEN');
    if(outcome.total<privacyMinimum)return deny('AGGREGATE_SUPPRESSED');
    if(!publication)publication=publisherEnvelope({routine:'BETA TEST ROUTINE 007',sandbox:true,
      kind:'aggregate-ballot-resolution',ballot:ballotId,...outcome},signer);
    try {
      const r=await fetch(storageBase+'/bundler/fixture/items',{method:'POST',headers:{'content-type':'application/json'},body:publication.bytes,redirect:'error',signal:AbortSignal.timeout(2000)});
      if(!r.ok)return deny('STORAGE_UNAVAILABLE');
      const receipt=await r.json();
      if(receipt.id!==publication.id||receipt.sandbox!==true||typeof receipt.duplicate!=='boolean')return deny('RECEIPT_MISMATCH');
      return {accepted:true,id:publication.id,duplicate:receipt.duplicate,settled:confirmed};
    } catch {return deny('SUBMISSION_UNCERTAIN');}
  }
  async function verifyAndReconcile(){
    if(!publication)return deny('NO_PUBLICATION');
    try {
      const r=await fetch(storageBase+'/fixture/items/'+publication.id,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(2000)});
      if(!r.ok)return deny('RETRIEVAL_UNAVAILABLE');
      if(r.headers.get('content-type')!=='application/json')return deny('INTEGRITY_MISMATCH');
      const body=Buffer.from(await r.arrayBuffer());
      if(hash(body)!==publication.digest||!validEnvelope(body,signer.publicKey,publication.id))return deny('INTEGRITY_MISMATCH');
      if(r.headers.get('x-fixture-settled')!=='true')return deny('SETTLEMENT_PENDING');
      const proof=Object.freeze({});completion.set(proof,new Set(acceptedAcks));
      for(const ack of acceptedAcks){if(!ops.reconcile(ack,proof).accepted)throw Error('RECONCILIATION_REFUSED');}
      const duplicate=confirmed;confirmed=true;
      return {accepted:true,duplicate,reconciliation:'complete',digest:publication.digest};
    } catch{return deny('VERIFICATION_UNAVAILABLE');}
  }
  // A suppressed outcome is terminal locally, not a successful permanent write.
  // Do not strand accepted operations simply because public disclosure is inappropriate.
  function reconcileSuppressed(){
    const outcome=ballot.finalize();
    if(outcome.status==='OPEN'||outcome.total>=privacyMinimum||publication)return deny('NOT_SUPPRESSED');
    const proof=Object.freeze({});completion.set(proof,new Set(acceptedAcks));
    for(const ack of acceptedAcks){if(!ops.reconcile(ack,proof).accepted)return deny('RECONCILIATION_REFUSED');}
    const duplicate=privatelyReconciled;privatelyReconciled=true;
    return {accepted:true,duplicate,reconciliation:'complete',publication:'suppressed-local-only'};
  }
  return {newClient,panel,authenticate,enroll,disconnect,prepare,execute,publish,verifyAndReconcile,reconcileSuppressed,
    advance:ms=>{clock+=ms;},closeBallot:()=>{clock=Math.max(clock,closesAt);},storage,
    storageBase,ballotId,authStats:()=>auth.summary(),summary:()=>({sandbox:true,
      accepted:acceptedAcks.size,completed:ops.publicSummary().completed,storage_items:storage.stats().items,
      live_token_transactions:0,permanent_publications:0}),
    suspend:()=>ops.suspend(),resume:()=>ops.resume(),
    forgedCompletion:(ack,proof)=>ops.reconcile(ack,proof),
    revokeConsent:token=>{const a=approvals.get(token);if(a)a.consent=false;},
    close:async()=>{await closeServer(walletServer);await closeServer(storage.server);}};
}
module.exports={createPipeline};

'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../public/connect.js'),'utf8');
const A='A'.repeat(44),B='B'.repeat(44);
const key=a=>({toBase58:()=>a});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function harness({phantom,standardWallet,hash='',eligible=true}={}){
  class Element{
    constructor(){this.children=[];this.value='';this.hidden=true;this.textContent='';this.disabled=false;}
    append(e){this.children.push(e);if(!this.value)this.value=e.value;} replaceChildren(){this.children=[];this.value='';}
    querySelectorAll(){return this.children;} focus(){}
  }
  const nodes=Object.fromEntries(['result','wallet-providers','phantom','solflare','wallet','eligibility','gateway','logout','accounts','sign-selected'].map(x=>[x,new Element()]));
  const events=new Map(),calls=[],timers=[];
  const window={phantom:phantom?{solana:phantom}:undefined,addEventListener:(n,f)=>events.set(n,f),
    dispatchEvent(e){if(e.type==='wallet-standard:app-ready'&&standardWallet)e.detail.register(standardWallet);}
  };
  const responses={
    'browser/pair/create':()=>({id:'pair',key:'key'}),
    challenge:()=>({message:'test identity challenge'}),
    authenticate:b=>({wallet:b.wallet}),
    'browser/pair/claim':b=>({wallet:b.wallet,token:'session',expires:Date.now()+300000}),
    'browser/status':()=>({amok_verified:true,amok_eligible:eligible}),
    'browser/gateway':()=>({gateway:{http:200},archive:{http:200}}),
    'browser/logout':()=>({}),
    'browser/pair/cancel':()=>({})
  };
  const document={getElementById:id=>nodes[id],createElement:()=>new Element()};
  const context={window,document,location:{hash,pathname:'/connect/',search:'?test=1'},history:{replaceState(){}},
    URLSearchParams,TextEncoder,Uint8Array,ArrayBuffer,AbortSignal,Date,CustomEvent:class{constructor(type,opts){this.type=type;this.detail=opts.detail;}},
    setTimeout(){},setInterval(fn){timers.push(fn);},fetch:async(url,opts)=>{
      const route=url.replace(/^api\//,'');const body=JSON.parse(opts.body);calls.push({route,body,headers:opts.headers});
      const fn=responses[route];assert.ok(fn,route);return {ok:true,status:200,json:async()=>({ok:true,...fn(body)})};
    }};
  vm.runInNewContext(source,context);
  return {nodes,calls,events,timers,responses};
}
function legacy(address=A){
  const listeners=new Map();
  const p={publicKey:key(address),disconnects:0,
    async connect(){return {publicKey:this.publicKey};},
    async signMessage(){return {signature:new Uint8Array(64),publicKey:this.publicKey};},
    async disconnect(){this.disconnects++;},
    on(event,fn){listeners.set(event,fn);},off(event,fn){if(listeners.get(event)===fn)listeners.delete(event);},
    select(a){this.publicKey=key(a);listeners.get('accountChanged')?.(this.publicKey);}
  };return p;
}
const routes=h=>h.calls.map(c=>c.route);
test('missing provider reports availability without any API request',async()=>{
  const h=harness();await h.nodes.phantom.onclick();assert.match(h.nodes.result.textContent,/WALLET_PROVIDER_UNAVAILABLE/);assert.deepEqual(routes(h),[]);
});
test('failed signature reports safe provider code and cancels pair before authenticate',async()=>{
  const p=legacy();p.signMessage=async()=>{throw Object.assign(Error('sensitive provider details'),{code:-32603});};
  const h=harness({phantom:p});await h.nodes.phantom.onclick();assert.match(h.nodes.result.textContent,/Wallet signature.*-32603/);
  assert.doesNotMatch(h.nodes.result.textContent,/sensitive/);assert.deepEqual(routes(h),['browser/pair/create','challenge','browser/pair/cancel']);
  assert.equal(p.disconnects,1);assert.equal(h.nodes.phantom.disabled,false);
});
test('logout revokes session, disconnects provider and permits fresh connection',async()=>{
  const p=legacy(),h=harness({phantom:p});await h.nodes.phantom.onclick();assert.equal(h.nodes.result.textContent,'Signed in.');
  assert.equal(h.nodes.wallet.textContent,A);await h.nodes.logout.onclick();assert.equal(routes(h).at(-1),'browser/logout');assert.equal(p.disconnects,1);
  p.select(B);await h.nodes.phantom.onclick();assert.equal(h.nodes.wallet.textContent,B);assert.equal(h.calls.filter(c=>c.route==='authenticate').length,2);
});
test('changed account revokes authenticated session and requires explicit fresh sign-in',async()=>{
  const p=legacy(),h=harness({phantom:p});await h.nodes.phantom.onclick();p.select(B);await tick();
  assert.equal(routes(h).at(-1),'browser/logout');assert.equal(h.nodes.wallet.hidden,true);assert.match(h.nodes.result.textContent,/account changed/);
  assert.equal(h.nodes.phantom.disabled,false);assert.equal(h.calls.filter(c=>c.route==='authenticate').length,1);
});
test('account changes during signing cancel the attempt and never authenticate stale account',async()=>{
  const p=legacy();let resolve;p.signMessage=()=>new Promise(r=>resolve=r);
  const h=harness({phantom:p}),pending=h.nodes.phantom.onclick();await tick();p.select(B);await tick();
  resolve({signature:new Uint8Array(64),publicKey:key(A)});await pending;assert.ok(routes(h).includes('browser/pair/cancel'));assert.ok(!routes(h).includes('authenticate'));
});
test('negative AMOK result does not reach gateway',async()=>{
  const h=harness({phantom:legacy(),eligible:false});await h.nodes.phantom.onclick();
  assert.match(h.nodes.eligibility.textContent,/not held/);assert.ok(!routes(h).includes('browser/gateway'));
});
function standardWallet(){
  const wallet={name:'Example wallet',chains:['solana:mainnet'],accounts:[A,B].map(address=>({address,chains:['solana:mainnet'],features:['solana:signMessage']})),features:{}};
  wallet.features['standard:connect']={connect:async()=>({accounts:wallet.accounts})};
  wallet.features['standard:disconnect']={disconnect:async()=>{}};
  wallet.features['standard:events']={on:()=>()=>{}};
  wallet.features['solana:signMessage']={signMessage:async({account,message})=>{wallet.signed=account.address;return [{signature:new Uint8Array(64),signedMessage:message}];}};
  return wallet;
}
test('Wallet Standard discovers compatible provider and requires explicit choice among multiple accounts',async()=>{
  const wallet=standardWallet(),h=harness({standardWallet:wallet});assert.equal(h.nodes['wallet-providers'].children.length,1);
  await h.nodes['wallet-providers'].children[0].onclick();assert.equal(h.nodes.accounts.children.length,2);assert.deepEqual(routes(h),[]);
  h.nodes.accounts.value=B;h.nodes['sign-selected'].onclick();await tick();
  assert.equal(wallet.signed,B);assert.equal(h.nodes.wallet.textContent,B);assert.equal(h.nodes.result.textContent,'Signed in.');
});
test('Wallet Standard refuses a changed signed message and cancels the pair',async()=>{
  const wallet=standardWallet();wallet.accounts=[wallet.accounts[0]];wallet.features['solana:signMessage'].signMessage=async()=>[{signature:new Uint8Array(64),signedMessage:new Uint8Array([0])}];
  const h=harness({standardWallet:wallet});await h.nodes['wallet-providers'].children[0].onclick();assert.match(h.nodes.result.textContent,/SIGNED_MESSAGE_MISMATCH/);
  assert.ok(routes(h).includes('browser/pair/cancel'));assert.ok(!routes(h).includes('authenticate'));
});
test('unavailable Arweave-only provider never offered as a Solana sign-in method',()=>{
  const wallet=standardWallet();wallet.chains=['arweave:mainnet'];const h=harness({standardWallet:wallet});
  assert.equal(h.nodes['wallet-providers'].children.length,0);
});

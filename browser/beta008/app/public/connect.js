'use strict';
// Browser-only wallet lifecycle. Never request transactions or private keys.
const by=id=>document.getElementById(id),result=by('result'),providers=by('wallet-providers');
const params=new URLSearchParams(location.hash.slice(1)),extensionId=params.get('pair'),fromExtension=params.has('pair'),preferred=params.get('wallet');
if(location.hash)history.replaceState(null,'',location.pathname+location.search);
const validExtension=fromExtension&&/^[a-f0-9]{64}$/.test(extensionId||'');
const mainnet='solana:mainnet';
let active=null,cleaning=false;
const discovered=new Set();
const error=(code)=>Object.assign(new Error(code),{safeCode:code});
const address=p=>p?.toBase58?.()||p?.toString?.()||'';
const validAddress=a=>typeof a==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a);
const isBytes=v=>ArrayBuffer.isView(v)&&v.BYTES_PER_ELEMENT===1;
const sameBytes=(a,b)=>isBytes(a)&&isBytes(b)&&a.length===b.length&&a.every((x,i)=>x===b[i]);
const boundedCode=e=>typeof e?.code==='number'||typeof e?.code==='string'?(/^-?\d{1,6}$/.test(String(e.code))?String(e.code):''):'';
function describe(stage,e){
  if(e?.safeCode)return stage+': '+e.safeCode+'.';
  const code=boundedCode(e);
  if(code==='4001')return stage+': request declined. You can reconnect.';
  return stage+': wallet or browser operation failed'+(code?' (code '+code+')':' (no error code provided)')+'. Try another connection method or reconnect.';
}
function show(text){result.textContent=text;}
function display(id,text){by(id).textContent=text;by(id).hidden=false;}
function buttons(){const disabled=!!active||cleaning||(fromExtension&&!validExtension);
  by('phantom').disabled=disabled;by('solflare').disabled=disabled;
  for(const button of providers.querySelectorAll('button'))button.disabled=disabled;
}
function clearView(){for(const id of ['wallet','eligibility','gateway','logout','accounts','sign-selected'])by(id).hidden=true;
  by('accounts').replaceChildren();by('wallet').textContent='';by('eligibility').textContent='';by('gateway').textContent='';
}
async function api(path,body={},token){
  const headers={'Content-Type':'application/json'};if(token)headers.Authorization='Bearer '+token;
  let r;try{r=await fetch('api/'+path,{method:'POST',headers,body:JSON.stringify(body),credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});}catch(e){throw error(e?.name==='TimeoutError'||e?.name==='AbortError'?'API_TIMEOUT':'API_NETWORK_ERROR');}
  let d;try{d=await r.json();}catch{throw error('HTTP_'+r.status+'_NON_JSON');}
  if(!r.ok||d?.ok!==true)throw error(typeof d?.reason==='string'&&/^[A-Z0-9_]{1,80}$/.test(d.reason)?d.reason:'HTTP_'+r.status);
  return d;
}
function legacy(type){
  const p=type==='phantom'?window.phantom?.solana:window.solflare;
  if(!p||typeof p.connect!=='function'||typeof p.signMessage!=='function')throw error('WALLET_PROVIDER_UNAVAILABLE');
  return {
    async connect(){const c=await p.connect();return [{address:address(c?.publicKey||p.publicKey)}];},
    async sign(account,message){
      if(address(p.publicKey)!==account.address)throw error('ACCOUNT_CHANGED');
      const signed=await p.signMessage(message,'utf8');
      if(address(p.publicKey)!==account.address || (signed?.publicKey&&address(signed.publicKey)!==account.address))throw error('ACCOUNT_CHANGED');
      return signed?.signature||signed;
    },
    subscribe(fn){
      const changed=key=>fn(key?[address(key)]:[]),disconnected=()=>fn([]);
      if(typeof p.on!=='function')return ()=>{};
      p.on('accountChanged',changed);p.on('disconnect',disconnected);
      return ()=>{const off=p.off||p.removeListener;if(typeof off==='function'){off.call(p,'accountChanged',changed);off.call(p,'disconnect',disconnected);}};
    },
    disconnect(){return typeof p.disconnect==='function'?p.disconnect():undefined;}
  };
}
function supports(w){
  try{return typeof w?.name==='string'&&w.chains.includes(mainnet)&&typeof w.features['standard:connect']?.connect==='function'&&typeof w.features['solana:signMessage']?.signMessage==='function'&&typeof w.features['standard:events']?.on==='function';}catch{return false;}
}
function standard(w){
  const accounts=xs=>(xs||[]).filter(a=>validAddress(a.address)&&a.chains?.includes(mainnet)&&a.features?.includes('solana:signMessage'));
  return {
    async connect(){const c=await w.features['standard:connect'].connect();return accounts(c.accounts);},
    async sign(account,message){
      if(!accounts(w.accounts).some(a=>a.address===account.address))throw error('ACCOUNT_CHANGED');
      const outputs=await w.features['solana:signMessage'].signMessage({account,message});
      const signed=outputs?.[0];if(!signed||!sameBytes(signed.signedMessage,message))throw error('SIGNED_MESSAGE_MISMATCH');
      if(!accounts(w.accounts).some(a=>a.address===account.address))throw error('ACCOUNT_CHANGED');
      return signed.signature;
    },
    subscribe(fn){return w.features['standard:events'].on('change',event=>{if(event.accounts!==undefined)fn(accounts(event.accounts).map(a=>a.address));});},
    disconnect(){return w.features['standard:disconnect']?.disconnect?.();}
  };
}
function renderProviders(){
  providers.replaceChildren();
  for(const wallet of discovered){if(!supports(wallet))continue;const b=document.createElement('button');b.type='button';b.textContent='Connect '+wallet.name.slice(0,64)+' (Wallet Standard)';b.onclick=()=>begin(()=>standard(wallet));providers.append(b);}
  buttons();
}
const register=(...wallets)=>{
  const added=wallets.filter(w=>supports(w)&&!discovered.has(w));
  for(const w of added)discovered.add(w);renderProviders();
  return ()=>{for(const w of added)discovered.delete(w);renderProviders();};
};
const registry=Object.freeze({register});
window.addEventListener('wallet-standard:register-wallet',e=>{if(typeof e.detail==='function'){try{e.detail(registry);}catch{/* unsupported provider */}}});
window.dispatchEvent(new CustomEvent('wallet-standard:app-ready',{detail:registry}));
function ensure(a){if(active!==a)throw error('CONNECTION_CANCELLED');}
async function end(a,message,disconnect=true){
  if(!a||active!==a)return;
  active=null;cleaning=true;clearView();buttons();
  try{a.unsubscribe?.();}catch{}
  show(message);
  let logoutOK=true;
  if(a.session){try{await api('browser/logout',{},a.session.token);}catch{logoutOK=false;}a.session=null;}
  if(a.pair){try{await api('browser/pair/cancel',{id:a.pair.id,key:a.pair.key});}catch{}a.pair=null;}
  let disconnected=true;
  if(disconnect){try{await Promise.race([Promise.resolve().then(()=>a.adapter?.disconnect()),new Promise((_,reject)=>setTimeout(()=>reject(error('DISCONNECT_TIMEOUT')),3000))]);}catch{disconnected=false;}}
  cleaning=false;buttons();
  if(!logoutOK||!disconnected)show(message+(!logoutOK?' Server session will expire automatically.':'')+(!disconnected?' Wallet did not confirm disconnect; use its account menu.':''));
}
async function begin(makeAdapter){
  if(active||cleaning||(fromExtension&&!validExtension))return;
  const a={stage:'Wallet connection',pair:null,session:null,account:null};active=a;buttons();
  try{
    a.adapter=makeAdapter();show('Approve the wallet connection in your wallet.');
    const accounts=await a.adapter.connect();ensure(a);
    a.accounts=accounts.filter(x=>validAddress(x.address));if(!a.accounts.length)throw error('NO_COMPATIBLE_SOLANA_ACCOUNT');
    a.unsubscribe=a.adapter.subscribe(addresses=>{
      if(active===a&&(!addresses.length||(a.account&&!addresses.includes(a.account.address)))){
        void end(a,'Wallet account changed or disconnected. Connect again to authenticate the selected wallet.',false);
      }else if(active===a&&!a.account){void end(a,'Wallet accounts changed. Connect again to choose the current account.',false);}
    });
    if(a.accounts.length>1){
      for(const account of a.accounts){const option=document.createElement('option');option.value=account.address;option.textContent=account.address;by('accounts').append(option);}
      by('accounts').hidden=false;by('sign-selected').hidden=false;by('logout').hidden=false;show('Choose the Solana account to authenticate. No signature requested yet.');return;
    }
    await signIn(a,a.accounts[0]);
  }catch(e){if(active===a)await end(a,describe(a.stage,e));}
}
async function signIn(a,account){
  if(active!==a||a.account||!account)return;
  a.account=account;by('accounts').hidden=true;by('sign-selected').hidden=true;
  const wallet=account.address;display('wallet',wallet);
  try{
    a.stage='Connection request';
    if(!fromExtension){
      const pair=await api('browser/pair/create');
      if(active!==a){try{await api('browser/pair/cancel',{id:pair.id,key:pair.key});}catch{}return;}
      a.pair=pair;
    }
    const id=fromExtension?extensionId:a.pair.id,key=fromExtension?undefined:a.pair.key;
    a.stage='Identity challenge';const c=await api('challenge',{id,wallet,key});ensure(a);
    a.stage='Wallet signature';show('Read and approve the identity-only signature for the displayed address.');
    const bytes=await a.adapter.sign(account,new TextEncoder().encode(c.message));ensure(a);
    if(!isBytes(bytes)||bytes.length!==64)throw error('INVALID_WALLET_SIGNATURE');
    const signature=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
    a.stage='Signature verification';const verified=await api('authenticate',{id,wallet,signature,key});ensure(a);
    if(verified.wallet!==wallet)throw error('VERIFIED_WALLET_MISMATCH');
    if(fromExtension){show('Wallet ownership verified. Return to the extension and confirm this address.');return;}
    a.stage='Session claim';const s=await api('browser/pair/claim',{id,key,wallet});
    if(active!==a){try{await api('browser/logout',{},s.token);}catch{}return;}
    a.pair=null;a.session=s;by('logout').hidden=false;
    a.stage='AMOK verification';show('Wallet authenticated. Checking AMOK…');
    const r=await api('browser/status',{},s.token);ensure(a);
    if(r.amok_verified&&r.amok_eligible){
      show('Signed in.');display('eligibility','AMOK credential verified. Applet permissions remain separate.');
      if(r.registry){
        display('eligibility','AMOK verified. Database registration: '+(r.registry.recorded?'confirmed':'not recorded')+'. Account: '+(r.registry.account_status||'unknown')+'. TOKE permission: '+(r.registry.permission_status||'none')+'.');
        return;
      }
      try{const g=await api('browser/gateway',{},s.token);if(active===a)display('gateway','Private AR.IO Core: HTTP '+(g.gateway.http??'unreachable')+' | IDEMPOTENT: HTTP '+(g.archive.http??'unreachable'));}catch{if(active===a)display('gateway','Gateway check unavailable.');}
    }else if(r.amok_verified){show('Wallet authenticated.');display('eligibility','AMOK credential not held. Enrollment required; initial token distribution is not enabled.');}
    else{show('Wallet authenticated.');display('eligibility','AMOK could not be verified. Platform access denied.');}
  }catch(e){if(active===a)await end(a,describe(a.stage,e));}
}
by('phantom').onclick=()=>begin(()=>legacy('phantom'));
by('solflare').onclick=()=>begin(()=>legacy('solflare'));
by('sign-selected').onclick=()=>{if(active)void signIn(active,active.accounts.find(x=>x.address===by('accounts').value));};
by('logout').onclick=()=>end(active,'Disconnected. Choose a wallet to sign in again.');
if(fromExtension&&!validExtension)show('Invalid extension connection request. Return to the extension and reconnect.');
else if(fromExtension)show('Connection request received. Select your wallet.');
else if(preferred==='phantom'||preferred==='solflare'){show('Select Connect '+(preferred==='phantom'?'Phantom':'Solflare')+' to sign in.');by(preferred).focus();}
buttons();
setInterval(()=>{if(active?.session&&active.session.expires<=Date.now())void end(active,'Session expired. Connect again.');},1000);

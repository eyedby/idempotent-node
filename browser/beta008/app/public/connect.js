'use strict';
const by=id=>document.getElementById(id),status=by('result');
const params=new URLSearchParams(location.hash.slice(1)),extensionId=params.get('pair'),fromExtension=params.has('pair'),preferred=params.get('wallet');
if(location.hash)history.replaceState(null,'',location.pathname);
const validExtension=fromExtension&&/^[a-f0-9]{64}$/.test(extensionId||'');
let browserPair=null,session=null;
const api=async(path,body={},token)=>{const headers={'Content-Type':'application/json'};if(token)headers.Authorization='Bearer '+token;const r=await fetch('api/'+path,{method:'POST',headers,body:JSON.stringify(body),credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});const d=await r.json();if(!r.ok||d.ok!==true)throw Error(d.reason||'Request refused');return d;};
function buttons(disabled){by('phantom').disabled=disabled;by('solflare').disabled=disabled;}
function show(text){status.textContent=text;}
function display(id,text){by(id).textContent=text;by(id).hidden=false;}
function clearSession(){session=null;for(const id of ['wallet','eligibility','gateway','logout'])by(id).hidden=true;buttons(false);}
async function logout(){const s=session;clearSession();show('Disconnected. Choose a wallet to sign in again.');if(s)try{await api('browser/logout',{},s.token);}catch{show('Disconnected locally. Server session expires automatically.');}}
async function connect(walletType){
 if((fromExtension&&!validExtension)||session)return;const p=walletType==='phantom'?window.phantom?.solana:window.solflare;
 if(!p||typeof p.connect!=='function'||typeof p.signMessage!=='function'){show('Wallet provider unavailable. Install or unlock the selected wallet, then try again.');return;}
 buttons(true);try{
  show('Approve the wallet connection in your wallet.');const connection=await p.connect();const publicKey=connection?.publicKey||p.publicKey;const wallet=publicKey?.toBase58?.()||publicKey?.toString?.();if(!wallet)throw Error('NO_PUBLIC_KEY');
  if(!fromExtension)browserPair=await api('browser/pair/create');
  const id=fromExtension?extensionId:browserPair.id,key=fromExtension?undefined:browserPair.key;
  const c=await api('challenge',{id,wallet,key});show('Read and approve the identity-only signature in your wallet.');
  const signed=await p.signMessage(new TextEncoder().encode(c.message),'utf8');const bytes=signed?.signature||signed;if(!(bytes instanceof Uint8Array)||bytes.length!==64)throw Error('INVALID_WALLET_SIGNATURE');
  const signature=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
  const verified=await api('authenticate',{id,wallet,signature,key});display('wallet',verified.wallet);
  if(fromExtension){show('Wallet ownership verified. Return to the extension and confirm this address.');return;}
  const s=await api('browser/pair/claim',{id,key,wallet});browserPair=null;session=s;by('logout').hidden=false;
  show('Wallet authenticated. Checking AMOK…');
  const r=await api('browser/status',{},s.token);if(session!==s)return;
  if(r.amok_verified&&r.amok_eligible){
   show('Signed in.');display('eligibility','AMOK credential verified. Applet permissions remain separate.');
   try{const g=await api('browser/gateway',{},s.token);if(session===s)display('gateway','Private AR.IO Core: HTTP '+(g.gateway.http??'unreachable')+' | IDEMPOTENT: HTTP '+(g.archive.http??'unreachable'));}catch{if(session===s)display('gateway','Gateway check unavailable.');}
  }else if(r.amok_verified){show('Wallet authenticated.');display('eligibility','AMOK credential not held. Enrollment required; initial token distribution is not enabled.');}
  else{show('Wallet authenticated.');display('eligibility','AMOK could not be verified. Platform access denied.');}
 }catch(e){if(browserPair){const b=browserPair;browserPair=null;try{await api('browser/pair/cancel',{id:b.id,key:b.key});}catch{}}show('Connection not completed: '+String(e.message||e).slice(0,160));if(!session)buttons(false);}
}
by('phantom').onclick=()=>connect('phantom');by('solflare').onclick=()=>connect('solflare');by('logout').onclick=logout;
if(fromExtension&&!validExtension){buttons(true);show('Invalid extension connection request. Return to the extension and reconnect.');}
else if(fromExtension)show('Connection request received. Select your wallet.');
else if(preferred==='phantom'||preferred==='solflare'){const name=preferred==='phantom'?'Phantom':'Solflare';show('Select Connect '+name+' to sign in.');by(preferred).focus();}
setInterval(()=>{if(session&&session.expires<=Date.now()){clearSession();show('Session expired. Connect again.');}},1000);

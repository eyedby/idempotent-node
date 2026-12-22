
'use strict';
const POLICY = Object.freeze({
  voice: {name:'My Voice', desc:'Governance participation and arbitration.', ops:{vote:{name:'Cast a ballot',limit:3,cost:1,unit:'ballot credits',reconcile:true}, arbitration:{name:'Submit arbitration request',limit:2,cost:1,unit:'requests',reconcile:true}}},
  consent:{name:'My Consent',desc:'Review and authorize scoped disclosures.',ops:{grant:{name:'Grant limited consent',limit:5,cost:1,unit:'authorizations'},revoke:{name:'Withdraw consent',limit:5,cost:1,unit:'authorizations'}}},
  meter:{name:'My Meter',desc:'Local monitoring and diagnostic permissions.',ops:{report:{name:'Prepare aggregate report',limit:5,cost:1,unit:'reports'}}},
  licenses:{name:'My Licenses',desc:'Defined creative usage rights.',ops:{license:{name:'Accept license terms',limit:3,cost:1,unit:'licenses',reconcile:true}}},
  opportunity:{name:'My Opportunity',desc:'Participate in negotiated commercial offers.',ops:{offer:{name:'Submit commercial offer',limit:5,cost:1,unit:'offers',reconcile:true},purchase:{name:'Accept offer',limit:100,cost:25,unit:'simulated TOKE',reconcile:true}}},
  perks:{name:'PERKS',desc:'Funded rewards and authorized expenditures.',ops:{reward:{name:'Claim eligible reward',limit:1,cost:1,unit:'claims',reconcile:true},gift:{name:'Gift to verified recipient',limit:100,cost:20,unit:'simulated TOKE',reconcile:true},fund:{name:'Contribute to project',limit:100,cost:50,unit:'simulated TOKE',reconcile:true}}},
  creative:{name:'4DNFT',desc:'Creative licensing and tokenization simulation.',ops:{create:{name:'Prepare creative record',limit:3,cost:1,unit:'records',reconcile:true}}}
});
Object.values(POLICY).forEach(a=>{Object.values(a.ops).forEach(Object.freeze);Object.freeze(a.ops);Object.freeze(a)});
function makeEngine(now=Date.now){
  let session=null, seq=0, selection=null, prepared=null, suspended=false, meter=true, used={}, recent=[], cooldown=0, pending=0, completed=0;
  let counters={attempts:0,accepted:0,refused:0};
  const count=key=>{if(meter)counters[key]++};
  const end=()=>{session=null;prepared=null;selection=null;recent=[]};
  function check(){if(session && session.expiry<=now())end();return !!session}
  function connect(){if(suspended)return 'SECURITY_SUSPENDED';if(check())return 'READY';session={id:++seq,expiry:now()+300000};prepared=null;return 'READY'}
  function select(a,o){prepared=null;if(!Object.prototype.hasOwnProperty.call(POLICY,a)||!Object.prototype.hasOwnProperty.call(POLICY[a].ops,o)){selection=null;return false}selection={a,o};return true}
  function rule(){if(!selection)return null;const p=POLICY[selection.a].ops[selection.o],key=selection.a+':'+selection.o;return {...p,key,remaining:p.limit-(used[key]||0)}}
  function state(){if(suspended)return 'SECURITY_SUSPENDED';if(!check())return 'SESSION_REQUIRED';if(now()<cooldown)return 'THROTTLED';const r=rule();if(!r)return 'SELECT_FUNCTION';if(r.remaining<r.cost)return 'THRESHOLD_REACHED';return r.remaining<=2*r.cost?'LIMIT_APPROACHING':'READY'}
  const allowed=s=>s==='READY'||s==='LIMIT_APPROACHING';
  function review(){const s=state();if(!allowed(s))return s;prepared={id:session.id,key:rule().key};return 'AUTHORIZATION_REQUIRED'}
  function execute(consent){
    count('attempts');const deny=s=>{count('refused');return s};
    const s=state();if(!allowed(s))return deny(s);
    recent=recent.filter(t=>now()-t<4000);recent.push(now());
    if(recent.length>3){cooldown=now()+10000;prepared=null;return deny('THROTTLED')}
    if(!prepared||prepared.id!==session.id||prepared.key!==rule().key||consent!==true)return deny('AUTHORIZATION_REQUIRED');
    const r=rule();prepared=null;used[r.key]=(used[r.key]||0)+r.cost;count('accepted');if(r.reconcile)pending++;
    return r.reconcile?'RECONCILIATION_PENDING':'COMPLETE';
  }
  function reconcile(){if(!check()||pending===0)return 'NO_RECONCILIATION';pending--;completed++;return 'COMPLETE'}
  return {connect,end,select,rule,state,review,execute,reconcile, cancel:()=>{prepared=null},expire:()=>{end()},suspend:()=>{suspended=true;end()},resume:()=>{suspended=false},toggleMeter:()=>{meter=!meter},snapshot:()=>({active:check(),ttl:session?Math.max(0,session.expiry-now()):0,suspended,meter,counts:{...counters},pending,completed,prepared:!!prepared,scope:selection?.a||null})}
}
let e=makeEngine(), app='voice', op='vote', message='Connect to begin a private session.', tone='';
const $=id=>document.getElementById(id);
const human=s=>s.split('_').join(' ');
function tell(m,t=''){message=m;tone=t;render()}
function options(){const a=POLICY[app];$('applet-name').textContent=a.name;$('applet-description').textContent=a.desc;$('operation').replaceChildren(...Object.entries(a.ops).map(([key,r])=>{const el=document.createElement('option');el.value=key;el.textContent=r.name;return el}));$('operation').value=op;for(const b of $('nav').children)b.setAttribute('aria-current',String(b.dataset.app===app));e.select(app,op);$('consent').checked=false}
function choose(a){app=a;op=Object.keys(POLICY[a].ops)[0];options();tell('Function selected. Review its conditions before execution.')}
for(const [a,p] of Object.entries(POLICY)){const b=document.createElement('button');b.type='button';b.dataset.app=a;b.textContent=p.name;b.addEventListener('click',()=>choose(a));$('nav').append(b)}
function render(){
  let q=e.snapshot();if(q.active&&!q.scope){e.select(app,op);q=e.snapshot()}
  if(!e.rule())e.select(app,op);
  const r=e.rule();const s=e.state();
  $('session-status').textContent=q.active?'Connected':'Disconnected';$('ttl').textContent=q.active?'Expires in '+Math.ceil(q.ttl/1000)+' seconds':'No active authority';
  $('amok').textContent=q.active?'Verified':'Not verified';$('toggle').textContent=q.active?'Disconnect · ON':'Connect · OFF';$('toggle').setAttribute('aria-pressed',String(q.active));$('toggle').disabled=q.suspended;
  $('meter-status').textContent=q.meter?'On':'Off';$('meter').textContent=q.meter?'Turn meter off':'Turn meter on';$('meter').setAttribute('aria-pressed',String(q.meter));
  $('remaining').textContent=r.remaining+' / '+r.limit;$('cost').textContent='Cost: '+r.cost+' '+r.unit;$('progress').max=r.limit;$('progress').value=r.limit-r.remaining;$('rule-text').textContent=r.unit+' remaining · illustrative limit';
  $('conditions').textContent='Requires active session, scoped approval and sufficient allowance.'+(r.reconcile?' Produces a pending simulated reconciliation.':'');
  $('decision').textContent=human(q.prepared&&['READY','LIMIT_APPROACHING'].includes(s)?'AUTHORIZATION_REQUIRED':s);$('decision').className='status '+(s==='READY'?'':s==='SECURITY_SUSPENDED'||s==='SESSION_REQUIRED'?'bad':'warn');
  const ready=['READY','LIMIT_APPROACHING'].includes(s);$('prepare').disabled=!ready||q.prepared;$('approval').hidden=!q.prepared||!ready;$('cancel').hidden=!q.prepared;$('execute').disabled=!ready||!q.prepared||!$('consent').checked;
  $('reconcile').hidden=!(q.pending>0&&q.active);$('result').textContent=message;$('result').className='notice '+tone;
  for(const k of ['attempts','accepted','refused'])$(k).textContent=q.counts[k];
  $('pending').textContent=q.pending;$('completed').textContent=q.completed;$('security').textContent=q.suspended?'Suspended':s==='THROTTLED'?'Throttled':'Normal';$('scope').textContent=q.active?POLICY[app].name:'None';
  $('alert').textContent=s==='SESSION_REQUIRED'?'Private connection is off or expired.':s==='THRESHOLD_REACHED'?'User threshold reached for the selected function.':s==='LIMIT_APPROACHING'?'Selected function is approaching its allowance limit.':s==='THROTTLED'?'Speedy Gonzales: simulated execution throttled.':s==='SECURITY_SUSPENDED'?'New private sessions suspended.':q.pending?'Reconciliation pending.':'No active alarm.';
  $('alert').className='notice '+(s==='SECURITY_SUSPENDED'?'bad':['THRESHOLD_REACHED','LIMIT_APPROACHING','THROTTLED','SESSION_REQUIRED'].includes(s)?'warn':'')
}
$('toggle').onclick=()=>{if(e.snapshot().active){e.end();$('consent').checked=false;tell('Private session ended. Temporary authorization cleared.')}else{const s=e.connect();options();tell(s==='READY'?'Simulated AMOK verified. Select a function.':human(s),'')}};
$('operation').onchange=()=>{op=$('operation').value;e.select(app,op);$('consent').checked=false;tell('Function selected. Review authorization.')};
$('prepare').onclick=()=>{const s=e.review();$('consent').checked=false;tell(s==='AUTHORIZATION_REQUIRED'?'Review the selected function and confirm.':human(s),'')};
$('cancel').onclick=()=>{e.cancel();$('consent').checked=false;tell('Authorization cancelled.')};
$('consent').onchange=render;
$('execute').onclick=()=>{const s=e.execute($('consent').checked);$('consent').checked=false;tell(human(s),['COMPLETE','RECONCILIATION_PENDING'].includes(s)?'':'warn')};
$('reconcile').onclick=()=>tell(human(e.reconcile()));
$('meter').onclick=()=>{e.toggleMeter();render()};
$('burst').onclick=()=>{if(!e.snapshot().active){tell('Connect first to simulate rapid attempts.','warn');return}e.cancel();for(let i=0;i<4;i++)e.execute(false);tell('Rapid unauthorized attempts tested: '+human(e.state()),'warn')};
$('expire').onclick=()=>{e.expire();$('consent').checked=false;tell('Session expired. Reconnect to continue.','warn')};
$('outside').onclick=()=>{e.end();tell('Valid-key replay outside session: '+human(e.execute(true)),'warn')};
$('suspend').onclick=()=>{e.suspend();tell('Security suspension applied.','bad')};
$('resume').onclick=()=>{e.resume();tell('Security restored. Reconnect to continue.')};
$('reset').onclick=()=>{e.end();e=makeEngine();options();tell('Sandbox reset. No real balances changed.')};
function selftest(){
 let t=0;const make=()=>makeEngine(()=>t), out=[];function test(name,fn){try{if(!fn())throw Error();out.push('PASS  '+name)}catch{out.push('FAIL  '+name)}}
 test('Disconnected execution denied',()=>make().execute(true)==='SESSION_REQUIRED');
 test('Valid session without scoped approval denied',()=>{const a=make();a.connect();a.select('voice','vote');return a.execute(true)==='AUTHORIZATION_REQUIRED'});
 test('Consent required',()=>{const a=make();a.connect();a.select('voice','vote');a.review();return a.execute(false)==='AUTHORIZATION_REQUIRED'});
 test('Selected function has independent limits',()=>{const a=make();a.connect();a.select('voice','vote');a.review();a.execute(true);a.select('voice','arbitration');return a.rule().remaining===2});
 test('Consumed approval cannot be replayed',()=>{const a=make();a.connect();a.select('voice','vote');a.review();a.execute(true);return a.execute(true)==='AUTHORIZATION_REQUIRED'});
 test('Threshold refuses overspend',()=>{const a=make();a.connect();a.select('voice','vote');for(let i=0;i<3;i++){a.review();a.execute(true)}return a.state()==='THRESHOLD_REACHED'&&a.execute(true)==='THRESHOLD_REACHED'});
 test('Scope change invalidates approval',()=>{const a=make();a.connect();a.select('voice','vote');a.review();a.select('perks','gift');return a.execute(true)==='AUTHORIZATION_REQUIRED'});
 test('Rapid attempts throttle; cooldown expires',()=>{const a=make();a.connect();a.select('voice','vote');for(let i=0;i<4;i++)a.execute(false);const first=a.state();t+=10001;return first==='THROTTLED'&&a.state()==='READY'});
 test('Session TTL checked independently',()=>{const a=make();a.connect();a.select('voice','vote');a.review();t+=300001;return a.execute(true)==='SESSION_REQUIRED'});
 test('Disconnect invalidates active approval',()=>{const a=make();a.connect();a.select('voice','vote');a.review();a.end();return a.execute(true)==='SESSION_REQUIRED'});
 test('Suspension refuses new connection',()=>{const a=make();a.suspend();return a.connect()==='SECURITY_SUSPENDED'});
 test('Reconciliation is bounded by pending count',()=>{const a=make();a.connect();a.select('voice','vote');a.review();a.execute(true);return a.reconcile()==='COMPLETE'&&a.reconcile()==='NO_RECONCILIATION'});
 test('Meter off does not bypass restrictions',()=>{const a=make();a.toggleMeter();return a.execute(true)==='SESSION_REQUIRED'&&a.snapshot().counts.attempts===0});
 test('Unknown function refused',()=>{const a=make();return !a.select('voice','unknown')});
 test('New page fixture starts without authority',()=>!make().snapshot().active);
 return out;
}
$('selftest').onclick=()=>{const lines=selftest();$('test-results').hidden=false;$('test-results').textContent=lines.filter(s=>s.startsWith('PASS')).length+' / '+lines.length+' checks passed\n\n'+lines.join('\n')};
window.addEventListener('pagehide',()=>e.end());window.addEventListener('pageshow',()=>render());setInterval(render,500);
$('delivery').textContent=location.protocol.indexOf('-extension:')!==-1?'Local extension':location.protocol==='file:'?'Local file':location.protocol==='https:'?'HTTPS':'HTTP';
$('secure').textContent=isSecureContext?'Yes':'No';
window.addEventListener('load',()=>setTimeout(()=>{const n=performance.getEntriesByType('navigation')[0];$('load').textContent=n&&n.loadEventEnd>0?n.loadEventEnd.toFixed(1)+' ms':'Unavailable'},50));
options();render();

const $ = id => document.getElementById(id);
const target = probeTarget(location);
const startedAt = new Date().toISOString();
let results = [], running = false, metrics = {};
const fmt = n => n === null || n === undefined ? '—' : n.toFixed(1)+' ms';
const show = (id,value) => { $(id).textContent=value; };
function updateNavigation() {
  const nav = performance.getEntriesByType('navigation')[0];
  metrics = navigationMetrics(nav);
  show('load',fmt(metrics.page_load_ms));
  show('dns',fmt(metrics.dns_ms));
  show('tls',fmt(metrics.tls_ms));
  show('conn',fmt(metrics.connection_ms));
  show('ttfb',fmt(metrics.ttfb_ms));
  show('transfer',metrics.transfer_bytes === undefined || metrics.transfer_bytes === null ? '—' : metrics.transfer_bytes.toLocaleString()+' B');
  show('redirects',metrics.redirect_count === undefined || metrics.redirect_count === null ? '—' : String(metrics.redirect_count));
}
function render() {
  $('run').disabled = running || !target;
  $('clear').disabled = running || !results.length;
  $('save').disabled = running || !results.length;
  $('count').disabled = running;
  $('cache').disabled = running;
  const good = results.filter(r=>r.outcome==='MATCH');
  const ordered = good.map(r=>r.total_ms).sort((a,b)=>a-b);
  const mid = Math.floor(ordered.length/2);
  const median = !ordered.length ? null : ordered.length%2 ? ordered[mid] : (ordered[mid-1]+ordered[mid])/2;
  show('matched',results.length ? good.length+' / '+results.length : '—');
  show('median',fmt(median));
  show('hash',good.length ? (good[0].sha256 || 'Unavailable') : '—');
  const hashes = good.map(x=>x.sha256).filter(Boolean);
  show('integrity',hashes.length===0?'No hash available':hashes.some(x=>x!==hashes[0])?'Warning: matching-build bodies differ':hashes.length===good.length?'Matching SHA-256 within this run':'Hash unavailable for some requests');
  $('rows').replaceChildren();
  if (!results.length) {
    const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=7;td.textContent='No requests run.';tr.append(td);$('rows').append(tr);
  }
  results.forEach((r,i)=>{
    const tr=document.createElement('tr');
    [i+1,r.http===null?'—':r.http,fmt(r.headers_ms),fmt(r.total_ms),r.bytes===null?'—':r.bytes.toLocaleString(),r.edge_cache||'—',r.outcome].forEach((v,j)=>{
      const td=document.createElement('td');td.textContent=String(v);if(j===6)td.className=r.outcome==='MATCH'?'ok':'bad';tr.append(td);
    });
    $('rows').append(tr);
  });
  show('ray',results.length ? (results[results.length-1].ray||'Not supplied by this host') : '—');
}
$('run').addEventListener('click',async()=>{
  if(running||!target)return;
  const count = Number($('count').value);
  if(![1,3,5].includes(count))return;
  const cache = $('cache').value==='default'?'default':'no-store';
  running=true;results=[];render();
  try {
    for(let i=0;i<count;i++){
      show('state','Running request '+(i+1)+' of '+count+'…');
      const result=await runProbe(target,cache);
      result.cache_mode=cache;results.push(result);render();
      if(result.outcome==='TIMEOUT')break;
    }
    show('state','Finished. Review HTTP status and content match.');
  } finally {running=false;render();}
});
$('clear').addEventListener('click',()=>{if(!running){results=[];show('state','Ready.');render();}});
$('save').addEventListener('click',()=>{
  if(running||!results.length)return;
  const correlate=$('correlate').checked;
  const report={routine:'BETA TEST ROUTINE 006',host:location.hostname,transport:location.protocol,secure_context:window.isSecureContext,navigation:metrics,
    requests:results.map(r=>{const copy={...r};if(!correlate){delete copy.utc;delete copy.ray;}return copy;})};
  if(correlate)report.page_opened_utc=startedAt;
  const blob=new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'});
  const href=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=href;a.download='IDEMPOTENT-BETA-006-report.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),1000);
});
show('host',location.hostname||'Local file');
show('secure',window.isSecureContext?'Yes':'No');
show('transport',location.protocol);
show('state',target?'Ready. No probes run until you request them.':'Upload this HTML to an HTTPS host to enable live connection tests.');
updateNavigation();
window.addEventListener('load',()=>setTimeout(updateNavigation,50));
render();

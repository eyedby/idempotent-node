'use strict';
// One same-origin GET. No cookies, referrer, redirect following or user data.
const BUILD_MARKER = '<meta name="idempotent-beta" content="006-connection-20261221">';
const MAX_BYTES = 128 * 1024;
const rounded = n => Math.round(n * 10) / 10;
function probeTarget(loc) {
  const u = new URL(loc.href);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(u.hostname))) return null;
  if (u.username || u.password) return null;
  u.search = ''; u.hash = '';
  return u.href;
}
function duration(end, start) {
  return Number.isFinite(end) && Number.isFinite(start) && end >= start ? rounded(end-start) : null;
}
function navigationMetrics(n) {
  if (!n) return {};
  return {
    page_load_ms: n.loadEventEnd > 0 ? duration(n.loadEventEnd,n.startTime) : null,
    dns_ms: duration(n.domainLookupEnd,n.domainLookupStart),
    connection_ms: duration(n.connectEnd,n.connectStart),
    tls_ms: n.secureConnectionStart > 0 ? duration(n.connectEnd,n.secureConnectionStart) : null,
    ttfb_ms: n.responseStart > 0 ? duration(n.responseStart,n.requestStart) : null,
    transfer_bytes: Number.isFinite(n.transferSize) ? n.transferSize : null,
    redirect_count: Number.isFinite(n.redirectCount) ? n.redirectCount : null
  };
}
async function boundedBody(response) {
  const announced = response.headers.get('content-length');
  if (announced !== null && Number(announced) > MAX_BYTES) {
    if (response.body) await response.body.cancel();
    throw Error('BODY_TOO_LARGE');
  }
  if (!response.body || !response.body.getReader) throw Error('STREAM_UNAVAILABLE');
  const reader = response.body.getReader();
  let size = 0;
  const parts = [];
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > MAX_BYTES) throw Error('BODY_TOO_LARGE');
      parts.push(part.value);
    }
  } finally { try { await reader.cancel(); } catch (_) {} reader.releaseLock(); }
  const body = new Uint8Array(size);
  let pos = 0;
  for (const part of parts) { body.set(part,pos); pos += part.byteLength; }
  return body;
}
async function runProbe(target, cacheMode, options = {}) {
  const clock = options.clock || (()=>performance.now());
  const fetcher = options.fetcher || fetch;
  const controller = new AbortController();
  const timeout = setTimeout(()=>controller.abort(),options.timeoutMs || 12000);
  const started = clock();
  const result = {utc: new Date().toISOString(), http:null, headers_ms:null, total_ms:null, bytes:null, marker:false, sha256:null, edge_cache:null, ray:null, outcome:'NETWORK_ERROR'};
  try {
    const response = await fetcher(target,{method:'GET',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:cacheMode === 'default' ? 'default' : 'no-store',signal:controller.signal});
    result.headers_ms = duration(clock(),started);
    result.http = response.status;
    result.edge_cache = response.headers.get('cf-cache-status');
    result.ray = response.headers.get('cf-ray');
    if (!response.ok) { if (response.body) await response.body.cancel(); result.outcome='HTTP_ERROR'; return result; }
    const bytes = await boundedBody(response);
    result.bytes = bytes.byteLength;
    result.total_ms = duration(clock(),started);
    const type = response.headers.get('content-type') || '';
    const text = new TextDecoder().decode(bytes);
    // Check only the actual head markup before the first script, not a marker string in JS.
    result.marker = text.split(/<script\b/i,1)[0].includes(BUILD_MARKER);
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      try {
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
        result.sha256 = Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('');
      } catch (_) {}
    }
    result.outcome = /^text\/html(?:[ ;]|$)/i.test(type) && result.marker ? 'MATCH' : 'UNEXPECTED_CONTENT';
    return result;
  } catch (err) {
    if (controller.signal.aborted) result.outcome='TIMEOUT';
    else if (err && ['BODY_TOO_LARGE','STREAM_UNAVAILABLE'].includes(err.message)) result.outcome=err.message;
    return result;
  } finally {
    if (result.total_ms === null) result.total_ms=duration(clock(),started);
    clearTimeout(timeout);
  }
}

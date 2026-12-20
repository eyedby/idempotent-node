'use strict';
const el = id => document.getElementById(id);
let provider, session, timer, generation = 0;
const hex = bytes => Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
function status(message) { el('status').textContent = message; }
async function api(route, body = {}, token = session) {
  const response = await fetch('/api/' + route, {
    method: 'POST', cache: 'no-store', credentials: 'omit',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body), signal: AbortSignal.timeout(12000)
  });
  const result = await response.json();
  if (!result.ok) throw new Error(result.reason || 'UNAVAILABLE');
  return result;
}
function reset(message = 'Not connected.') {
  const old = session;
  generation++;
  session = undefined;
  clearTimeout(timer);
  el('destination').hidden = true;
  el('enrollment').hidden = true;
  el('archive').hidden = true;
  el('disconnect').disabled = true;
  el('connect').disabled = false;
  el('consent').checked = false;
  el('enroll').disabled = true;
  status(message);
  if (old) api('logout', {}, old).catch(() => {});
}
function show(state) {
  el('disconnect').disabled = false;
  el('enrollment').hidden = state.amok_held;
  el('archive').hidden = !state.amok_held;
  status(state.amok_held ? 'Wallet accepted — AMOK verified (sandbox).' : 'Wallet connected — add connection and accept AMOK token.');
}
function getProvider() {
  return window.phantom?.solana?.isPhantom ? window.phantom.solana : undefined;
}
async function connect() {
  reset('Connecting…');
  const run = generation;
  el('connect').disabled = true;
  try {
    const next = getProvider();
    if (!next) throw new Error('PHANTOM_REQUIRED');
    if (provider !== next) {
      provider = next;
      provider.on('disconnect', () => reset('Wallet disconnected.'));
      provider.on('accountChanged', () => reset('Wallet changed. Reconnect to authenticate.'));
    }
    const { publicKey } = await provider.connect();
    if (run !== generation) return;
    const wallet = hex(publicKey.toBytes());
    const challenge = await api('challenge', { wallet });
    if (run !== generation) return;
    const signed = await provider.signMessage(new TextEncoder().encode(challenge.message), 'utf8');
    if (run !== generation || hex(provider.publicKey.toBytes()) !== wallet) return reset('Wallet changed. Reconnect.');
    const result = await api('authenticate', { challenge_id: challenge.challenge_id, signature: hex(signed.signature) });
    if (run !== generation) { api('logout', {}, result.session).catch(() => {}); return; }
    session = result.session;
    timer = setTimeout(() => reset('Session expired. Reconnect.'), Math.max(0, result.expires_at - Date.now()));
    show(result);
  } catch (error) {
    if (run === generation) reset(error.message === 'PHANTOM_REQUIRED' ?
      'Open this local beta in a browser with Phantom installed, then reconnect.' : 'Connection failed or declined. Reconnect to try again.');
  } finally { if (run === generation) el('connect').disabled = false; }
}
el('connect').addEventListener('click', connect);
el('add').addEventListener('click', () => { el('add-help').hidden = false; });
el('disconnect').addEventListener('click', () => reset('Application session disconnected.'));
el('consent').addEventListener('change', () => { el('enroll').disabled = !el('consent').checked; });
el('enroll').addEventListener('click', async () => {
  const run = generation;
  el('enroll').disabled = true;
  try { const state = await api('enroll', { consent: el('consent').checked }); if (run === generation) show(state); }
  catch (error) { if (run === generation) { status('Enrollment refused: ' + error.message); el('enroll').disabled = false; } }
});
el('handoff').addEventListener('click', async () => {
  const run = generation;
  try { await api('archive'); if (run === generation) el('destination').hidden = false; }
  catch { if (run === generation) reset('Session or AMOK unavailable. Reconnect.'); }
});
window.addEventListener('pagehide', () => reset());

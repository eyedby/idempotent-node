const test = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync, sign } = require('node:crypto');
const { createAmokOnboarding } = require('../core/amok-onboarding');
const { checkAmokBalance } = require('../core/amok-balance');
const { createWalletBetaServer } = require('../scripts/wallet-beta');
const config = require('../config/amok-onboarding.json');
function wallet() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return { address: publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex'),
    sign: message => sign(null, Buffer.from(message), privateKey).toString('hex') };
}
function login(engine, w) {
  const challenge = engine.issue(w.address);
  assert.equal(challenge.ok, true);
  const result = engine.authenticate(challenge.challenge_id, w.sign(challenge.message));
  assert.equal(result.ok, true);
  return result.session;
}
test('Unauthenticated and AMOK-free wallets cannot go to archive', () => {
  const engine = createAmokOnboarding();
  assert.equal(engine.archive('fake').reason, 'SESSION_REQUIRED');
  const s = login(engine, wallet());
  assert.equal(engine.archive(s).reason, 'AMOK_REQUIRED');
});
test('Wrong signer, altered messages and replay fail', () => {
  const engine = createAmokOnboarding(), a = wallet(), b = wallet();
  const c = engine.issue(a.address);
  assert.equal(engine.authenticate(c.challenge_id, b.sign(c.message)).reason, 'SIGNATURE_INVALID');
  assert.equal(engine.authenticate(c.challenge_id, a.sign(c.message)).reason, 'CHALLENGE_UNKNOWN');
  const d = engine.issue(a.address);
  assert.equal(engine.authenticate(d.challenge_id, a.sign(d.message + '!')).reason, 'SIGNATURE_INVALID');
});
test('Enrollment requires explicit consent and authenticated session', () => {
  const engine = createAmokOnboarding(), s = login(engine, wallet());
  assert.equal(engine.enroll('fake', true).reason, 'SESSION_REQUIRED');
  assert.equal(engine.enroll(s, 'true').reason, 'ENROLLMENT_CONSENT_REQUIRED');
  assert.equal(engine.summary().issued, 0);
});
test('Enrollment issues one simulated AMOK, models burn, then allows handoff', () => {
  const engine = createAmokOnboarding(), s = login(engine, wallet());
  assert.equal(engine.enroll(s, true).amok_held, true);
  assert.equal(engine.archive(s).destination, 'https://idempotent.ar.io/');
  assert.deepEqual(engine.summary(), {
    sandbox: true, enrolled_wallets: 1, reserve: 98, burned: 1, issued: 1, live_transactions: 0
  });
});
test('Reconnect and retry do not duplicate issuance or burn', () => {
  const engine = createAmokOnboarding(), a = wallet(), s = login(engine, a);
  engine.enroll(s, true);
  engine.logout(s);
  assert.equal(engine.archive(s).reason, 'SESSION_REQUIRED');
  const next = login(engine, a);
  assert.equal(engine.status(next).amok_held, true);
  assert.equal(engine.enroll(next, true).duplicate, true);
  assert.equal(engine.summary().issued, 1);
  assert.equal(engine.summary().burned, 1);
});
test('Different wallets can connect separately, enroll separately, and disconnect independently', () => {
  const engine = createAmokOnboarding(), a = login(engine, wallet()), b = login(engine, wallet());
  engine.enroll(a, true);
  assert.equal(engine.archive(b).reason, 'AMOK_REQUIRED');
  engine.enroll(b, true);
  engine.logout(a);
  assert.equal(engine.archive(a).reason, 'SESSION_REQUIRED');
  assert.equal(engine.archive(b).ok, true);
  assert.equal(engine.summary().issued, 2);
});
test('Same wallet simultaneous sessions have one enrollment', () => {
  const engine = createAmokOnboarding(), w = wallet(), a = login(engine, w), b = login(engine, w);
  engine.enroll(a, true);
  assert.equal(engine.enroll(b, true).duplicate, true);
  assert.equal(engine.summary().issued, 1);
});
test('Expired session fails until fresh signed reconnect', () => {
  let now = 1000;
  const engine = createAmokOnboarding({ now: () => now }), w = wallet(), s = login(engine, w);
  engine.enroll(s, true);
  now += config.session_ttl_ms;
  assert.equal(engine.archive(s).reason, 'SESSION_REQUIRED');
  assert.equal(engine.archive(login(engine, w)).ok, true);
});
test('Insufficient treasury refuses before any burn or transfer', () => {
  const engine = createAmokOnboarding({ config: { ...config, sandbox_reserve: 1 } });
  assert.equal(engine.enroll(login(engine, wallet()), true).reason, 'RESERVE_EXHAUSTED');
  assert.equal(engine.summary().burned, 0);
  assert.equal(engine.summary().reserve, 1);
});
test('Production and live flags cannot enable sandbox writes', () => {
  for (const key of ['live_issuance_enabled', 'live_burn_enabled', 'live_toke_enabled']) {
    assert.throws(() => createAmokOnboarding({ config: { ...config, [key]: true } }), /SANDBOX_ONLY/);
  }
});
const owner = '11111111111111111111111111111111';
const mint = 'So11111111111111111111111111111111111111112';
const program = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
function token(pubkey, amount, state = 'initialized') {
  return { pubkey, account: { owner: program, data: { parsed: { info: {
    owner, mint, state, tokenAmount: { amount, decimals: 0 }
  } } } } };
}
function rpcResult(value) {
  return async (_rpc, params) => {
    const body = JSON.parse(params.body);
    assert.equal(body.method, 'getTokenAccountsByOwner');
    assert.deepEqual(body.params[1], { mint });
    return { ok: true, json: async () => ({ result: { value } }) };
  };
}
const read = fetchImpl => checkAmokBalance({ owner, mint, rpc: 'https://example.invalid', fetchImpl });
test('Read-only RPC distinguishes balance zero from verified holdings; checks all matching accounts', async () => {
  assert.deepEqual(await read(rpcResult([])), { verified: true, eligible: false });
  assert.deepEqual(await read(rpcResult([token(owner, '0'), token(mint, '1')])), { verified: true, eligible: true });
  assert.deepEqual(await read(rpcResult([token(owner, '3')])), { verified: true, eligible: true });
  assert.deepEqual(await read(rpcResult([token(owner, '1', 'frozen')])), { verified: true, eligible: false });
});
test('RPC failure, malformed results, wrong mint and duplicate accounts fail closed', async () => {
  const bad = token(owner, '99'); bad.account.data.parsed.info.mint = owner;
  for (const fixture of [async () => { throw Error('network'); }, rpcResult([bad]), rpcResult([token(owner,'1'),token(owner,'1')])]) {
    assert.deepEqual(await read(fixture), { verified: false, eligible: false, reason: 'RPC_UNAVAILABLE' });
  }
});
test('Invalid RPC mint configuration makes no request', async () => {
  const result = await checkAmokBalance({ owner, mint: 'AMOK', rpc: 'https://example.invalid', fetchImpl: () => assert.fail('unexpected RPC') });
  assert.equal(result.reason, 'INVALID_CONFIG');
});
test('Local HTTP wallet interface checks origin, signature and AMOK before handoff', async t => {
  const server = createWalletBetaServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const w = wallet();
  const post = async (route, body, session, headerOrigin = origin) => {
    const response = await fetch(origin + '/api/' + route, {
      method: 'POST', headers: { origin: headerOrigin, 'content-type': 'application/json',
        ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: JSON.stringify(body)
    });
    return { code: response.status, data: await response.json() };
  };
  const page = await fetch(origin);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /Connect your wallet/);
  assert.match(html, /Add connection and accept AMOK token/);
  assert.equal((await post('challenge', { wallet: w.address }, undefined, 'https://untrusted.invalid')).code, 403);
  const { data: c } = await post('challenge', { wallet: w.address });
  const { data: session } = await post('authenticate', { challenge_id: c.challenge_id, signature: w.sign(c.message) });
  assert.equal((await post('archive', {}, session.session)).data.reason, 'AMOK_REQUIRED');
  assert.equal((await post('enroll', { consent: true }, session.session)).data.amok_held, true);
  assert.equal((await post('archive', {}, session.session)).data.destination, 'https://idempotent.ar.io/');
  await post('logout', {}, session.session);
  assert.equal((await post('archive', {}, session.session)).data.reason, 'SESSION_REQUIRED');
});

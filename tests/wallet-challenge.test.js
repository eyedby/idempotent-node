const test = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync, sign } = require('node:crypto');
const { createWalletChallenge } = require('../core/wallet-challenge');
function fixture() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  let now = 100;
  const service = createWalletChallenge({ now: () => now, ttlMs: 100, sessionTtlMs: 200 });
  return { service, publicKey, privateKey, time: n => { now = n; },
    signature: message => sign(null, Buffer.from(message), privateKey) };
}
test('Actual Ed25519 signature authenticates a one-time challenge', () => {
  const f = fixture();
  const c = f.service.issue(f.publicKey);
  const result = f.service.authenticate(c.challenge_id, f.signature(c.message));
  assert.equal(result.authenticated, true);
  assert.equal(f.service.valid(result.session), true);
  assert.equal('consent_active' in result, false);
  assert.equal(f.service.authenticate(c.challenge_id, f.signature(c.message)).reason, 'CHALLENGE_UNKNOWN');
});
test('Wrong signer cannot authenticate', () => {
  const f = fixture();
  const c = f.service.issue(f.publicKey);
  assert.equal(f.service.authenticate(c.challenge_id, fixture().signature(c.message)).reason, 'SIGNATURE_INVALID');
  assert.equal(f.service.authenticate(c.challenge_id, f.signature(c.message)).reason, 'CHALLENGE_UNKNOWN');
});
test('Changed challenge message is refused', () => {
  const f = fixture();
  const c = f.service.issue(f.publicKey);
  assert.equal(f.service.authenticate(c.challenge_id, f.signature(c.message + 'modified')).reason, 'SIGNATURE_INVALID');
});
test('Expired challenge is refused', () => {
  const f = fixture();
  const c = f.service.issue(f.publicKey);
  f.time(200);
  assert.equal(f.service.authenticate(c.challenge_id, f.signature(c.message)).reason, 'CHALLENGE_EXPIRED');
});
test('Fixed session TTL is enforced', () => {
  const f = fixture();
  const c = f.service.issue(f.publicKey);
  const result = f.service.authenticate(c.challenge_id, f.signature(c.message));
  f.time(300);
  assert.equal(f.service.valid(result.session), false);
});
test('Logout revokes session', () => {
  const f = fixture();
  const c = f.service.issue(f.publicKey);
  const r = f.service.authenticate(c.challenge_id, f.signature(c.message));
  f.service.revoke(r.session);
  assert.equal(f.service.valid(r.session), false);
});
test('Malformed public key refuses safely', () => {
  assert.equal(fixture().service.issue('bad-key').reason, 'INVALID_PUBLIC_KEY');
});

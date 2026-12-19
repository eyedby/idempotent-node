const { randomBytes, createPublicKey, verify: verifySignature } = require('node:crypto');

// A local Ed25519 challenge demonstration, not a Phantom/Solana integration.
// Identity is not consent. No private key, public key, or signature is exported.
function createWalletChallenge({ now = Date.now, ttlMs = 120000,
  sessionTtlMs = 300000, audience = 'idempotent-beta-local' } = {}) {
  if (![ttlMs, sessionTtlMs].every(v => Number.isSafeInteger(v) && v > 0) ||
      typeof audience !== 'string' || !audience) throw new TypeError('INVALID_CONFIG');
  const challenges = new Map();
  const sessions = new Map();
  const deny = reason => ({ authenticated: false, reason });
  function prune() {
    for (const [key, item] of challenges) if (item.expiry <= now()) challenges.delete(key);
    for (const [key, item] of sessions) if (item.expiry <= now()) sessions.delete(key);
  }
  function issue(publicKey) {
    prune();
    let key;
    try {
      key = publicKey?.type === 'public' ? publicKey : createPublicKey(publicKey);
      if (key.asymmetricKeyType !== 'ed25519') throw new Error();
    } catch { return deny('INVALID_PUBLIC_KEY'); }
    const challenge_id = randomBytes(32).toString('hex');
    const expiry = now() + ttlMs;
    const message = JSON.stringify({ purpose: 'IDEMPOTENT beta authentication',
      audience, challenge_id, expires_at: expiry });
    challenges.set(challenge_id, { key, message, expiry });
    return { challenge_id, message, expires_at: expiry };
  }
  function authenticate(challenge_id, signature) {
    const challenge = challenges.get(challenge_id);
    if (!challenge) return deny('CHALLENGE_UNKNOWN');
    challenges.delete(challenge_id); // single attempt, including failed signatures
    if (challenge.expiry <= now()) return deny('CHALLENGE_EXPIRED');
    try {
      if (!Buffer.isBuffer(signature) || !verifySignature(null,
          Buffer.from(challenge.message), challenge.key, signature)) return deny('SIGNATURE_INVALID');
    } catch { return deny('SIGNATURE_INVALID'); }
    const session = randomBytes(32).toString('hex');
    const expiry = now() + sessionTtlMs;
    sessions.set(session, { expiry });
    return { authenticated: true, session, expires_at: expiry };
  }
  function valid(session) {
    prune();
    return sessions.has(session);
  }
  function revoke(session) { sessions.delete(session); }
  return Object.freeze({ issue, authenticate, valid, revoke });
}

module.exports = { createWalletChallenge };

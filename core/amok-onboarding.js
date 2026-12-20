const { createPublicKey, randomUUID } = require('node:crypto');
const { createWalletChallenge } = require('./wallet-challenge');
const defaults = require('../config/amok-onboarding.json');

// Offline model ONLY. The key owner signs a challenge; the AMOK ledger is synthetic.
// No mint, signer, token sending, permanent publishing or RPC is available here.
function createAmokOnboarding({
  config = defaults, now = Date.now, audience = 'idempotent-wallet-beta-local'
} = {}) {
  const policy = structuredClone(config);
  if (policy.mode !== 'offline-sandbox' ||
      policy.live_issuance_enabled !== false || policy.live_burn_enabled !== false ||
      policy.live_toke_enabled !== false || policy.amok_mint !== null ||
      policy.issuer_wallet !== null || policy.amok_per_enrollment !== 1 ||
      policy.burn_per_enrollment !== 1 ||
      !Number.isSafeInteger(policy.sandbox_reserve) || policy.sandbox_reserve < 0 ||
      policy.archive_url !== 'https://idempotent.ar.io/') {
    throw new TypeError('SANDBOX_ONLY');
  }
  const auth = createWalletChallenge({ now, audience, sessionTtlMs: policy.session_ttl_ms });
  const challenges = new Map(), sessions = new Map(), accounts = new Map();
  let reserve = policy.sandbox_reserve, burned = 0;
  const deny = reason => ({ ok: false, reason });
  function prune() {
    const ts = now();
    for (const [id, c] of challenges) if (c.expires_at <= ts) challenges.delete(id);
    for (const [id, s] of sessions) if (s.expires_at <= ts) sessions.delete(id);
  }
  function issue(wallet) {
    prune();
    if (typeof wallet !== 'string' || !/^[0-9a-f]{64}$/.test(wallet)) return deny('INVALID_WALLET');
    if (challenges.size >= 256) return deny('CHALLENGE_LIMIT');
    const key = createPublicKey({
      key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(wallet, 'hex')]),
      format: 'der', type: 'spki'
    });
    const challenge = auth.issue(key);
    if (!challenge.challenge_id) return deny(challenge.reason);
    challenges.set(challenge.challenge_id, { wallet, expires_at: challenge.expires_at });
    return { ok: true, ...challenge, sandbox: true };
  }
  function authenticate(id, signature) {
    const pending = challenges.get(id);
    if (!pending) return deny('CHALLENGE_UNKNOWN');
    challenges.delete(id);
    if (typeof signature !== 'string' || !/^[0-9a-f]{128}$/.test(signature)) {
      auth.authenticate(id, Buffer.alloc(0));
      return deny('SIGNATURE_INVALID');
    }
    prune();
    if (sessions.size >= 256) {
      auth.authenticate(id, Buffer.alloc(0));
      return deny('SESSION_LIMIT');
    }
    const verified = auth.authenticate(id, Buffer.from(signature, 'hex'));
    if (!verified.authenticated) return deny(verified.reason);
    sessions.set(verified.session, { wallet: pending.wallet, expires_at: verified.expires_at });
    return { ok: true, ...verified, ...status(verified.session), sandbox: true };
  }
  function sessionKey(session) {
    prune();
    if (typeof session !== 'string' || !auth.valid(session)) return undefined;
    return sessions.get(session)?.wallet;
  }
  function status(session) {
    const wallet = sessionKey(session);
    if (!wallet) return deny('SESSION_REQUIRED');
    const account = accounts.get(wallet);
    return { ok: true, sandbox: true, enrolled: !!account,
      amok_held: account?.amok === 1, archive_eligible: account?.amok === 1 };
  }
  function enroll(session, consent) {
    const wallet = sessionKey(session);
    if (!wallet) return deny('SESSION_REQUIRED');
    if (consent !== true) return deny('ENROLLMENT_CONSENT_REQUIRED');
    // Synchronous check and mutation: retries never issue a second grant in this process.
    if (accounts.has(wallet)) return { ...status(session), duplicate: true };
    const cost = policy.amok_per_enrollment + policy.burn_per_enrollment;
    if (reserve < cost) return deny('RESERVE_EXHAUSTED');
    reserve -= cost;
    burned += policy.burn_per_enrollment;
    accounts.set(wallet, { id: randomUUID(), amok: policy.amok_per_enrollment });
    return { ...status(session), duplicate: false };
  }
  function archive(session) {
    const state = status(session);
    if (!state.ok) return state;
    if (!state.archive_eligible) return deny('AMOK_REQUIRED');
    return { ok: true, sandbox: true, destination: policy.archive_url };
  }
  function logout(session) {
    auth.revoke(session);
    sessions.delete(session);
    return { ok: true };
  }
  function summary() {
    return { sandbox: true, enrolled_wallets: accounts.size, reserve, burned,
      issued: accounts.size, live_transactions: 0 };
  }
  return Object.freeze({ issue, authenticate, status, enroll, archive, logout, summary });
}
module.exports = { createAmokOnboarding };

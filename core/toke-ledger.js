const { isRecord } = require('./applet-installation');
const policy = require('../config/toke-policy.json');

// Integer sandbox units only. No fiat conversion, token mint, wallet or payment.
function createTokeLedger({ budget, verifyEntitlement } = {}) {
  if (!Number.isSafeInteger(budget) || budget < 0 ||
      typeof verifyEntitlement !== 'function') {
    throw new TypeError('Require a non-negative integer budget and trusted verifier');
  }
  if (policy.live_issuance_enabled !== false) throw new Error('SANDBOX_ONLY');
  let reserve = budget;
  const claims = new Map();
  const balances = new Map();
  const reject = reason => ({ accepted: false, reason });

  function reward(evidence) {
    let entitlement;
    try {
      entitlement = verifyEntitlement(evidence);
    } catch {
      return reject('VERIFICATION_UNAVAILABLE');
    }
    if (!isRecord(entitlement) || entitlement.verified !== true ||
        typeof entitlement.claim_id !== 'string' || !entitlement.claim_id ||
        typeof entitlement.recipient !== 'string' || !entitlement.recipient ||
        !Number.isSafeInteger(entitlement.units) || entitlement.units <= 0) {
      return reject('ENTITLEMENT_REQUIRED');
    }
    const { claim_id, recipient, units } = entitlement;
    const previous = claims.get(claim_id);
    if (previous) {
      if (previous.recipient !== recipient || previous.units !== units) {
        return reject('CLAIM_CONFLICT');
      }
      return { accepted: true, duplicate: true, units: previous.units };
    }
    if (units > reserve) return reject('INSUFFICIENT_RESERVE');
    reserve -= units;
    balances.set(recipient, (balances.get(recipient) || 0) + units);
    claims.set(claim_id, { recipient, units });
    return { accepted: true, duplicate: false, units };
  }

  function balance(recipient) {
    return balances.get(recipient) || 0;
  }

  function summary() {
    return { routine: policy.routine, sandbox: true, funded: budget,
      reserved_remaining: reserve, awarded: budget - reserve,
      unique_claims: claims.size };
  }

  return Object.freeze({ reward, balance, summary });
}
module.exports = { createTokeLedger };

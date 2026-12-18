const registry = require('../config/applet-rules.json');

function isRecord(value) {
  return value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype ||
     Object.getPrototypeOf(value) === null);
}

function evaluatePermission(applet, state = {}) {
  if (!isRecord(registry.applets)) {
    return { permitted: false, reason: 'INVALID_APPLET_CONFIG' };
  }

  if (typeof applet !== 'string' ||
      !Object.hasOwn(registry.applets, applet)) {
    return { permitted: false, reason: 'UNKNOWN_APPLET' };
  }

  const rules = registry.applets[applet];

  if (!isRecord(rules) ||
      typeof rules.enabled !== 'boolean' ||
      typeof rules.credential_required !== 'boolean' ||
      typeof rules.proof_required !== 'boolean') {
    return { permitted: false, reason: 'INVALID_APPLET_CONFIG' };
  }

  if (rules.enabled !== true) {
    return { permitted: false, reason: 'APPLET_DISABLED' };
  }

  if (!isRecord(state)) {
    return { permitted: false, reason: 'INVALID_STATE' };
  }

  if (rules.credential_required !== false &&
      state.credential_valid !== true) {
    return { permitted: false, reason: 'CREDENTIAL_REQUIRED' };
  }

  if (rules.proof_required !== false &&
      state.zk_proof_verified !== true) {
    return { permitted: false, reason: 'PROOF_REQUIRED' };
  }

  return { permitted: false, reason: 'ACTION_NOT_AUTHORIZED' };
}

module.exports = { evaluatePermission };

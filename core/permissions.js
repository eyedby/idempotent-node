const registry = require('../config/applet-rules.json');

function evaluatePermission(applet, state = {}) {
  if (typeof applet !== 'string' ||
      !Object.hasOwn(registry.applets, applet)) {
    return { permitted: false, reason: 'UNKNOWN_APPLET' };
  }

  const rules = registry.applets[applet];

  if (rules.enabled !== true) {
    return { permitted: false, reason: 'APPLET_DISABLED' };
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

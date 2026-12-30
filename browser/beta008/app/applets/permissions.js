'use strict';

function evaluatePermission(state = {}) {
  if (state.amok_verified !== true)
    return { permitted: false, reason: 'AMOK_UNVERIFIED' };

  if (state.amok_eligible !== true)
    return { permitted: false, reason: 'AMOK_INELIGIBLE' };

  if (state.account_status !== 'active')
    return { permitted: false, reason: 'ACCOUNT_NOT_ACTIVE' };

  if (state.applet_enabled !== true)
    return { permitted: false, reason: 'APPLET_DISABLED' };

  if (state.permission_status !== 'granted')
    return { permitted: false, reason: 'PERMISSION_DENIED' };

  return { permitted: true, reason: 'PERMISSION_GRANTED' };
}

module.exports = { evaluatePermission };

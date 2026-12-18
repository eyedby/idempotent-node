const test = require('node:test');
const assert = require('node:assert/strict');
const registry = require('../config/applet-rules.json');
const { evaluatePermission } = require('../core/permissions.js');

test('Disabled applet refuses access', () => {
  assert.deepEqual(evaluatePermission('voice'), {
    permitted: false,
    reason: 'APPLET_DISABLED'
  });
});

test('Unknown applet refuses access', () => {
  assert.deepEqual(evaluatePermission('unknown'), {
    permitted: false,
    reason: 'UNKNOWN_APPLET'
  });
});

test('OFF switch overrides valid verification', () => {
  assert.deepEqual(evaluatePermission('voice', {
    credential_valid: true,
    zk_proof_verified: true
  }), {
    permitted: false,
    reason: 'APPLET_DISABLED'
  });
});

function withVoiceEnabled(run) {
  const previous = registry.applets.voice.enabled;
  registry.applets.voice.enabled = true;
  try {
    run();
  } finally {
    registry.applets.voice.enabled = previous;
  }
}

test('Enabled applet requires credential', () => {
  withVoiceEnabled(() => {
    assert.deepEqual(evaluatePermission('voice'), {
      permitted: false,
      reason: 'CREDENTIAL_REQUIRED'
    });
  });
});

test('Valid credential still requires proof', () => {
  withVoiceEnabled(() => {
    assert.deepEqual(evaluatePermission('voice', {
      credential_valid: true
    }), {
      permitted: false,
      reason: 'PROOF_REQUIRED'
    });
  });
});

test('Verified identity does not authorize action', () => {
  withVoiceEnabled(() => {
    assert.deepEqual(evaluatePermission('voice', {
      credential_valid: true,
      zk_proof_verified: true
    }), {
      permitted: false,
      reason: 'ACTION_NOT_AUTHORIZED'
    });
  });
});

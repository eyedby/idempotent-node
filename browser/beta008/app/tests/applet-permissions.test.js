'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluatePermission } = require('../applets/permissions');

const valid = {
  amok_verified: true,
  amok_eligible: true,
  account_status: 'active',
  applet_enabled: true,
  permission_status: 'granted'
};

test('Default denial', () => {
  assert.equal(evaluatePermission({}).permitted, false);
});

test('Qualified applet access', () => {
  assert.equal(evaluatePermission(valid).permitted, true);
});

test('Individual permission restrictions', () => {
  for (const p of ['pending','granted-invalid','denied','suspended','revoked','unassigned'])
    assert.equal(evaluatePermission({...valid,permission_status:p}).permitted,false);
});

test('Account restrictions override permissions', () => {
  for (const a of ['pending','suspended','revoked'])
    assert.equal(evaluatePermission({...valid,account_status:a}).permitted,false);
});

test('Applet master switch', () => {
  assert.equal(evaluatePermission({...valid,applet_enabled:false}).permitted,false);
});

test('AMOK eligibility required', () => {
  assert.equal(evaluatePermission({...valid,amok_eligible:false}).permitted,false);
});

test('Unverified AMOK cannot authorize access', () => {
  assert.equal(evaluatePermission({...valid,amok_verified:false}).permitted,false);
});

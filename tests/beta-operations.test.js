const test = require('node:test');
const assert = require('node:assert/strict');
const { createBetaOperations } = require('../core/beta-operations');
const registry = require('../config/applet-rules.json');
const req = (extra = {}) => ({
  id: 'test-operation-00001', action: 'voice.vote', mode: 'transaction',
  scope: 'beta-ballot-1', ...extra
});
function fixture({ state = {}, selected = 'all', enabled = true, noVerifier = false } = {}) {
  const rules = structuredClone(registry);
  for (const rule of Object.values(rules.applets)) rule.enabled = enabled;
  let time = 100;
  const verified = new Map();
  const completions = new Map();
  const engine = createBetaOperations({
    registry: rules, installation: { schema_version: '0.1.0', mode: selected, selected: [] },
    now: () => time,
    verify: noVerifier ? undefined : (evidence, op) => verified.get(evidence),
    verifyCompletion: (evidence, ack) => completions.get(evidence) === ack
  });
  function proof(op = req(), other = {}, key = 'fixture-proof') {
    verified.set(key, {
      subject: 'private-subject', credential_valid: true, zk_proof_verified: true,
      expires_at: 200, consent_active: true, action_permitted: true,
      operation_id: op.id, action: op.action, scope: op.scope, mode: op.mode,
      nullifier: 'scoped-nullifier', ...state, ...other
    });
    return key;
  }
  function complete(ack) { completions.set('fixture-completion', ack); return 'fixture-completion'; }
  return { engine, proof, complete, expire: () => { time = 200; } };
}
test('Production defaults refuse operations', () => {
  const engine = createBetaOperations();
  assert.equal(engine.submit(req(), {}).reason, 'APPLET_NOT_INSTALLED');
});
test('Installed is not enabled', () => {
  const f = fixture({ enabled: false });
  assert.equal(f.engine.submit(req(), f.proof()).reason, 'APPLET_DISABLED');
});
test('NONE refuses even valid proof', () => {
  const f = fixture({ selected: 'none' });
  assert.equal(f.engine.submit(req(), f.proof()).reason, 'APPLET_NOT_INSTALLED');
});
test('Untrusted boolean flags do not verify a credential', () => {
  const f = fixture({ noVerifier: true });
  assert.equal(f.engine.submit(req({ credential_valid: true, zk_proof_verified: true }), { credential_valid: true }).reason, 'CREDENTIAL_REQUIRED');
});
for (const [field, reason] of [
  ['credential_valid', 'CREDENTIAL_REQUIRED'], ['zk_proof_verified', 'PROOF_REQUIRED'],
  ['consent_active', 'CONSENT_REQUIRED'], ['action_permitted', 'ACTION_NOT_AUTHORIZED']
]) {
  test(field + ' must be strictly true', () => {
    const f = fixture();
    for (const value of [false, 'true', 1, null]) {
      assert.equal(f.engine.submit(req(), f.proof(req(), { [field]: value })).reason, reason);
    }
  });
}
test('Expired session cannot authorize a new operation', () => {
  const f = fixture();
  const p = f.proof();
  f.expire();
  assert.equal(f.engine.submit(req(), p).reason, 'SESSION_EXPIRED');
});
test('Wrong mode cannot authorize a vote', () => {
  const f = fixture();
  const op = req({ mode: 'permission' });
  assert.equal(f.engine.submit(op, f.proof(op)).reason, 'MODE_MISMATCH');
});
test('Unknown actions and malformed requests are denied', () => {
  const f = fixture();
  for (const x of [null, [], req({ action: '__proto__' }), req({ id: 'short' })]) {
    assert.equal(f.engine.submit(x, f.proof()).reason, 'INVALID_REQUEST');
  }
});
test('Proof cannot be redirected to another operation', () => {
  const f = fixture();
  assert.equal(f.engine.submit(req({ scope: 'other' }), f.proof()).reason, 'PROOF_SCOPE_MISMATCH');
});
test('Verified operation gets an opaque acknowledgment only', () => {
  const f = fixture();
  const result = f.engine.submit(req(), f.proof(req(), { urgent_message: true }));
  assert.equal(result.accepted, true);
  assert.match(result.acknowledgment, /^[0-9a-f-]{36}$/);
  assert.equal(result.urgent_message, true);
  assert.equal(result.reconciliation, 'pending');
  for (const raw of ['private-subject', 'beta-ballot-1', 'test-operation', 'scoped-nullifier']) {
    assert.equal(JSON.stringify(result).includes(raw), false);
  }
});
test('Repeated requests receive the same acknowledgment', async () => {
  const f = fixture();
  const proof = f.proof();
  const outcomes = await Promise.all(Array.from({ length: 100 }, () =>
    Promise.resolve().then(() => f.engine.submit(req(), proof))));
  assert.equal(outcomes.filter(x => !x.duplicate).length, 1);
  assert.equal(new Set(outcomes.map(x => x.acknowledgment)).size, 1);
});
test('Same ID with different verified subject is a conflict', () => {
  const f = fixture();
  f.engine.submit(req(), f.proof());
  assert.equal(f.engine.submit(req(), f.proof(req(), { subject: 'another' })).reason, 'REQUEST_CONFLICT');
});
test('New request cannot spend the same scoped nullifier', () => {
  const f = fixture();
  f.engine.submit(req(), f.proof());
  const op = req({ id: 'test-operation-00002' });
  assert.equal(f.engine.submit(op, f.proof(op)).reason, 'NULLIFIER_USED');
});
test('Same nullifier label can be used in a different scope', () => {
  const f = fixture();
  f.engine.submit(req(), f.proof());
  const op = req({ id: 'test-operation-00002', scope: 'beta-ballot-2' });
  assert.equal(f.engine.submit(op, f.proof(op)).accepted, true);
});
test('Reconciliation requires trusted completion and is idempotent', () => {
  const f = fixture();
  const ack = f.engine.submit(req(), f.proof()).acknowledgment;
  assert.equal(f.engine.reconcile(ack, true).reason, 'COMPLETION_REQUIRED');
  const completion = f.complete(ack);
  assert.equal(f.engine.reconcile(ack, completion).duplicate, false);
  assert.equal(f.engine.reconcile(ack, completion).duplicate, true);
  assert.equal(f.engine.submit(req(), f.proof()).reconciliation, 'complete');
  assert.equal(f.engine.publicSummary().completed, 1);
});
test('Security suspension stops new operations until pending reconciliation', () => {
  const f = fixture();
  const ack = f.engine.submit(req(), f.proof()).acknowledgment;
  f.engine.suspend();
  assert.equal(f.engine.submit(req(), f.proof()).reason, 'SECURITY_SUSPENDED');
  assert.equal(f.engine.resume().reason, 'RECONCILIATION_PENDING');
  f.engine.reconcile(ack, f.complete(ack));
  assert.equal(f.engine.resume().accepted, true);
});
test('Archive is read-only and does not create a transaction', () => {
  const f = fixture();
  const op = req({ action: 'archive.read', mode: 'archive' });
  assert.deepEqual(f.engine.submit(op, f.proof(op)), { accepted: true, read_only: true, reconciliation: 'not_required' });
  assert.equal(f.engine.publicSummary().completed, 0);
});
test('Consent, meter and license modes are independently authorized', () => {
  const f = fixture();
  for (const [action, mode] of [['consent.update','permission'], ['meter.update','permission'], ['license.accept','transaction']]) {
    const op = req({ id: 'test-operation-' + action.replace('.', '-'), action, mode });
    assert.equal(f.engine.submit(op, f.proof(op)).accepted, true);
  }
});
test('Aggregate export contains no private IDs or timestamps', () => {
  const f = fixture();
  const ack = f.engine.submit(req(), f.proof()).acknowledgment;
  f.engine.reconcile(ack, f.complete(ack));
  assert.deepEqual(f.engine.publicSummary(), { routine: 'BETA TEST ROUTINE 003', sandbox: true, completed: 1 });
});

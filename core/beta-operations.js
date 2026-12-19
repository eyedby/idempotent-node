const { randomUUID } = require('node:crypto');
const { resolveInstallation, isRecord } = require('./applet-installation');
const defaultRegistry = require('../config/applet-rules.json');
const defaultInstallation = require('../config/applet-installation.json');

const ACTIONS = Object.freeze({
  'consent.update': ['consent', 'permission'],
  'meter.update': ['meter', 'permission'],
  'license.accept': ['licenses', 'transaction'],
  'voice.vote': ['voice', 'transaction'],
  'archive.read': [null, 'archive']
});
const deny = reason => ({ accepted: false, reason });

// Isolated, in-memory beta model. The injected verifier is the TRUST boundary.
// Never use browser-controlled true/false values as verification results.
function createBetaOperations({
  registry = defaultRegistry, installation = defaultInstallation,
  verify, verifyCompletion, now = Date.now
} = {}) {
  // Snapshot configuration to avoid caller mutations while processing.
  const rules = structuredClone(registry);
  const selection = resolveInstallation(installation, rules);
  const receipts = new Map();
  const nullifiers = new Set();
  const pending = new Map();
  let suspended = false;

  function submit(request, evidence) {
    if (suspended) return deny('SECURITY_SUSPENDED');
    if (!selection.valid) return deny(selection.reason);
    if (!isRecord(request) || typeof request.id !== 'string' ||
        !/^[a-zA-Z0-9_-]{16,128}$/.test(request.id) ||
        typeof request.action !== 'string' || !Object.hasOwn(ACTIONS, request.action) ||
        !['permission', 'transaction', 'archive'].includes(request.mode) ||
        typeof request.scope !== 'string' || request.scope.length < 1 ||
        request.scope.length > 128) return deny('INVALID_REQUEST');

    const [applet, mode] = ACTIONS[request.action];
    if (request.mode !== mode) return deny('MODE_MISMATCH');
    if (applet && !selection.installed.includes(applet)) return deny('APPLET_NOT_INSTALLED');
    if (applet && rules.applets[applet].enabled !== true) return deny('APPLET_DISABLED');

    // Only allowlisted fields cross the boundary; no client-provided permission flags.
    const operation = Object.freeze({
      id: request.id, action: request.action, mode, scope: request.scope
    });
    let state;
    try {
      state = typeof verify === 'function' ? verify(evidence, operation) : null;
    } catch {
      return deny('VERIFICATION_UNAVAILABLE');
    }
    if (!isRecord(state) || state.credential_valid !== true) return deny('CREDENTIAL_REQUIRED');
    if (state.zk_proof_verified !== true) return deny('PROOF_REQUIRED');
    if (typeof state.subject !== 'string' || !state.subject ||
        !Number.isSafeInteger(state.expires_at) ||
        state.expires_at <= now()) return deny('SESSION_EXPIRED');
    if (state.consent_active !== true) return deny('CONSENT_REQUIRED');
    if (state.action_permitted !== true) return deny('ACTION_NOT_AUTHORIZED');
    if (state.operation_id !== operation.id || state.action !== operation.action ||
        state.scope !== operation.scope || state.mode !== operation.mode) return deny('PROOF_SCOPE_MISMATCH');

    if (operation.action === 'archive.read') {
      return { accepted: true, read_only: true, reconciliation: 'not_required' };
    }

    // Retry only after verification. Same scoped subject/action must own the receipt.
    const fingerprint = JSON.stringify([state.subject, operation.action, mode, operation.scope]);
    const prior = receipts.get(operation.id);
    if (prior) {
      if (prior.fingerprint !== fingerprint) return deny('REQUEST_CONFLICT');
      return { accepted: true, duplicate: true, acknowledgment: prior.acknowledgment,
        urgent_message: state.urgent_message === true, reconciliation: prior.status };
    }
    // Nullifier must be derived by the verifier, scoped to the permitted action.
    if (applet && (typeof state.nullifier !== 'string' || !state.nullifier)) return deny('NULLIFIER_REQUIRED');
    const nullifier = JSON.stringify([operation.action, operation.scope, state.nullifier]);
    if (applet && nullifiers.has(nullifier)) return deny('NULLIFIER_USED');
    if (applet) nullifiers.add(nullifier);
    const acknowledgment = randomUUID();
    const record = { fingerprint, acknowledgment, status: 'pending' };
    receipts.set(operation.id, record);
    pending.set(acknowledgment, record);
    return { accepted: true, duplicate: false, acknowledgment,
      urgent_message: state.urgent_message === true, reconciliation: 'pending' };
  }

  // Internal adapter callback; not a public or client-controlled API.
  // During suspension, already accepted operations can still reconcile.
  function reconcile(acknowledgment, evidence) {
    const record = pending.get(acknowledgment);
    if (!record) return deny('UNKNOWN_ACKNOWLEDGMENT');
    let completed;
    try {
      completed = typeof verifyCompletion === 'function' ?
        verifyCompletion(evidence, acknowledgment) : false;
    } catch {
      return deny('VERIFICATION_UNAVAILABLE');
    }
    if (completed !== true) return deny('COMPLETION_REQUIRED');
    const duplicate = record.status === 'complete';
    record.status = 'complete';
    return { accepted: true, duplicate, acknowledgment, reconciliation: 'complete' };
  }
  function suspend() { suspended = true; }
  function resume() {
    if ([...pending.values()].some(record => record.status !== 'complete')) {
      return deny('RECONCILIATION_PENDING');
    }
    suspended = false;
    return { accepted: true };
  }
  // No operation IDs, wallet IDs, raw proof, receipt or timestamps in export.
  function publicSummary() {
    return { routine: 'BETA TEST ROUTINE 003', sandbox: true,
      completed: [...pending.values()].filter(record => record.status === 'complete').length };
  }
  return Object.freeze({ submit, reconcile, suspend, resume, publicSummary });
}
module.exports = { createBetaOperations };

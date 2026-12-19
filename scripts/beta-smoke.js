// BETA TEST ROUTINE 003: offline, synthetic evidence only. No network or funds.
const assert = require('node:assert/strict');
const { generateKeyPairSync, sign, randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const registry = require('../config/applet-rules.json');
const { createWalletChallenge } = require('../core/wallet-challenge');
const { createBetaOperations } = require('../core/beta-operations');
const { createVoiceBallot } = require('../core/voice-ballot');
const { createTokeLedger } = require('../core/toke-ledger');

function runBeta() {
  let clock = 1000;
  const now = () => clock;
  const auth = createWalletChallenge({ now, ttlMs: 50, sessionTtlMs: 2000 });
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const challenge = auth.issue(publicKey);
  const signature = sign(null, Buffer.from(challenge.message), privateKey);
  const login = auth.authenticate(challenge.challenge_id, signature);
  assert.equal(login.authenticated, true);
  assert.equal(auth.authenticate(challenge.challenge_id, signature).authenticated, false);

  const rules = structuredClone(registry);
  rules.applets.voice.enabled = true;
  const operation = { id: randomUUID(), action: 'voice.vote',
    scope: 'synthetic-ballot', mode: 'transaction' };
  const proof = Symbol('trusted synthetic fixture');
  const completion = Symbol('synthetic completion');
  let consent = false;
  let completedAck;
  // This adapter is a fixture: it is not a cryptographic ZK verifier.
  const verified = () => ({
    subject: 'private-fixture', credential_valid: auth.valid(login.session),
    zk_proof_verified: true, consent_active: consent, action_permitted: true,
    expires_at: login.expires_at, operation_id: operation.id,
    action: operation.action, scope: operation.scope, mode: operation.mode,
    nullifier: 'ballot-scoped-fixture', urgent_message: true
  });
  const engine = createBetaOperations({
    registry: rules, installation: { schema_version: '0.1.0', mode: 'selected', selected: ['voice'] },
    now, verify: evidence => evidence === proof ? verified() : null,
    verifyCompletion: (evidence, acknowledgment) =>
      evidence === completion && acknowledgment === completedAck
  });
  const ballot = createVoiceBallot({ ballotId: operation.scope, opensAt: clock,
    closesAt: clock + 100, quorum: 1, approvalBps: 5001, now,
    verifyVote: evidence => evidence === proof ? {
      ...verified(), ballotId: operation.scope, choice: 'yes', vote_permitted: true
    } : null });
  assert.equal(engine.submit(operation, proof).reason, 'CONSENT_REQUIRED');
  consent = true;
  assert.equal(engine.submit(operation, true).reason, 'CREDENTIAL_REQUIRED');
  const accepted = engine.submit(operation, proof);
  assert.equal(accepted.accepted, true);
  assert.equal(ballot.cast('yes', proof).accepted, true);
  assert.equal(ballot.cast('yes', proof).duplicate, true);
  assert.equal(ballot.finalize().status, 'OPEN');

  const samples = [];
  for (let i = 0; i < 1000; i++) {
    const start = performance.now();
    const retry = engine.submit(operation, proof);
    samples.push(performance.now() - start);
    assert.equal(retry.duplicate, true);
    assert.equal(retry.acknowledgment, accepted.acknowledgment);
  }
  samples.sort((a,b) => a-b);
  const percentile = p => Number(samples[Math.ceil(p * samples.length) - 1].toFixed(4));
  engine.suspend();
  assert.equal(engine.resume().reason, 'RECONCILIATION_PENDING');
  completedAck = accepted.acknowledgment;
  assert.equal(engine.reconcile(completedAck, true).accepted, false);
  assert.equal(engine.reconcile(completedAck, completion).reconciliation, 'complete');
  assert.equal(engine.reconcile(completedAck, completion).duplicate, true);
  assert.equal(engine.resume().accepted, true);

  clock += 100;
  const finalBallot = ballot.finalize();
  assert.equal(finalBallot.total, 1);
  assert.equal(finalBallot.status, 'APPROVED');

  const rewardProof = Symbol('verified synthetic participation');
  const ledger = createTokeLedger({ budget: 10, verifyEntitlement: evidence =>
    evidence === rewardProof && engine.publicSummary().completed === 1 &&
      finalBallot.total === 1 ? { verified: true, claim_id: 'synthetic-claim',
      recipient: 'private-fixture', units: 2 } : null });
  assert.equal(ledger.reward(rewardProof).duplicate, false);
  assert.equal(ledger.reward(rewardProof).duplicate, true);
  assert.equal(ledger.summary().awarded, 2);
  auth.revoke(login.session);
  assert.equal(engine.submit(operation, proof).reason, 'CREDENTIAL_REQUIRED');

  return {
    routine: 'BETA TEST ROUTINE 003',
    environment: 'offline sandbox; synthetic credential, ZK and fulfillment evidence',
    status: 'PASS',
    wallet_signature_verified: true,
    consent_required: true,
    vote_permitted_in_fixture: true,
    duplicate_retries: 1000,
    unique_acceptances: 1,
    urgent_message: accepted.urgent_message,
    reconciliation: 'complete',
    final_ballot: finalBallot,
    reward_ledger: ledger.summary(),
    local_retry_ms: { p50: percentile(0.5), p95: percentile(0.95), p99: percentile(0.99) },
    live_mint: false,
    permanent_publication: false
  };
}
if (require.main === module) console.log(JSON.stringify(runBeta(), null, 2));
module.exports = { runBeta };

const test = require('node:test');
const assert = require('node:assert/strict');
const { createTokeLedger } = require('../core/toke-ledger');
const policy = require('../config/toke-policy.json');
function fixture(budget = 10) {
  const verified = new Map([
    ['proof-a', { verified: true, claim_id: 'a', recipient: 'local-a', units: 4 }],
    ['proof-b', { verified: true, claim_id: 'b', recipient: 'local-b', units: 7 }],
    ['conflict', { verified: true, claim_id: 'a', recipient: 'local-b', units: 4 }],
    ['negative', { verified: true, claim_id: 'c', recipient: 'local-a', units: -1 }],
    ['fraction', { verified: true, claim_id: 'd', recipient: 'local-a', units: 0.1 }]
  ]);
  return createTokeLedger({ budget, verifyEntitlement: key => verified.get(key) });
}
test('TOKE mint remains draft and issuance is disabled', () => {
  assert.equal(policy.status, 'DRAFT_NOT_MINTED');
  assert.equal(policy.live_issuance_enabled, false);
  assert.equal(policy.mint.max_supply, null);
  assert.equal(policy.rules.purchased_voting_authority, false);
});
test('Verified entitlement earns funded integer reward', () => {
  const ledger = fixture();
  assert.deepEqual(ledger.reward('proof-a'), { accepted: true, duplicate: false, units: 4 });
  assert.equal(ledger.balance('local-a'), 4);
  assert.equal(ledger.summary().reserved_remaining, 6);
});
test('Repeated claim does not disburse twice', () => {
  const ledger = fixture();
  for (let i = 0; i < 100; i++) assert.equal(ledger.reward('proof-a').duplicate, i !== 0);
  assert.equal(ledger.balance('local-a'), 4);
  assert.equal(ledger.summary().unique_claims, 1);
});
test('Conflicting claim cannot change recipient', () => {
  const ledger = fixture();
  ledger.reward('proof-a');
  assert.equal(ledger.reward('conflict').reason, 'CLAIM_CONFLICT');
  assert.equal(ledger.balance('local-b'), 0);
});
test('Unfunded reward is refused', () => {
  const ledger = fixture();
  ledger.reward('proof-a');
  assert.equal(ledger.reward('proof-b').reason, 'INSUFFICIENT_RESERVE');
  assert.equal(ledger.summary().reserved_remaining, 6);
});
test('Missing or self-reported entitlement is refused', () => {
  const ledger = fixture();
  assert.equal(ledger.reward({ verified: true, units: 4 }).reason, 'ENTITLEMENT_REQUIRED');
  assert.equal(ledger.reward('bad').reason, 'ENTITLEMENT_REQUIRED');
});
test('Negative and fractional amounts are refused', () => {
  const ledger = fixture();
  assert.equal(ledger.reward('negative').reason, 'ENTITLEMENT_REQUIRED');
  assert.equal(ledger.reward('fraction').reason, 'ENTITLEMENT_REQUIRED');
});
test('Invalid budgets are rejected', () => {
  for (const budget of [-1, 1.5, NaN, Infinity, '10']) {
    assert.throws(() => fixture(budget));
  }
});
test('Verification exception cannot award rewards', () => {
  const ledger = createTokeLedger({ budget: 10, verifyEntitlement: () => { throw Error(); } });
  assert.equal(ledger.reward('proof-a').reason, 'VERIFICATION_UNAVAILABLE');
  assert.equal(ledger.summary().awarded, 0);
});
test('Aggregate ledger export does not identify a recipient', () => {
  const ledger = fixture();
  ledger.reward('proof-a');
  const out = JSON.stringify(ledger.summary());
  assert.equal(out.includes('local-a'), false);
  assert.equal(out.includes('proof-a'), false);
  assert.equal(ledger.summary().reserved_remaining + ledger.summary().awarded, 10);
});

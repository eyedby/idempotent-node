const test = require('node:test');
const assert = require('node:assert/strict');
const { runBeta } = require('../scripts/beta-smoke');
test('Offline end-to-end smoke: signature, consent, vote, retry, suspension, reconciliation, reward, logout', () => {
  const result = runBeta();
  assert.equal(result.status, 'PASS');
  assert.equal(result.duplicate_retries, 1000);
  assert.equal(result.unique_acceptances, 1);
  assert.equal(result.final_ballot.total, 1);
  assert.equal(result.reward_ledger.awarded, 2);
  assert.equal(result.live_mint, false);
  assert.equal(result.permanent_publication, false);
  for (const label of ['private-fixture','synthetic-claim','ballot-scoped-fixture']) {
    assert.equal(JSON.stringify(result).includes(label), false);
  }
});

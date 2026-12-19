const test = require('node:test');
const assert = require('node:assert/strict');
const { createVoiceBallot } = require('../core/voice-ballot');
function fixture(quorum = 2) {
  let time = 100;
  const authentic = new Map();
  const ballot = createVoiceBallot({ ballotId: 'beta-vote-1', opensAt: 100,
    closesAt: 200, quorum, approvalBps: 5001,
    now: () => time, verifyVote: evidence => authentic.get(evidence) });
  function vote(nullifier, choice, extra = {}) {
    authentic.set('proof', { credential_valid: true, zk_proof_verified: true,
      consent_active: true, vote_permitted: true, expires_at: 200,
      ballotId: 'beta-vote-1', nullifier, choice, ...extra });
    return ballot.cast(choice, 'proof');
  }
  return { ballot, vote, time: n => { time = n; } };
}
test('Vote cannot be cast before start or after deadline', () => {
  const f = fixture();
  f.time(99); assert.equal(f.vote('a','yes').reason, 'BALLOT_NOT_OPEN');
  f.time(200); assert.equal(f.vote('a','yes').reason, 'BALLOT_CLOSED');
});
test('Client cannot self-certify voting authority', () => {
  assert.equal(fixture().ballot.cast('yes', { vote_permitted: true }).reason, 'VOTE_NOT_AUTHORIZED');
});
test('Valid credential cannot override individual consent', () => {
  const f = fixture();
  assert.equal(f.vote('a','yes', { consent_active: false }).reason, 'VOTE_NOT_AUTHORIZED');
});
test('Vote proof must identify correct ballot and choice', () => {
  const f = fixture();
  assert.equal(f.vote('a','yes', { ballotId: 'other' }).reason, 'VOTE_NOT_AUTHORIZED');
  assert.equal(f.vote('a','yes', { choice: 'no' }).reason, 'VOTE_NOT_AUTHORIZED');
});
test('Duplicate ballot replay is counted once', () => {
  const f = fixture(1);
  assert.equal(f.vote('a','yes').duplicate, false);
  assert.equal(f.vote('a','yes').duplicate, true);
  assert.equal(f.vote('a','no').reason, 'NULLIFIER_USED');
  f.time(200);
  assert.equal(f.ballot.finalize().total, 1);
});
test('Live vote counts are not disclosed', () => {
  const f = fixture();
  f.vote('a','yes');
  assert.deepEqual(f.ballot.finalize(), { status: 'OPEN' });
});
test('No participation or insufficient quorum produces DNF', () => {
  const f = fixture();
  f.time(200);
  assert.equal(f.ballot.finalize().status, 'DNF');
  const g = fixture();
  g.vote('a','yes');
  g.time(200);
  assert.equal(g.ballot.finalize().proposal_approved, false);
});
test('Tie and only abstentions produce DNF', () => {
  for (const [a,b] of [['yes','no'],['abstain','abstain']]) {
    const f = fixture();
    f.vote('a',a); f.vote('b',b); f.time(200);
    assert.equal(f.ballot.finalize().status, 'DNF');
  }
});
test('Approved outcome is aggregate, stable and independent of balances', () => {
  const f = fixture();
  f.vote('a','yes', { toke_balance: 0 });
  f.vote('b','yes', { toke_balance: 1 });
  f.vote('c','no', { toke_balance: 1000000 });
  f.time(200);
  const expected = { status: 'APPROVED', yes: 2, no: 1, abstain: 0, total: 3, proposal_approved: true };
  assert.deepEqual(f.ballot.finalize(), expected);
  assert.deepEqual(f.ballot.finalize(), expected);
  assert.equal(f.vote('d','no').reason, 'BALLOT_CLOSED');
});
test('Rejected proposal does not authorize change', () => {
  const f = fixture();
  f.vote('a','no'); f.vote('b','no'); f.time(200);
  assert.equal(f.ballot.finalize().status, 'REJECTED');
  assert.equal(f.ballot.finalize().proposal_approved, false);
});

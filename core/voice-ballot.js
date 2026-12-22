const { isRecord } = require('./applet-installation');

// Local sandbox: one verified scoped nullifier per ballot, one vote.
// Time, quorum and threshold are required test inputs, not ratified Charter law.
function createVoiceBallot({ ballotId, opensAt, closesAt, quorum,
  approvalBps, verifyVote, now = Date.now } = {}) {
  if (typeof ballotId !== 'string' || !ballotId ||
      !Number.isSafeInteger(opensAt) || !Number.isSafeInteger(closesAt) ||
      closesAt <= opensAt || !Number.isSafeInteger(quorum) || quorum < 1 ||
      !Number.isSafeInteger(approvalBps) || approvalBps < 5001 || approvalBps > 10000 ||
      typeof verifyVote !== 'function') throw new TypeError('INVALID_BALLOT_CONFIG');
  const votes = new Map();
  let outcome = null;
  const deny = reason => ({ accepted: false, reason });
  function cast(choice, evidence) {
    if (outcome || now() >= closesAt) return deny('BALLOT_CLOSED');
    if (now() < opensAt) return deny('BALLOT_NOT_OPEN');
    if (!['yes', 'no', 'abstain'].includes(choice)) return deny('INVALID_CHOICE');
    let state;
    try { state = verifyVote(evidence, Object.freeze({ ballotId, choice })); }
    catch { return deny('VERIFICATION_UNAVAILABLE'); }
    if (!isRecord(state) || state.credential_valid !== true ||
        state.zk_proof_verified !== true || state.consent_active !== true ||
        state.vote_permitted !== true || state.ballotId !== ballotId ||
        state.choice !== choice || typeof state.nullifier !== 'string' ||
        !state.nullifier || !Number.isSafeInteger(state.expires_at) ||
        state.expires_at <= now()) return deny('VOTE_NOT_AUTHORIZED');
    if (votes.has(state.nullifier)) {
      // Voter can retry the same ballot position; no second count or position change.
      return votes.get(state.nullifier) === choice ?
        { accepted: true, duplicate: true } : deny('NULLIFIER_USED');
    }
    votes.set(state.nullifier, choice);
    return { accepted: true, duplicate: false };
  }
  function finalize() {
    if (outcome) return { ...outcome };
    if (now() < closesAt) return { status: 'OPEN' };
    let yes = 0, no = 0, abstain = 0;
    for (const choice of votes.values()) {
      if (choice === 'yes') yes++;
      else if (choice === 'no') no++;
      else abstain++;
    }
    const decisive = yes + no;
    const status = votes.size < quorum || decisive === 0 || yes === no ? 'DNF' :
      BigInt(yes) * 10000n >= BigInt(decisive) * BigInt(approvalBps) ?
        'APPROVED' : 'REJECTED';
    outcome = Object.freeze({ status, yes, no, abstain,
      total: votes.size, proposal_approved: status === 'APPROVED' });
    return { ...outcome };
  }
  // No live ballot results or voter identifiers are disclosed.
  return Object.freeze({ cast, finalize });
}
module.exports = { createVoiceBallot };

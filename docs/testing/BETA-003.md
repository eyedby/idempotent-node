# BETA TEST ROUTINE 003 — Local sandbox

Status: implemented and tested locally; not approved for production.
Base: beta-002-applet-registry (6cd1975).
The main branch, deployed server, AR.IO records and real wallets remain unchanged.

## Run

Node.js 24 was used for this verification. No npm dependency install, API
token, wallet seed, network request or funding is needed.

```sh
npm test
npm run beta
```

The beta command generates a temporary Ed25519 key pair, checks an actual
signature, then exercises a synthetic consent, voting, acknowledgment,
security suspension, reconciliation and rewards flow. It returns aggregate
results and local retry timings only. It is not a Phantom login or a ZKP
integration. Never import the fixture verifier into a public request handler.

## Components

- `core/applet-installation.js`: independently validates all/none/selected
  installation; rejects malformed registry, conflicts and unknown applets.
- `core/permissions.js`: original default-deny evaluator retained. No new
  live action is enabled.
- `core/wallet-challenge.js`: one-time signed challenge, audience, fixed
  expiry, session TTL and explicit revocation (ephemeral key pair in tests).
- `core/beta-operations.js`: separate permission/transaction/archive modes,
  applet installation and enable checks, trusted verifier interface, scoped
  replay detection, opaque acknowledgments, security suspension and completion
  reconciliation. Models authorization only; it does not execute external
  licenses, meters, consent changes, or archive reads.
- `core/voice-ballot.js`: time window, one scoped nullifier per single-choice
  ballot, duplicate suppression, quorum, configurable approval threshold,
  aggregate final result, DNF on ties or insufficient participation.
- `core/toke-ledger.js`: funded integer reward ledger with trusted entitlement
  verification, unique claim detection, no duplicate compensation, no negative
  or fractional awards. Independent of ballot choice and gas.
- `config/toke-policy.json`: draft metadata, mint fields explicitly unset,
  issuance disabled. It creates no tokens and does not enforce on-chain policy.

## Verified result

2026-12-19, Node.js v24.24.0: 75 tests passed, zero failures.
The smoke test accepted one synthetic operation and treated 1,000 retries
as duplicates; one final ballot and one synthetic reward of 2 integer units
from a 10-unit reserve (8 remaining). No real asset or archive publication.
The local retry p50/p95/p99 are measured per run; they exclude RPC, network,
actual ZK verification, persistent writes, and chain finality.

## Boundaries and pending integration

All added runtime state is in memory; restart loses it. Concurrent calls
are serialized only within a single JS process. Multi-process or restarted
workers require a durable atomic uniqueness/transaction store, outbox and
chain reconciliation before any real-world irreversible effect.

Trusted credential, scoped nullifier, consent, completion and entitlement
results are synthetic in tests. No production adapter for AMOK, Solana/SNS,
AR.IO or a ZK proof system is implemented. Wallet sessions are a stand-alone
challenge demonstration and currently are not identity-bound to a production
credential. The ballot and receipt engines are orchestrated by the smoke
fixture, not yet a single atomic production operation. Unknown or malformed
production proof interfaces must fail closed.

Production also needs wallet-origin binding, credential lifecycle, idle
timeout policy, rate limits, persistent session/revocation handling, replay
protection across workers, audited key management and data retention. Public
aggregate publication requires privacy thresholds and batching, not live
exposure of even synthetic counters. A real wallet can be linkable on its
public chain.

Illustrative ballot quorum/threshold, 120-second challenge and 300-second
session defaults are beta choices, not Charter rules. No automatic penalties,
token burns, voting weights, 30-day extension rules or mint authorities have
been authorized by this code. No mint supply or transferability has been
selected. No funds or financial promises are created.

Do not deploy the beta modules as public APIs until production boundaries
are implemented and independently tested. The original HTTP server stays
unchanged and does not use the fixture.

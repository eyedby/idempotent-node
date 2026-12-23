# BETA TEST ROUTINE 007 — Extension to authentication to applet to storage

Development checkpoint: December 23, 2026. **Offline integration fixture; not a production deployment.**

## Run

Requires Node.js 22 or later (verified with Node 24.24.0). No npm dependencies, real wallets, API credentials, RPC endpoints, Docker, or external network access are required. The two test HTTP servers listen on ephemeral IPv4 loopback ports and close after each test. The runner uses generated keys only. Do not deploy the harness to a public server.

```sh
npm run beta:007
npm test
```

The existing 125 tests passed before the change. The new suite passed 39 tests; the combined suite passed 164 tests with no failures in the development workspace. This is not a production or independent security certification. Test results are reproducible locally; timings vary.

## Test boundary

| Layer | Exercised in Beta 007 | Not established by this suite |
| --- | --- | --- |
| Browser extension | Actual Beta 006 Chromium and Firefox `makeEngine` state logic loaded in a Node VM; neither connected state nor AMOK label establishes server authority | Browser installation, full DOM, extension privileges, transport to server, Safari conversion, device-bound keys |
| Authentication | Actual Beta 004 loopback HTTP wallet service and real Ed25519 challenge signing/verification with ephemeral keys | Phantom, live Solana RPC, production session storage |
| AMOK | Existing synthetic enrollment and balance model; repeated enrollment, consent, reauthentication and expiry | Actual mint, token transfer/burn, real ZKP |
| Applet | Existing Beta 003 `createBetaOperations` and `createVoiceBallot`; private in-process verifier fixture binds approved request to authenticated wallet, session, choice and scope | Production ZK verifier, browser-to-node protocol, separate end-to-end flows for other applets |
| Publication | Local Ed25519-signed aggregate envelope and actual loopback POST; fixture authorizes one ephemeral publisher | Turbo API interoperability, valid ANS-104 encoding, Arweave data item ID, billing, real bundling or network submission |
| Retrieval | Real loopback GET; SHA-256 comparison and signature verification against the separately held expected publisher key and envelope digest; simulated settlement status | Independent gateway, on-chain finality, signed application release manifest, ANT/SNS resolution |
| Reconciliation | Exact internally generated proof from verified fixture retrieval (or local privacy suppression); retry returns same acknowledgment | Durable state, crash recovery, multi-node concurrency, external auditing |

The harness deliberately does not change Beta 006 extension manifests, production server entry point, default registry, token settings, or any live credentials. The private in-process bridge is **test scaffolding**, not a secure production browser or device transport. The `zk_proof_verified` flag is generated strictly by the trusted fixture, not by an actual proof system. It is never accepted from the client. The envelope format is explicitly `idempotent-fixture-v1` and its SHA-256-derived IDs are local fixture IDs; the `/bundler/fixture/items` path is intentionally not a claim about the Turbo API.

## Pipeline

1. Connect the panel state machine; a simulated connected label alone cannot authorize a request.
2. Issue and verify an actual Ed25519 challenge via the existing HTTP service. Enroll synthetic AMOK only after explicit consent.
3. Review a single exact My Voice vote. Establish a private fixture approval bound to current session, wallet, operation ID, choice and ballot scope. Reject crossed scope, replaced or withdrawn approval, expiry, missing AMOK and wrong signer.
4. Submit to the existing applet permission model. A scoped nullifier prevents an additional vote; retries with the same exact intent return the original acknowledgment. A conflicting intent is refused. The panel has illustrative local limits, not a production server spending ledger.
5. Close the ballot. Before closure no result publication is allowed. Publish only the aggregate outcome, never individual vote data, wallet addresses, session tokens, proof inputs, nullifiers or acknowledgments. Approval, rejection and DNF are distinct.
6. For this test only, suppress aggregates with fewer than two participants; this example threshold is neither a ratified Charter policy nor a guarantee of anonymity. Reconcile a suppressed outcome internally, without a claim of external publication.
7. Serialize once and sign with a dedicated generated publication key. POST identical bytes on retry; receipt loss must not create another item. Acceptance is not settlement.
8. Retrieve the exact item. Check the SHA-256 of the complete signed envelope, verify publisher signature, and require the fixture settlement state. Reject altered bytes even with HTTP 200. A second independent attempt returns an idempotent completion. Accepted in-flight work may reconcile after logout or security suspension; a suspended node does not accept new work.

## Security and retry checks

- Connection without identity; identity without connection; incorrect key; foreign HTTP origin; missing AMOK; enrollment without consent; repeat enrollment; disconnect; reauthentication; expiry.
- Forged flags; wrong wallet or scope; approval replacement and revocation; disabled/unknown applet; local throttle and meter off; repeat and conflicting requests; scoped nullifier; 1,000 same-request retries.
- Pre-close and small aggregate suppression; empty ballot; tie/DNF; rejected proposal; exact public-field allowlist; local-only terminal reconciliation for suppressed results.
- Unsigned/foreign-signed uploads; temporary storage failure; lost acknowledgment; pending settlement; corrupt retrieval; fake completion; repeat reconciliation; logout and suspend/resume with pending work.

## Next gate: actual network interoperability

No real writes are performed by Beta 007. Before publishing outside the sandbox, implement and verify a real ANS-104 adapter using the upstream SDK and the deployed service's `/bundler/api-docs/`, use a separately funded allowlisted publisher with server-enforced limits, persist operation/outbox and nullifier state across process restarts, bind client proof and consent cryptographically to a production identity/session and intent, and validate reconciliation against independent gateway retrieval and network confirmation. Only public aggregate records that pass a deliberate disclosure policy should be admitted. Review public signer linkability and metadata, and test browser installation and release-integrity verification separately. Do not provision mainnet keys or configure the master ANT for this test.

References:
- https://github.com/ArweaveTeam/arweave-standards/blob/master/ans/ANS-104.md
- https://docs.ar.io/build/extensions/bundler/
- https://docs.ar.io/build/upload/bundling-services

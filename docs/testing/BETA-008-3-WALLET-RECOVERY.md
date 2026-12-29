# BETA TEST ROUTINE 008.3 — wallet connection recovery

## Scope
Based on the existing GoDaddy 0.8.2 hosted-preview branch. The server's verification, AMOK mint configuration, CSP, gateway restrictions, session/challenge timeouts and authorization logic are unchanged; version strings are updated. No token distribution, persistent SQL migration, Arweave signing, or production publication.

## Field observation
A hosted wallet authenticated and passed AMOK verification. A second wallet independently returned verified=true, eligible=false through the read-only Solana adapter. Later browser attempts produced HTTP 201 (pair creation), 200 (challenge), and 200 (cancel), with no authenticate request and a generic provider error. Original root and /connect/ paths both reproduced the failure. The cause within the actual wallet/browser is not yet confirmed.

## Changes
- Keep direct Phantom and Solflare connection options as explicit fallbacks.
- Discover installed Solana-mainnet Wallet Standard providers via the registration protocol; let the user choose a compatible account when the provider returns multiple accounts.
- Show the candidate address before signing; check the selected account before and after signing.
- Cancel incomplete browser pairs; revoke server-side browser sessions on account change/disconnect or explicit logout. If revocation fails, the existing short expiration remains authoritative.
- Label the failed stage and safely expose numeric provider error codes; never display raw provider error objects, challenge messages or tokens.
- Refuse unexpected signature lengths or changed signed message bytes; retain server-side Ed25519 and AMOK checks.
- No automatic retry or transaction request; no broadening of CSP or origin rules.

## Automated validation
18 existing hosted authentication API tests and 9 new frontend lifecycle tests were executed locally on Node.js 24 (27 passed). Frontend tests use a controlled DOM and wallet-provider doubles; the existing suite generates real local Ed25519 signatures. These are not live browser/provider tests. Run the full repository suite in Codespaces before importing:
```sh
npm ci
npm run build
npm test
```

## Hosted acceptance criteria
Import the separate recovery branch into preview only after tests pass. With the GoDaddy share link and a compatible wallet, try a fresh original-wallet sign-in, disconnect, reconnect, then select a separate empty Solana account. Verify the actual address and AMOK eligibility result. If signing fails, record the stage and numeric code; do not share credentials or full provider objects. Temporarily disabling an unrelated extension is an optional reversible diagnostic, not a proven fix. Preserve the 0.8.2 source branch for rollback. Browser extension endpoint and production domain routing remain a separate task.

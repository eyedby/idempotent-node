# BETA TEST ROUTINE 004 — Connection-bound wallet enrollment
Status: local sandbox, not production or live blockchain issuance.

## Flow
1. Connect user-controlled Phantom Solana wallet, or select/create another account in the wallet's own interface.
2. Sign an expiring, one-use challenge. The server verifies actual Ed25519 signature bytes.
3. In this fixture, an existing simulated AMOK holder receives "Wallet accepted". An unregistered wallet receives "Add this wallet for AMOK".
4. Explicit enrollment consent creates an in-memory account; assigns one simulated AMOK and consumes a second simulated unit as a burn after a reserve check. Retries/reconnects do not repeat enrollment. Multiple distinct wallets can enroll and connect; no human uniqueness is established.
5. The application handoff is enabled only while the session and sandbox AMOK holding are valid. The link opens the public AR.IO archive, which is not itself access-controlled by NODE. No private parameters are attached.
6. Disconnect, account change or session expiry clears authority. A new signature is required. The browser's page-close/disconnect report is best effort; server TTL bounds remaining authority.

## Run
Requires Node.js with built-in fetch, crypto and the test runner (Node 22+).
- npm test
- npm run wallet:beta
- Open http://127.0.0.1:3001/ in a local desktop browser with Phantom. This sandbox is bound to loopback and expects localhost Host/Origin. It will not work unchanged via a Codespaces forwarded domain or GoDaddy preview, and must not be exposed publicly.
- Connect, approve a **message signature** only, inspect the explicit sandbox AMOK consent, enroll, test handoff and disconnect. A fresh run forgets the sandbox ledger.
- No wallet key or wallet seed belongs in NODE or its configuration.

The server and signature flow are automated-tested using ephemeral Ed25519 test keys. Real Phantom UI behavior has not been verified yet. The user must never be asked to sign a transfer/transaction merely to log in.

## Read-only adapter
core/amok-balance.js checks one configured mint by getTokenAccountsByOwner,
sums matching initialized accounts in integer base units, excludes frozen
accounts, and distinguishes RPC failure from verified zero. Endpoint and mint
must be trusted server configuration, never supplied by a browser.
Tests use synthetic RPC fixtures only. This adapter is not wired into the
sandbox issuance ledger; it cannot authorize live operations in this beta.

## Live blockers
- Verify AMOK mint, program, decimals, issuer authority and approved testnet funding.
- Establish durable atomic wallet enrollment and a retry-safe burn/grant
  transaction or reconciliation protocol before broadcast. A fresh process
  loses the current sandbox ledger; it is not a real duplicate-payment control.
- Enable real balance verification and recheck eligibility for sensitive actions.
- Decide how to limit reward abuse (wallet uniqueness is not person uniqueness).
  Welcome TOKE allocation is not implemented.
- Add real ZKP verification, scoped consent, wallet-provider compatibility,
  production rate limiting, audited session handling and logging minimization.
- Verify AR.IO destination and proper trust boundary; public content remains public.
- Keep real minting, burning, transfers and publication disabled until reviewed.

# BETA TEST ROUTINE 010 — My Funds

Date: 2027-01-02
Branch: deploy/beta010-my-funds
Baseline commit: 6db7f4d

## Verified results

- TEST 01: PASS — 74 automated tests, zero failures.
- TEST 02: PASS — Git checkpoint verified.
- TEST 03: PASS — TOKE applet registered and disabled.
- TEST 04: PASS — TOKE permission pending.
- TEST 05: PASS — AMOK wallet eligible and account active.
- TEST 06: PASS — Database table relationships verified.
- Chrome KeepAIon extension 0.8.2 restored.
- Phantom direct connection: PASS.
- Phantom Wallet Standard connection: PASS.
- Live AMOK credential verification: PASS.
- IDEMPOTENT connectivity: HTTP 200.
- Workspace cleanup: PASS.

## TEST 07 — In progress

- AMOK mint environment configuration restored.
- Live wallet authentication successful.
- AMOK credential verified.
- Applet permissions remain separate.
- Live MySQL connectivity remains unverified.
- Live TOKE permission enforcement remains unverified.
- Expected TOKE access: DENIED.
- Server currently stopped.

## Outstanding items

- Verify live MySQL registry connectivity.
- Complete live applet permission enforcement test.
- Implement initial 5 TOKE allocation.
- Private AR.IO gateway deployment deferred.

## Security safeguards

- No wallet resets or token transfers.
- No database changes authorized during testing.
- No credentials recorded in documentation.
- Preserve previous testing records and archives.
- Fail closed when verification is unavailable.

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

## Secure database connectivity — 2027-01-02

- Direct remote MySQL TLS handshake: FAILED (HANDSHAKE_NO_SSL_SUPPORT).
- Direct connection without TLS was not attempted.
- SSH host identity and key authentication: PASS.
- Encrypted localhost SSH forwarding: PASS.
- Initial tunnel became unresponsive.
- Tunnel restarted with keepalive monitoring and diagnostic logging.
- Three consecutive MySQL connection tests: PASS.
- Live TOKE applet registry lookup: PASS.
- Live three-table registry reconciliation: PASS.
- Existing registry and permission engine integration: PASS.
- Authorization result: permitted=false, reason=APPLET_DISABLED.
- AMOK verification input simulated for isolated permission test.
- No database records or permissions modified.
- No application code modified.

### Outstanding

- Full authenticated browser-to-server applet authorization.
- Long-term SSH tunnel stability.
- Remove temporary remote MySQL IP authorization.
- Initial 5 TOKE distribution remains unimplemented.

## BETA 010 — Live testing completed 2027-01-02

- Automated tests: 77 passed, 0 failed.
- Independent read-only registry safeguards implemented.
- Code checkpoint: 248bb64.
- SSH tunnel survived application interruption.
- Application restarted successfully in read-only registry mode.

### TEST 07 — PASS

- Live Phantom wallet authentication successful.
- AMOK credential verified.
- Authenticated TOKE applet request submitted.
- HTTP 403 returned as expected.
- Authorization reason: APPLET_DISABLED.
- Public IDEMPOTENT gateway: HTTP 200.
- AMOK eligibility does not override applet restrictions.

### TEST 08 — PASS

Post-test database inspection matched original state:

- AMOK status: eligible.
- Account status: active.
- Applet code: TOKE.
- Applet enabled: 0.
- Permission status: pending.
- All five inspected fields unchanged.

### Remaining milestones

- Live granted-access authorization test.
- Initial 5 TOKE allocation.
- Long-term SSH tunnel stability.
- Remove temporary remote MySQL IP authorization.
- Private AR.IO gateway deployment deferred.


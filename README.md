# idempotent-node
# IDEMPOTENT

### Truce, Not Surrender.

**Your data. Your terms. Your voice.**

IDEMPOTENT is an emerging open-source initiative exploring a different relationship between individuals, technology and commerce.

Participation should be negotiated, not presumed. Identity verification should not require unnecessary disclosure. Consent should never be mistaken for surrender.

## Coming Attractions

- **My Consent** — Continuing control over permissions.
- **My Meter** — Negotiated and measurable data usage.
- **My Licenses** — Defined terms, compensation and limitations.
- **My Voice** — Collective governance, protected dissent and arbitration.
- **AMOK** — Privacy-preserving credential and consent enforcement.

## Architectural Principles

- Privacy partitioning — RFC 9614.
- Least privilege and default-deny permissions.
- Open standards and replaceable infrastructure.
- Transparent rules and accountable governance.
- Reproducible testing before deployment.

## Latest development checkpoint — December 28, 2026

**BETA TEST ROUTINES 001–008 — 181 automated tests passed, zero failed.**

Beta 007 verified the offline authorization and storage reconciliation pipeline.

Beta 008 demonstrated live wallet authentication, on-chain AMOK credential verification, and HTTP 200 responses from the private AR.IO gateway and idempotent.ar.io. The combined gateway check took 382 ms in one observed sample.

No token transfers, production applet execution or permanent publication occurred.

- [Beta 007 testing report](docs/testing/BETA-007-PIPELINE.md)
- [Beta 008 live testing report](docs/testing/BETA-008-LIVE-CONNECT.md)
- [Beta 008 source](browser/beta008/README.md)

## Earlier development checkpoint — Beta 006

**BETA TEST ROUTINES 001–006 — 125 automated tests passed, 0 failed**

Development checkpoint: December 22, 2026. Version 0.1.0 remains a development sandbox, not a production release.

| Routine | Scope | Validation |
| --- | --- | --- |
| 001 | Node.js foundation | Runtime and hosted preview |
| 002 | Applet registry and permissions | Default-deny behavior and adverse-input tests |
| 003 | Consent, voting, reconciliation and TOKE rewards | Offline integration and retry-safe sandbox behavior |
| 004 | Wallet session and AMOK enrollment | Ed25519 challenge verification and simulated enrollment |
| 005 | Browser control panel | Scoped consent, session expiry, limits and refusal scenarios |
| 006 | Browser components and connection diagnostics | Automated local HTTP tests and live GoDaddy/Cloudflare delivery comparison |

The combined regression suite passed all 125 tests in both the development workspace and GitHub Codespaces. These are local test results, not a GitHub Actions or independent security certification.

### Testing improvements

- Strict credential and proof inputs, explicit consent, scoped permissions and default refusal.
- Duplicate request replay, conflicting intent, expired sessions and repeated reward-claim tests.
- Real cryptographic challenge-signature verification using ephemeral test keys; simulated credentials, token operations and reconciliation.
- Real HTTP diagnostic measurements, content recognition, SHA-256 comparison, timeout handling and controlled browser-cache tests.
- Minimal-permission Chromium and Firefox extension source; Safari conversion and real-browser installation testing remain outstanding.

### First live integrity finding

On December 22, 2026, the hosted Beta 006 diagnostic returned HTTP 200 and the expected build marker in all six measured samples. The GoDaddy disk file matched the original SHA-256, but browser probe responses contained 1,114 extra bytes and fresh responses had different hashes. Live page inspection found Cloudflare-injected scripts, consistent with delivery-layer rewriting rather than a change to the stored file. This is not proof of malicious interception or script execution.

**A successful HTTP response is not proof of exact content integrity. Verification is not authorization.**

See the [Beta 006 testing and integrity report](docs/testing/BETA-006-BROWSER-INTEGRITY.md).

### Reproduce the tests

Requires Node.js 22 or later. From the repository root:

```bash
npm test
npm run beta
npm run wallet:beta
```

- [Beta 003 — integration test report and limits](docs/testing/BETA-003.md)
- [Beta 004 — wallet sandbox and limitations](docs/testing/BETA-004-WALLET.md)
- [Beta 006 — browser installation and diagnostic guide](browser/beta006/README.md)
- [Live public connection diagnostic](https://beta.keepaion.com/connection-test.html)

The existing hosted Node.js service is unchanged. Wallet, credential, proof, rewards and voting fixtures must not be mistaken for live ledger integration. No real token issuance, burning, transfers or permanent publication occur during these tests.

### Earlier planned release-verification work

Independent, fail-closed release verification using a trusted public key and a signed manifest, followed by AR.IO and SNS delivery comparisons, cross-browser installation checks and automated GitHub CI. A verified release alone does not grant access or authorize an action.

## Our Philosophy

Price is not value.

Authentication is not consent.

Cooperation is not surrender.

**Coming when it's tested and ready.**


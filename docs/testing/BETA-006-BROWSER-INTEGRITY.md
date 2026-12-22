# BETA TEST ROUTINES 005 / 006 — browser and connection checkpoint

## Source and operation
- browser/beta005/control-panel.html: original deployed sandbox.
- browser/beta006: browser-extension packages, standalone diagnostic HTML, build source, reference hashes and tests. Follow its README.md for installation and deployment.
- Existing Node.js and wallet engines are unchanged. No live issuance, token transfer, wallet connection, ZKP or authentication is performed by these pages.
- Run all Node tests from the repository root with npm test. The 36 diagnostic tests can also be run independently: node --test browser/beta006/tests/beta006.test.cjs
- Regenerate the standalone page using python3 browser/beta006/build-page.py. Recompute the published checksum after intentional changes.

## Observed public baseline (2026-12-22)
- Browser Chrome: HTTPS secure context, correct build marker, HTTP 200 for all six distinct request samples.
- Normal browser cache: 313.3, 2.2 and 1.9 ms (the last two reused the same Ray ID; not independent origin requests).
- Bypass browser cache: 643.9, 324.1 and 180.4 ms; median 324.1 ms.
- The original HTML and the disk file on the hosting origin matched (16,519 bytes; SHA-256 a07f88f3ac1fa91360784eaae6e97367bd4d07812605916af2357ec3dbf7a4b9).
- Received probe bodies were 17,633 bytes, with changing hashes on fresh requests. Inspection of the live HTML DOM found a Cloudflare challenge-related script and a Cloudflare Insights beacon. The first observed extra script's length including script tags equals the 1,114-byte difference. These observations are consistent with delivery-layer modification, not proof of an attack or execution of injected scripts.
- Build-marker MATCH intentionally does not imply exact-byte integrity. Compare the response SHA-256 independently.
- Raw personal diagnostic exports, timestamps per request, and request correlation IDs are intentionally excluded from Git.

## Next
Independent signed-release verification (proposed Beta 007), public AR.IO and SNS delivery comparison, actual extension installation tests on target browsers, and native Safari packaging. Do not claim production security, browser compatibility certification or live ledger integration based on automated fixtures.

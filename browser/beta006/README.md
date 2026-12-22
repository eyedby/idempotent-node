# IDEMPOTENT — BETA TEST ROUTINE 006
Build marker: 006-connection-20261221. This is a standalone browser sandbox and a public test page; no production changes.

## First test: GoDaddy / Cloudflare
1. Keep the existing Beta 005 index.html in beta.keepaion.com unchanged.
2. Upload **connection-test.html** from this ZIP into that same directory.
3. Visit https://beta.keepaion.com/connection-test.html in the browser. The standalone HTML outside this ZIP is identical; rename it to connection-test.html before uploading.
4. Click Run test (3 requests by default). Verify HTTP 200 and MATCH. Note navigation metrics and compare SHA-256 to SHA256SUMS.txt.
5. Optionally check the export checkbox to include timestamps and CF-Ray IDs, then Save local JSON. Correlate with Cloudflare. Compare on phone using cellular and on desktop. Chrome Developer Tools is optional.
6. A local file can show UI but cannot perform network probes. Serve with HTTPS or use the loopback-only local fixture for development.

## SNS / AR.IO comparison
The .sns name is a Solana Name Service record; it does not by itself serve HTML. Do not mistake wallet resolution for web resolution. First verify a public HTTPS copy of this exact file (GoDaddy, or an AR.IO/Arweave gateway URL after uploading). The SNS documentation lists a **url** website record and an **ARWV** Arweave record; use the record and web resolver that your actual SNS management interface supports. Verify the final HTTPS address in the browser. Do not change SOL/ETH wallet records or a production name's existing records. Prefer a dedicated test subdomain/name, or record the existing value so the test can be reversed. On permanent storage, upload only this public fixture; never put real credentials in it. No transaction is made by the test page, and an Ethereum account is not an Arweave file identifier.

Visit the resolved content URL and run the same 3 requests. The browser tests the final host; SNS resolution or an intermediate redirect may not appear in navigation timing, and a .sns wallet record is not an HTTP endpoint. The same final URL on two routes does not prove distinct origin infrastructure. A direct gateway copy uses a gateway's infrastructure, not necessarily GoDaddy. Compare final host, page timing, response status and body SHA-256. CDN caching, compressed responses, browser connection reuse, and gateway behavior can affect results. A MATCH requires HTML with the expected build marker; the SHA-256 of the response body provides the stronger byte comparison against the released file. This is not a ZKP or a packet capture.

Reference: https://docs.sns.id/dev/domain-records and https://www.sns.id/blog/migration-faq

## Browser extension (developer testing)
- Chrome, Edge, Brave: extract ZIP. Open chrome://extensions, edge://extensions or brave://extensions respectively. Enable Developer mode, choose Load unpacked, select the **extension** directory (the directory containing manifest.json). Pin the KeepAIon icon if desired.
- Firefox desktop 140+: open about:debugging#/runtime/this-firefox, click Load Temporary Add-on, select **firefox-extension/manifest.json**. Temporary installation is for testing only; normal distribution requires signing. Firefox-specific manifest declares no extension data collection.
- Safari macOS / iOS / iPadOS: the **extension** folder is common WebExtension source, not an installable Safari package. On a Mac with Xcode, follow Apple's converter instructions (e.g. run the converter against the extension directory) and build/sign the resulting host app. Apple also offers a web extension packager. Safari native installation and iOS signing are not performed here. For phone tests now, simply open the public HTML page in Safari.
  Reference: https://developer.apple.com/safari/extensions/

The toolbar button opens a local control-panel tab or the public GoDaddy test page. The panel's Connect OFF/ON is a **simulation**. No real AMOK or wallet verification occurs. It is deliberately not an extension-global session: closing the panel or navigating away ends that tab's session; reload resets all fictional allowances. Separate tabs have separate isolated test engines. It cannot enforce server-side permissions. No broad site access, background script, wallet permissions, third-party libraries, content script, external messaging, browser storage or automatic probes.

## Manual browser smoke checklist
For each browser above, record name, version, installation result and observations:
- Open toolbar action and local private workspace; see disconnected.
- Connect, choose My Voice / Cast a ballot, review approval, check consent, execute. Reconciliation pending; complete it.
- Repeat without fresh approval: denied. Try rapid attempts, expire session, suspend, resume, meter off, and run the 15 internal checks.
- Reload, close, and open a new panel: disconnected; no persistent identity or balances.
- Public connection test link opens ONLY on click. Run live test on HTTPS, compare actual SHA-256. Export only when desired. Verify file download and narrow-screen readability.
- Browser developer console: no uncaught JS/CSP errors.
- Confirm extension has no host permissions and no network traffic from panel itself.

## Reproduce automated checks
From the extracted ZIP directory, Node.js 20+:
    node --test tests/beta006.test.cjs
Tests exercise the 15 original control-panel rules, mock both extension API conventions, and make genuine HTTP requests to a local fixture server (not production). The workspace had Playwright installed but no executable Chromium, Firefox or WebKit engine, so real-browser install/render tests and Safari packaging are still pending. Node results do not certify compatibility or security.
No dependency installation needed. Source page components in source/ are included for inspection; connection-test.html is a generated standalone build with embedded CSP hashes. If editing either CSS or JS, regenerate with build-page.py, then rerun tests. Recompute published SHA-256 after modifying.

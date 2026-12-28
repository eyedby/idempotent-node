# Beta 008 — Live wallet connection (0.8.2)

Run npm test in app using Node.js 22.13+.

This public source is a deployment template. Configure a separate local copy with the actual Codespace name in app/server.js, app/tests/live-connect.test.js, extension/manifest.json, extension/panel.js and keepaion-login.html. Configure the verified nine-decimal AMOK mint and program in app/token-config.json.

Run PORT=3000 npm start in app. Keep gateway port 4000 private. Temporarily expose port 3000 only for controlled extension testing.

Wallet signatures and AMOK eligibility are live. ZKP, payouts, applet execution and permanent writes remain disabled.

[Live testing report](../../docs/testing/BETA-008-LIVE-CONNECT.md).

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createAmokOnboarding } = require('../core/amok-onboarding');
const base = path.join(__dirname, '../wallet-ui');
const assets = {
  '/': ['wallet.html', 'text/html; charset=utf-8'],
  '/wallet.js': ['wallet.js', 'text/javascript; charset=utf-8']
};
function createWalletBetaServer({ engine = createAmokOnboarding() } = {}) {
  return http.createServer(async (req, res) => {
    const reply = (code, value) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy',
      "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    const localOrigin = 'http://127.0.0.1:' + req.socket.localPort;
    const altOrigin = 'http://localhost:' + req.socket.localPort;
    // This service is intentionally not a deployable production endpoint.
    if (![new URL(localOrigin).host, new URL(altOrigin).host].includes(req.headers.host)) {
      return reply(403, { ok: false, reason: 'LOCAL_ONLY' });
    }
    if (req.method === 'GET' && Object.hasOwn(assets, req.url)) {
      const [file, type] = assets[req.url];
      res.writeHead(200, { 'Content-Type': type });
      return res.end(fs.readFileSync(path.join(base, file)));
    }
    if (req.method !== 'POST' || ![
      '/api/challenge', '/api/authenticate', '/api/status', '/api/enroll',
      '/api/archive', '/api/logout'
    ].includes(req.url)) return reply(404, { ok: false, reason: 'NOT_FOUND' });
    if (![localOrigin, altOrigin].includes(req.headers.origin) ||
        req.headers.origin !== 'http://' + req.headers.host ||
        req.headers['content-type'] !== 'application/json') {
      return reply(403, { ok: false, reason: 'ORIGIN_REQUIRED' });
    }
    let body;
    try {
      let size = 0, chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 2048) { reply(413, { ok: false, reason: 'BODY_LIMIT' }); return; }
        chunks.push(chunk);
      }
      body = JSON.parse(Buffer.concat(chunks).toString());
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error();
    } catch { return reply(400, { ok: false, reason: 'INVALID_BODY' }); }
    const session = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '')?.[1];
    try {
      const result = ({
        '/api/challenge': () => engine.issue(body.wallet),
        '/api/authenticate': () => engine.authenticate(body.challenge_id, body.signature),
        '/api/status': () => engine.status(session),
        '/api/enroll': () => engine.enroll(session, body.consent),
        '/api/archive': () => engine.archive(session),
        '/api/logout': () => engine.logout(session)
      })[req.url]();
      reply(result.ok ? 200 : 403, result);
    } catch { reply(500, { ok: false, reason: 'UNAVAILABLE' }); }
  });
}
if (require.main === module) {
  const port = Number(process.env.WALLET_BETA_PORT || 3001);
  createWalletBetaServer().listen(port, '127.0.0.1', () =>
    console.log('Offline wallet sandbox: http://127.0.0.1:' + port));
}
module.exports = { createWalletBetaServer };

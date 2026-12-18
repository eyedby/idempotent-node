const http = require('node:http');

const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  res.writeHead(200, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store'
  });

  res.end(JSON.stringify({
    application: 'IDEMPOTENT',
    routine: 'BETA TEST ROUTINE',
    version: '0.1.0',
    status: 'operational'
  }));
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`IDEMPOTENT listening on port ${PORT}`);
});

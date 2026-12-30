const http = require('http');
const fs = require('fs');
const path = require('path');

require('./build.js');

const root = path.resolve(__dirname, '..');
const port = parseInt(process.env.PORT || '8088', 10);
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

http.createServer((req, res) => {
  let rel = (req.url || '/').split('?')[0].replace(/^\/+/, '') || 'ankara-oyun.html';
  const full = path.resolve(root, rel);
  if (!full.startsWith(root) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const ext = path.extname(full).toLowerCase();
  res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(full).pipe(res);
}).listen(port, () => {
  console.log(`Ankara Realistic Open World running at http://localhost:${port}/ankara-oyun.html`);
});

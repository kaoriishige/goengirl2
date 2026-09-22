/**
 * scripts/serve_local.js
 * 
 * ご縁ガール ローカル検証用静的Webサーバー (Port: 3000)
 * 
 * 管理画面 (admin/)、企業店舗画面 (partner/)、会員画面 (member/)、
 * ポータル (portal/)、入会画面 (join/) をブラウザからアクセス可能にする
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const ROOT_DIR = path.resolve(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webp': 'image/webp'
};

const server = http.createServer((req, res) => {
  // CORSヘッダー
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  let reqPath = decodeURI(req.url.split('?')[0]);
  if (reqPath === '/') {
    reqPath = '/portal/index.html';
  } else if (reqPath.endsWith('/')) {
    reqPath += 'index.html';
  }

  let filePath = path.join(ROOT_DIR, reqPath);

  // ディレクトリの場合は index.html を探索
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    // 404
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<h1>404 Not Found</h1><p>ご縁ガール: ファイルが見つかりません</p>');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  try {
    const content = fs.readFileSync(filePath);
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(content);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Server Internal Error: ' + err.message);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`================================================================`);
  console.log(`🌸 ご縁ガール ローカルWebサーバー起動: http://127.0.0.1:${PORT}`);
  console.log(`・管理画面:     http://127.0.0.1:${PORT}/admin/`);
  console.log(`・企業店舗画面: http://127.0.0.1:${PORT}/partner/`);
  console.log(`・会員画面:     http://127.0.0.1:${PORT}/member/`);
  console.log(`・ポータル:     http://127.0.0.1:${PORT}/portal/`);
  console.log(`・新規入会:     http://127.0.0.1:${PORT}/join/`);
  console.log(`================================================================\n`);
});

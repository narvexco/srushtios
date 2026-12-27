#!/usr/bin/env node
/* Click Srushti — tiny static preview server (Node only, no dependencies).
   Usage:  node preview.js [port]        default port 8124
   Open:   http://127.0.0.1:8124/                                          */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const HOST = '127.0.0.1';
const PORT = Number(process.argv[2] || process.env.PORT || 8124);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm'
};

function send(res, status, headers, body, method) {
  res.writeHead(status, headers);
  if (method === 'HEAD') res.end();
  else res.end(body);
}

const server = http.createServer((req, res) => {
  const method = req.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    send(res, 405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' }, 'Method not allowed', method);
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://' + HOST).pathname);
  } catch (e) {
    send(res, 400, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Bad request', method);
    return;
  }
  if (pathname.endsWith('/')) pathname += 'index.html';

  const file = path.resolve(ROOT, '.' + pathname);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
    send(res, 403, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Forbidden', method);
    return;
  }

  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) {
      const body = '<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>404 — Srushti Clinic preview</title>' +
        '<body style="font-family:system-ui;padding:48px;background:#fbf8f3;color:#17324d">' +
        '<h1 style="font-family:Georgia,serif;font-weight:400">404 — not found</h1>' +
        '<p>No file at <code>' + pathname.replace(/[<>&]/g, '') + '</code>.</p>' +
        '<p><a href="/" style="color:#74552a">Back to the site</a></p></body></html>';
      send(res, 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body, method);
      return;
    }
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    fs.readFile(file, (readErr, buf) => {
      if (readErr) {
        send(res, 500, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Could not read file', method);
        return;
      }
      send(res, 200, {
        'Content-Type': type,
        'Content-Length': buf.length,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      }, buf, method);
    });
  });
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error('Port ' + PORT + ' is already in use. Try:  node preview.js ' + (PORT + 1));
  } else {
    console.error('Preview server error:', err && err.message ? err.message : err);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log('Srushti Clinic preview running at http://' + HOST + ':' + PORT + '/');
  console.log('Press Ctrl+C to stop.');
});

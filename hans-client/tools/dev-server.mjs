#!/usr/bin/env node
// Static server for hans-client/dist plus a tiny mock of the Hans pre-login API.
// Not a game backend: it only lets the landing/splash screen and guest/notice logic run offline.
//
//   node hans-client/tools/dev-server.mjs [--dir dist|upstream] [--port 8787] [--guest on|off]
//
// GET /__mock/stats returns request counters (used by hans-client/tests).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? [...a, [v.slice(2), all[i + 1]]] : a), []));
const dirName = args.dir || 'dist';
const port = Number(args.port || process.env.PORT || 8787);
const guestOff = (args.guest || process.env.GUEST || 'off') !== 'on';
const siteDir = path.join(root, dirName);
const mockDir = path.join(root, 'mock-api');

const stats = { guestPosts: 0, guestStatusGets: 0, requests: 0, byPath: {} };
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
};

const send = (res, status, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(body);
};

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  stats.requests++;
  stats.byPath[p] = (stats.byPath[p] || 0) + 1;

  if (p === '/__mock/stats') return send(res, 200, JSON.stringify(stats));
  if (p === '/api/guest-status') { stats.guestStatusGets++; return send(res, 200, JSON.stringify({ off: guestOff })); }
  if (p === '/api/guest') {
    if (req.method === 'POST') stats.guestPosts++;
    return guestOff ? send(res, 403, '{"error":"guestClosed"}') : send(res, 503, '{"error":"mock: no game backend"}');
  }
  if (p === '/api/csp-report') return send(res, 204, '');
  if (p.startsWith('/api/')) {
    const f = path.join(mockDir, p.slice(5));
    if (fs.existsSync(f) && fs.statSync(f).isFile()) return send(res, 200, fs.readFileSync(f));
    return send(res, 404, '{"error":"mock: not implemented"}');
  }
  if (p === '/hans-notice.json') {
    const f = path.join(mockDir, 'hans-notice.json');
    return fs.existsSync(f) ? send(res, 200, fs.readFileSync(f)) : send(res, 404, '{}');
  }

  let rel = decodeURIComponent(p === '/' ? '/index.html' : p);
  if (rel === '/index.html' && !fs.existsSync(path.join(siteDir, 'index.html'))) rel = '/index_response.html';
  const f = path.normalize(path.join(siteDir, rel));
  if (!f.startsWith(siteDir)) return send(res, 403, 'forbidden', 'text/plain');
  if (fs.existsSync(f) && fs.statSync(f).isFile()) {
    return send(res, 200, fs.readFileSync(f), TYPES[path.extname(f)] || 'application/octet-stream');
  }
  send(res, 404, 'not found', 'text/plain');
}).listen(port, '127.0.0.1', () => {
  console.log(`hans-client dev server: http://127.0.0.1:${port}/  (dir=${dirName}, guest ${guestOff ? 'OFF' : 'on'})`);
});

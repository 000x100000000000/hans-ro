#!/usr/bin/env node
// Re-capture the public Hans client files into upstream/ (Cloudflare blocks curl and headless Chrome,
// so this drives a *headed* Chrome; on a server use: xvfb-run -a node hans-client/tools/capture.mjs).
//   npm i && CHROME=/usr/local/bin/google-chrome node tools/capture.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'upstream');
const SITE = process.env.SITE || 'https://ro.hans-webgametw.com';
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), headless: false, args: ['--no-sandbox'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const saved = new Map();
page.on('response', async (r) => {
  try {
    const u = new URL(r.url());
    if (u.origin !== new URL(SITE).origin || r.status() !== 200) return;
    if (/^\/(assets\/(?!manifest)|api\/|cdn-cgi\/)/.test(u.pathname)) return;
    if (!/javascript|css|html|json|image/.test(r.headers()['content-type'] || '')) return;
    const f = path.join(out, u.pathname === '/' ? 'index_response.html' : u.pathname);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, await r.body());
    saved.set(u.pathname, true);
  } catch { /* response body gone */ }
});
await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(25000);
// Lazy chunks and static files that the landing page does not request by itself.
const extra = ['sw.js', 'favicon.ico', 'hans-splash-bg.jpg', 'splash/endless-tower.jpg', 'splash/endless-tower-mask.svg',
  'build/BitmapFont-Ded32hFk.hz84c9b7bd.js', 'build/WebGPURenderer-BVhq-v2m.hz4a1ff687.js', 'build/CanvasRenderer-BNAYgzHN.hz4a1ff687.js'];
for (const rel of extra) {
  const r = await page.evaluate(async (u) => {
    const x = await fetch(u, { cache: 'no-store' });
    const b = new Uint8Array(await x.arrayBuffer()); let s = '';
    for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768));
    return { st: x.status, b: btoa(s) };
  }, '/' + rel);
  if (r.st === 200) { const f = path.join(out, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(r.b, 'base64')); saved.set('/' + rel, true); }
  else console.warn('skip', rel, r.st);
}
console.log([...saved.keys()].sort().join('\n'));
await browser.close();

#!/usr/bin/env node
// Capture Hans-only part JSON/palette upgrades (.d2 / .h2) that coffee-surviors lacks.
// Cloudflare blocks curl/headless; uses headed Chrome (xvfb-run -a on servers).
//
//   CHROME=/usr/local/bin/google-chrome xvfb-run -a node tools/capture-hans-parts.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dest = path.join(root, 'play-assets');
const SITE = process.env.SITE || 'https://ro.hans-webgametw.com';
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'dist', 'assets', 'manifest.json'), 'utf8'));

const wanted = new Set();
const add = (rel) => { if (typeof rel === 'string' && /\.(d2|h2)\.json$/.test(rel)) wanted.add(rel); };
const walk = (o) => {
  if (!o || typeof o !== 'object') return;
  for (const v of Object.values(o)) {
    if (typeof v === 'string') add(v);
    else if (v && typeof v === 'object') {
      if (typeof v.json === 'string') add(v.json);
      else walk(v);
    }
  }
};
walk(manifest.characters);

const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  headless: false,
  args: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await (await browser.newContext({
  viewport: { width: 1280, height: 800 },
  userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
})).newPage();

await page.goto(SITE + '/', { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(6000);

const saveB64 = (rel, b64) => {
  const out = path.join(dest, rel);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(b64, 'base64'));
};

const fetchOne = async (rel) => page.evaluate(async (u) => {
  const x = await fetch(u, { cache: 'no-store', credentials: 'include' });
  if (!x.ok) return { st: x.status };
  const buf = new Uint8Array(await x.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 32768) s += String.fromCharCode.apply(null, buf.subarray(i, i + 32768));
  return { st: x.status, b: btoa(s), n: buf.length, ct: x.headers.get('content-type') || '' };
}, '/' + (rel.startsWith('assets/') ? rel : 'assets/' + rel));

let ok = 0, fail = 0;
const extras = [];
for (const rel of [...wanted].sort()) {
  const assetRel = rel.startsWith('assets/') ? rel : 'assets/' + rel;
  const r = await fetchOne(assetRel);
  if (r.st !== 200) { console.warn('fail', assetRel, r.st); fail++; continue; }
  saveB64(rel.replace(/^assets\//, ''), r.b);
  ok++;
  // Also grab the palette PNG named inside the JSON.
  try {
    const j = JSON.parse(Buffer.from(r.b, 'base64').toString('utf8'));
    if (j.palette) extras.push(path.posix.join(path.posix.dirname(rel.replace(/^assets\//, '')), j.palette));
    if (j.image) extras.push(path.posix.join(path.posix.dirname(rel.replace(/^assets\//, '')), j.image));
  } catch { /* ignore */ }
}

for (const rel of [...new Set(extras)].sort()) {
  if (fs.existsSync(path.join(dest, rel))) continue;
  const r = await fetchOne('assets/' + rel);
  if (r.st === 200) { saveB64(rel, r.b); ok++; console.log('extra', rel, r.n); }
  else { console.warn('fail extra', rel, r.st); fail++; }
}

console.log(JSON.stringify({ ok, fail, wanted: wanted.size }, null, 2));
await browser.close();

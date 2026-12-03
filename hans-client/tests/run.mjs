// Regression checks for the patched Hans client. Needs Chrome/Chromium:
//   CHROME=/path/to/chrome npm test      (defaults to the installed Google Chrome channel)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAIN = 'build/main-BNOcv2PN.hz4a1ff687.js';
const CHROME = process.env.CHROME;
let failed = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
  if (!ok) failed++;
};

// --- vault encoding (pure) -------------------------------------------------
function ubOf(dir) {
  const src = fs.readFileSync(path.join(root, dir, MAIN), 'utf8');
  const m = src.match(/const ub=(.*?),pb=a=>/s);
  if (!m) throw new Error(`ub not found in ${dir}`);
  return vm.runInNewContext(`(${m[1]})`, { btoa, String, Uint8Array });
}
const big = new Uint8Array(600_000).map((_, i) => (i * 31) & 255);
let upstreamThrows = false;
try { ubOf('upstream')(big); } catch (e) { upstreamThrows = e instanceof RangeError || /call stack/i.test(String(e)); }
check('upstream ub() throws on 600 KB vault (bug reproduced)', upstreamThrows);
const enc = ubOf('dist')(big);
check('dist ub() encodes 600 KB vault', Buffer.from(enc, 'base64').equals(Buffer.from(big)));
check('dist ub() handles empty / 12-byte iv', ubOf('dist')(new Uint8Array(12)) === btoa('\0'.repeat(12)));

// --- static content --------------------------------------------------------
const distMain = fs.readFileSync(path.join(root, 'dist', MAIN), 'utf8');
check('news headings no longer repeat the version', !/V\d+\.\d+\.\d+ V\d+\.\d+\.\d+ — /.test(distMain));
const distHtml = fs.readFileSync(path.join(root, 'dist/index.html'), 'utf8');
check('index.html has no Worker-injected #ro-notice or CF challenge script', !distHtml.includes('id="ro-notice"') && !distHtml.includes('challenge-platform'));

// --- browser checks --------------------------------------------------------
function serve(dir, port, extra = []) {
  const p = spawn('node', [path.join(root, 'tools/dev-server.mjs'), '--dir', dir, '--port', String(port), ...extra], { stdio: 'ignore' });
  return p;
}
const servers = [serve('dist', 8801), serve('upstream', 8802), serve('dist', 8803, ['--guest', 'on'])];
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ ...(CHROME ? { executablePath: CHROME } : { channel: 'chrome' }), headless: true, args: ['--no-sandbox'] });
const stats = async (port) => (await fetch(`http://127.0.0.1:${port}/__mock/stats`)).json();

async function open(port, url = '/', viewport = { width: 1280, height: 800 }, init) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  if (init) await page.addInitScript(init);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${port}${url}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4000);
  return { ctx, page, errors };
}

try {
  {
    const { ctx, errors } = await open(8802);
    const s = await stats(8802);
    check('upstream posts /api/guest while guest is off (bug reproduced)', s.guestPosts >= 1, `posts=${s.guestPosts}`);
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await open(8801);
    const s = await stats(8801);
    check('dist does not POST /api/guest when guest-status is off', s.guestPosts === 0, `posts=${s.guestPosts}`);
    check('no page errors on landing', errors.length === 0, errors.join('; '));
    check('desktop RO_LZ lazy textures enabled', (await page.evaluate(() => window.RO_LZ && window.RO_LZ.on)) === true);
    check('Guest tab shows paused notice', (await page.locator('#hans-noguest').count()) === 1);
    check('notice bar present', (await page.locator('#ro-notice').count()) === 1);
    const z = await page.evaluate(() => ({ n: +getComputedStyle(document.getElementById('ro-notice')).zIndex, s: +getComputedStyle(document.getElementById('news-popup')).zIndex }));
    check('notice z-index is below #news-popup', z.n < z.s, JSON.stringify(z));
    await page.evaluate(() => document.getElementById('news-btn').click());
    await page.waitForTimeout(500);
    const hidden = await page.evaluate(() => getComputedStyle(document.getElementById('ro-notice')).display === 'none');
    check('notice hidden while News modal is open', hidden);
    const tabs = await page.evaluate(() => [...document.querySelectorAll('#news-popup *')].map((e) => e.children.length === 0 ? e.textContent.trim() : '').filter((t) => /^V\d+\.\d+\.\d+/.test(t)));
    check('news tabs have a single version label', tabs.length > 0 && tabs.every((t) => !/^(V\d+\.\d+\.\d+) \1/.test(t)), tabs.slice(0, 3).join(' | '));
    await page.keyboard.press('Escape');
    await ctx.close();
  }
  {
    const { ctx, page } = await open(8801, '/?v=1');
    await page.evaluate(() => document.getElementById('ro-notice-x').click());
    const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ro-notice-')));
    check('dismiss writes the Worker id key and the hash key', keys.includes('ro-notice-id-fix-1203l') && keys.length >= 2, keys.join(','));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2000);
    check('dismissed notice stays dismissed', (await page.locator('#ro-notice').count()) === 0);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(8801, '/?v=2', { width: 1280, height: 800 }, () => localStorage.setItem('ro-notice-id-fix-1203l', '1'));
    check('Worker-style dismiss key suppresses the splash notice', (await page.locator('#ro-notice').count()) === 0);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(8801, '/', { width: 1280, height: 800 }, () => localStorage.setItem('ro-survivors:settings', '{"lang":"en"}'));
    const txt = await page.evaluate(() => document.getElementById('hans-noguest')?.textContent || '');
    check('guest-paused panel is localized in EN', /Guest play paused/.test(txt) && !/暫停/.test(txt), txt);
    const more = await page.evaluate(() => document.querySelector('.hz-news-more')?.textContent || '');
    check('news card button localized in EN', /Read more/.test(more), more);
    await ctx.close();
  }
  for (const vp of [{ width: 1024, height: 623 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
    const { ctx, page } = await open(8801, '/', vp);
    await page.evaluate(() => document.querySelector('[data-sp-tab=register]').click());
    await page.waitForTimeout(800);
    const r = await page.evaluate(() => {
      const b = (s) => document.querySelector(s)?.getBoundingClientRect();
      return { card: b('#splash .sp-card'), foot: b('#splash .sp-foot'), notice: b('#ro-notice') };
    });
    const overlapFoot = r.card && r.foot && r.card.bottom > r.foot.top + 1 && r.card.right > r.foot.left && r.card.left < r.foot.right;
    const underNotice = r.card && r.notice && r.card.top < r.notice.bottom - 1;
    check(`${vp.width}x${vp.height}: register card clear of footer and notice`, !!r.card && !overlapFoot && !underNotice, JSON.stringify({ card: [r.card?.top, r.card?.bottom], foot: r.foot?.top, notice: r.notice?.bottom }));
    await ctx.close();
  }
  {
    const { ctx } = await open(8803);
    const s = await stats(8803);
    check('guest ON: client still attempts POST /api/guest', s.guestPosts >= 1, `posts=${s.guestPosts}`);
    await ctx.close();
  }
} finally {
  await browser.close();
  servers.forEach((s) => s.kill());
}
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);

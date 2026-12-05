#!/usr/bin/env node
// Automated local playthrough: guest → create swordsman → plaza → Prontera field → HUD combat.
//   node tools/playthrough.mjs [--url http://127.0.0.1:8787/] [--out /path/to/media]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? [...a, [v.slice(2), all[i + 1]]] : a), []));
const url = args.url || process.env.PLAY_URL || 'http://127.0.0.1:8787/';
const outDir = path.resolve(args.out || process.env.PLAY_OUT || '/cursor/stores/bc-01a23bfb-1d96-7a3a-805a-3128df8c9400/media');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  headless: false,
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  locale: 'zh-TW',
  recordVideo: { dir: outDir, size: { width: 1440, height: 900 } },
});
const page = await context.newPage();
const api = [];
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message || e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console:' + m.text()); });
page.on('response', async (r) => {
  if (!r.url().includes('/api/')) return;
  let error;
  try { error = (await r.json()).error; } catch { /* ignore */ }
  api.push({ path: new URL(r.url()).pathname, method: r.request().method(), status: r.status(), error });
});

const shot = async (name) => {
  const f = path.join(outDir, name);
  await page.screenshot({ path: f, fullPage: false });
  console.log('shot', f);
  return f;
};

try {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.locator('#ro-notice .ro-notice-x, #ro-notice button').first().click({ timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(1500);
  await shot('hans-local-01-splash.png');

  const guestTab = page.locator('[data-sp-tab="guest"], button:has-text("訪客"), button:has-text("Guest")').first();
  if (await guestTab.count()) await guestTab.click().catch(() => {});
  await page.waitForTimeout(500);

  await page.waitForFunction(() => {
    const b = document.getElementById('sp-play');
    return b && !b.disabled && !/載入|失敗|Loading|failed/i.test(b.textContent || '');
  }, { timeout: 60000 });

  await shot('hans-local-02-guest-ready.png');
  await page.locator('#sp-play').click();
  await page.waitForTimeout(2500);
  await shot('hans-local-03-after-play.png');

  // Character select → create (use #btn-create, NOT top-bar 建立帳號)
  await page.locator('#btn-create').waitFor({ state: 'visible', timeout: 30000 });
  await page.locator('#btn-create').click();
  await page.locator('#cc-name').waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForTimeout(400);

  const sword = page.locator('#cc-jobs button, .cc-job, [data-job="swordsman"]').filter({ hasText: /劍|Sword|Espadachín|Swordsman/i }).first();
  if (await sword.count()) await sword.click().catch(() => {});

  const name = 'Solo' + Math.random().toString(36).slice(2, 8);
  await page.locator('#cc-name').fill(name);
  await shot('hans-local-04-create-char.png');
  await page.locator('#cc-ok').click();
  await page.waitForTimeout(2500);
  await shot('hans-local-04b-char-ready.png');

  await page.locator('#btn-play').click({ timeout: 15000 });

  await page.waitForTimeout(4000);
  await shot('hans-local-05-plaza-or-map.png');

  const captain = page.getByRole('button', { name: /隊長|captain|Capitán|與隊長|Talk/i }).first();
  if (await captain.isVisible({ timeout: 20000 }).catch(() => false)) {
    await captain.click();
    await page.waitForTimeout(800);
  } else {
    await page.keyboard.press('Space');
    await page.waitForTimeout(800);
  }
  await shot('hans-local-06-stage-menu.png');

  const field = page.getByRole('button', { name: /普隆德拉|Prontera|Campos de Prontera|原野/i }).first();
  if (await field.isVisible({ timeout: 10000 }).catch(() => false)) await field.click();
  await page.waitForTimeout(500);

  const runWait = page.waitForResponse((r) => r.url().includes('/api/run') && r.request().method() === 'POST', { timeout: 20000 }).catch(() => null);
  const depart = page.getByRole('button', { name: /出發|Depart|Salir|前往野外|Go/i }).first();
  if (await depart.isVisible().catch(() => false)) await depart.click();
  const goField = page.getByRole('button', { name: /前往野外|野外|field|campo/i }).first();
  if (await goField.isVisible({ timeout: 5000 }).catch(() => false)) await goField.click();
  const runResp = await runWait;
  console.log('run status', runResp && runResp.status());

  await page.locator('#hud').waitFor({ state: 'visible', timeout: 25000 });
  await page.waitForFunction(() => {
    const t = document.getElementById('timer')?.textContent || '';
    const parts = t.split(':').map(Number);
    const sec = parts.length ? parts[parts.length - 1] : 0;
    return Number.isFinite(sec) && sec >= 2;
  }, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);
  await shot('hans-local-07-combat-hud.png');

  const result = {
    ok: true,
    name,
    api: api.filter((x) => ['/api/guest', '/api/save', '/api/run', '/api/name'].includes(x.path)),
    errors: errors.slice(0, 20),
    hud: await page.locator('#hud').isVisible(),
    timer: await page.locator('#timer').textContent().catch(() => null),
    bodyTail: (await page.locator('body').innerText()).slice(-1500),
  };
  fs.writeFileSync(path.join(outDir, 'hans-local-playthrough.json'), JSON.stringify(result, null, 2));
  console.log('RESULT', JSON.stringify(result, null, 2));
  if (!result.hud) process.exitCode = 2;
} catch (e) {
  console.error('PLAYTHROUGH_FAIL', e);
  await shot('hans-local-failure.png').catch(() => {});
  fs.writeFileSync(path.join(outDir, 'hans-local-playthrough.json'), JSON.stringify({ ok: false, error: String(e), api, errors: errors.slice(0, 40) }, null, 2));
  process.exitCode = 1;
} finally {
  const video = page.video();
  await context.close();
  await browser.close();
  if (video) {
    const vpath = await video.path();
    const dest = path.join(outDir, 'hans-local-playthrough.webm');
    fs.renameSync(vpath, dest);
    console.log('video', dest);
  }
}

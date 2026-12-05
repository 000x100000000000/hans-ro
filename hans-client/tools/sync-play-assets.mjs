#!/usr/bin/env node
// Copy overlapping game assets from a coffee-surviors checkout into play-assets/
// so the Hans client can load maps/sprites for early stages without hitting Cloudflare.
//
//   COFFEE_ROOT=/path/to/coffee-surviors node tools/sync-play-assets.mjs
//   node tools/sync-play-assets.mjs --coffee /path/to/coffee-surviors
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? [...a, [v.slice(2), all[i + 1]]] : a), []));
const coffeeRoot = path.resolve(args.coffee || process.env.COFFEE_ROOT || '/tmp/refs/coffee-surviors');
const src = path.join(coffeeRoot, 'client', 'assets');
const dest = path.join(root, 'play-assets');
const hansManifest = path.join(root, 'dist', 'assets', 'manifest.json');

if (!fs.existsSync(src)) {
  console.error(`coffee assets not found at ${src}`);
  console.error('Clone https://github.com/hauserJr/coffee-surviors and pass --coffee <path>');
  process.exit(1);
}

fs.mkdirSync(dest, { recursive: true });
// rsync-like copy of the whole coffee assets tree (formats match Hans for shared keys).
const r = spawnSync('cp', ['-a', src + '/.', dest + '/'], { stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status || 1);

// Alias Hans-only map folder names onto the closest coffee maps when paths differ.
const mapAliases = {
  byalan: 'byalan_field',
  payon: 'payon_field',
  gef_fild10: 'gef_fild08',
  louyang: 'festival',
  xmas: 'festival',
};
for (const [hans, coffee] of Object.entries(mapAliases)) {
  const from = path.join(dest, 'maps', coffee);
  const to = path.join(dest, 'maps', hans);
  if (fs.existsSync(from) && !fs.existsSync(to)) {
    fs.symlinkSync(coffee, to);
    console.log(`alias maps/${hans} -> ${coffee}`);
  }
}

// Hans body/head JSON was renamed (.d2.json / .h2.json) and points at *.d2.pal.png / *.h2.pal.png.
// Frames/actions match coffee for shared jobs; synthesize the renamed files when Hans capture is absent.
const partsDir = path.join(dest, 'parts');
let synthesized = 0;
if (fs.existsSync(partsDir)) {
  for (const name of fs.readdirSync(partsDir)) {
    if (!name.endsWith('.json') || name.includes('.d2.') || name.includes('.h2.')) continue;
    const base = name.slice(0, -'.json'.length);
    const isHead = /^head_\d+_[mf]$/.test(base);
    const isBody = /^body_/.test(base);
    if (!isHead && !isBody) continue;
    const suffix = isHead ? 'h2' : 'd2';
    const outJson = path.join(partsDir, `${base}.${suffix}.json`);
    const srcPal = path.join(partsDir, `${base}.pal.png`);
    const outPal = path.join(partsDir, `${base}.${suffix}.pal.png`);
    if (!fs.existsSync(outJson) && fs.existsSync(path.join(partsDir, name))) {
      try {
        const j = JSON.parse(fs.readFileSync(path.join(partsDir, name), 'utf8'));
        if (j.palette) j.palette = `${base}.${suffix}.pal.png`;
        fs.writeFileSync(outJson, JSON.stringify(j));
        synthesized++;
      } catch { /* skip bad json */ }
    }
    if (!fs.existsSync(outPal) && fs.existsSync(srcPal)) {
      try { fs.symlinkSync(`${base}.pal.png`, outPal); synthesized++; } catch { /* exists */ }
    }
  }
}
console.log(`synthesized ${synthesized} d2/h2 part aliases from coffee`);

const gaps = { missingFiles: 0, byCategory: {} };
if (fs.existsSync(hansManifest)) {
  const m = JSON.parse(fs.readFileSync(hansManifest, 'utf8'));
  const collect = (rel) => {
    if (!rel || typeof rel !== 'string') return;
    const f = path.join(dest, rel);
    if (!fs.existsSync(f)) {
      gaps.missingFiles++;
      const cat = rel.split('/')[0] || 'other';
      gaps.byCategory[cat] = (gaps.byCategory[cat] || 0) + 1;
    }
  };
  for (const [cat, entries] of Object.entries(m)) {
    if (cat === 'characters' || cat === 'equipment') {
      const walk = (o) => {
        if (!o || typeof o !== 'object') return;
        for (const v of Object.values(o)) {
          if (typeof v === 'string') collect(v);
          else if (v && typeof v === 'object') {
            if (typeof v.json === 'string') collect(v.json);
            else walk(v);
          }
        }
      };
      walk(entries);
      continue;
    }
    if (Array.isArray(entries)) entries.forEach(collect);
    else if (entries && typeof entries === 'object') {
      for (const v of Object.values(entries)) {
        if (typeof v === 'string') collect(v);
        else if (v && typeof v.icon === 'string') collect(v.icon);
        else if (v && typeof v.image === 'string') collect(v.image);
      }
    }
  }
}

const report = {
  coffeeRoot,
  dest,
  copiedAt: new Date().toISOString(),
  gaps,
  note: 'Hans-only raid/Ch2/Ch3 sprites, maps, items, cards, sounds remain missing; early Prontera field play uses the coffee overlap.',
};
fs.writeFileSync(path.join(dest, 'ASSET-GAPS.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
console.log(`play assets ready at ${dest}`);

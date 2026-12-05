# hans-client — patched HANS V0.19.1 web client (offline/local only)

This directory holds a snapshot of the public web client of **HANS 伺服器 V0.19.1**
(`https://ro.hans-webgametw.com`, a mod of RO Survivors by Reven4nt) and a reproducible
patch step that fixes client-side bugs found in the audit. It follows the same approach as
`hauserJr/coffee-surviors` (`scripts/prepare-client.py`): exact-string patches that fail
loudly if the upstream text changes.

It is **not** meant to be deployed to Hans's live servers. Keep the repo private — the
captured files carry Hans's "no re-hosting" copyright header.

## Quick start (solo play)

```bash
cd hans-client
npm install

# 1) Game assets (coffee-surviors overlap + Hans .d2/.h2 body/head parts)
git clone --depth 1 https://github.com/hauserJr/coffee-surviors.git /tmp/coffee-surviors
npm run assets:sync -- --coffee /tmp/coffee-surviors
# Optional but recommended (headed Chrome; Cloudflare blocks curl/headless):
#   CHROME=/usr/local/bin/google-chrome xvfb-run -a npm run assets:capture-parts

# 2) Play server (guest/register/login + save/run + plaza WebSocket)
npm run play          # http://127.0.0.1:8787/

# 3) Open the URL → 訪客 → 進入遊戲 → 建立劍士 → 開始遊戲 → 與隊長交談 → 普隆德拉原野 → 出發
```

Progress is stored in `play-data/accounts.json`. Guest and registration work with no Hans quota.

Automated proof (needs the play server already running):

```bash
CHROME=/usr/local/bin/google-chrome xvfb-run -a npm run playthrough
```

## Layout

| Path | What |
|---|---|
| `upstream/` | Untouched capture (2026-12-03). Hashes in `UPSTREAM.sha256`. |
| `tools/apply_patches.py` | Builds `dist/` from `upstream/`. |
| `dist/` | Patched runnable client. |
| `tools/dev-server.mjs` | Splash-only mock (`--guest on\|off`). |
| `tools/play-server.mjs` | **Solo/offline play** API + plaza WS + filtered manifest. |
| `tools/sync-play-assets.mjs` | Copies coffee-surviors `client/assets` → `play-assets/`, synthesizes `.d2`/`.h2` aliases. |
| `tools/capture-hans-parts.mjs` | Headed capture of authentic Hans `.d2`/`.h2` part JSON + palettes. |
| `tools/playthrough.mjs` | Guest → create → Prontera field → HUD timer. |
| `play-assets/` | Local game assets (**gitignored**, ~280 MB). |
| `play-data/` | Local account saves (**gitignored**). |
| `mock-api/` | Sample JSON for splash endpoints. |
| `tests/run.mjs` | Regression checks for the client patches. |

## Asset gaps

`play-server` serves a **filtered** `/assets/manifest.json` that only lists files present under
`play-assets/` (plus Hans character/equipment metadata). That avoids the splash
「下載資料不完全」abort when Hans-only sprites are missing.

Still missing vs live Hans (see `play-assets/ASSET-GAPS.json` after sync):

- ~218 Hans-only sprites (Ch2/Ch3/raid/xmas/…)
- ~20 Hans-only maps (raid_*, gef_dun01, nif_fild01, …) — early Prontera/`prt_fild08` is covered
- Extra items/cards/sounds/BGM for late content
- Equipment part JSONs for some Hans-only gear

Map folder aliases from coffee: `byalan`→`byalan_field`, `payon`→`payon_field`,
`gef_fild10`→`gef_fild08`, `louyang`/`xmas`→`festival`.

## Client patches in `dist/` (from PR #1)

Vault `ub()` chunking, guest 403 short-circuit, desktop `RO_LZ`, notice/news stacking,
splash overflow, de-duplicated `V0.19.1` news labels, EN splash strings. See the table in
git history / PR #1 for details.

## Splash-only verify (no assets)

```bash
python3 tools/apply_patches.py
node tools/dev-server.mjs --dir dist
npm test
```

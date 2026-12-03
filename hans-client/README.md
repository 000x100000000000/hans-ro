# hans-client — patched HANS V0.19.1 web client (offline/local only)

This directory holds a snapshot of the public web client of **HANS 伺服器 V0.19.1**
(`https://ro.hans-webgametw.com`, a mod of RO Survivors by Reven4nt) and a reproducible
patch step that fixes client-side bugs found in the audit. It follows the same approach as
`hauserJr/coffee-surviors` (`scripts/prepare-client.py`): exact-string patches that fail
loudly if the upstream text changes.

It does **not** include a game backend and is **not** meant to be deployed to Hans's live servers.
The bundled dev server only mocks the pre-login endpoints (guest-status, regmail, notice, …) so the
landing/splash screen can be exercised locally.

> The captured files carry Hans's copyright header ("re-hosting on other sites is prohibited without
> written permission"). Keep this repo private and use it for local study/testing only.

## Layout

| Path | What |
|---|---|
| `upstream/` | Untouched capture (taken 2026-12-03 ~21:15 UTC+8). `index_response.html` is the raw edge response (incl. Worker-injected notice). Hashes in `UPSTREAM.sha256`. |
| `tools/apply_patches.py` | Builds `dist/` from `upstream/`; every edit is a must-match replacement. |
| `dist/` | Patched, runnable client (committed so it can be served/diffed directly). |
| `tools/dev-server.mjs` | Static server + mock pre-login API (`--dir dist\|upstream`, `--guest on\|off`). |
| `tools/capture.mjs` | Re-capture script (headed Chrome; Cloudflare blocks curl/headless). |
| `mock-api/` | Sample JSON captured from the live site, used by the dev server. |
| `tests/run.mjs` | Regression checks (bug reproduced on `upstream/`, fixed on `dist/`). |

Captured bundles (versions as named by the live site): `main-BNOcv2PN.hz4a1ff687.js` (3.06 MB),
`soul_linker-DllBVIRO.hz84c9b7bd.js` (3.55 MB), `main-D3mWrOYd.css`, `hans-splash.js`, the Pixi
chunks (`WebGLRenderer`, `WebGPURenderer`, `CanvasRenderer`, `RenderTargetSystem`, `browserAll`,
`webworkerAll`, `TextStyle`, `BitmapFont`, `CanvasPool`, `Filter`, `getPo2TextureFromSource`,
`getTexelRangeRects`), `sw.js`, `hans-news.json`, `assets/manifest.json` (asset index only — the ~10k
sprites/icons/sounds are **not** captured), splash images and app icons.

Not captured (Cloudflare re-challenged the requests): `talents.html` + its JS, `legal.html`,
`credits.html`, `donate.html`, `descargas.html`, `app-manifest.json`, `hans-notice.json`
(a sample is in `mock-api/`). None are needed for the splash or the fixes below.

## Fixes in `dist/` (audit item → change)

| # | Audit item | Change |
|---|---|---|
| 1 | Vault `RangeError` (`ub()` in `A1()`) | `String.fromCharCode` over 32 KB slices (same as coffee-surviors `Fx`); the `catch` now `console.warn`s instead of hiding the failure |
| 4 | `POST /api/guest` 403 spam | `km()` first reads `GET api/guest-status`; if `off` it does not POST. A `guestClosed` answer is also never retried (previously 3 retries at 20/40/60 s) |
| 5 | Desktop eagerly loads ~10k assets | `RO_LZ.on` no longer requires a touch device (`?nolazy` restores the old behaviour). Locally: 3141 → 656 requests on the login page |
| 6 | Notice overlaps News modal / split dismiss keys | `#ro-notice` z-index 36 (above splash 30, below `#news-popup` 40), hidden while any `.overlay` is open; `hans-splash.js` reads **and** writes both `ro-notice-id-<id>` (Worker) and the hash key |
| 7 | Register/splash overflow | Splash is offset below the notice, reserves the real footer height, card `max-height` accounts for notice/footer/stacked logo (measured in JS); verified at 1024×623, 390×844, 844×390 |
| 8 | Doubled `V0.19.1 V0.19.1` labels | Headings in the three news constants (`Kx`/`J_`/`Q_`) de-duplicated |
| 9 | EN gaps | Guest-paused panel, news card, "operated by", notice title/close button, tagline and registration bar follow `ro-survivors:settings.lang` / `<html lang>` |
| – | Edge-injected HTML | `dist/index.html` drops the Worker's stale `#ro-notice` block and Cloudflare's challenge script; the notice now comes from `hans-notice.json` via `hans-splash.js` |
| – | Service worker | Shell cache name suffixed `-hansro1` so patched same-URL bundles replace cached copies |

The EN/ES **news bodies** are still the zh-TW text (the three constants are identical upstream); only
the version labels were fixed.

## Not fixed (and why)

* **Save/sync resilience (audit #2).** Hans's save path (`RO_SVT`, `RO_SVM`, `RO_LOOTSAFE`, `wid`/`mine`)
  differs from the official 0.9.1 code that coffee-surviors patches (`localSaveRetry`), and the
  correct behaviour depends on the Hans server's `wid`/`rev` semantics, which cannot be verified without
  that backend. Left as-is rather than guessing.
* **Lockout / "play offline" notice wording (audit #3)** is server/Worker content (`hans-notice.json`,
  `guestgate.js`, `regmail`), not client code.
* **Cloudflare RUM 404, CSP report-only noise, registration quota, `status.json`/`notice` feed
  consolidation, CF challenges on JSON endpoints, `/donate.html` styling** — Hans infrastructure or
  pages that were not captured.

## Verify locally

```bash
cd hans-client
npm install                 # playwright-core only; uses installed Google Chrome
python3 tools/apply_patches.py
node tools/dev-server.mjs --dir dist          # http://127.0.0.1:8787/  (add --guest on to see the other branch)
npm test                    # CHROME=/path/to/chrome if Chrome is not on the default channel
```

In the browser (DevTools → Network): with the default mock (guest off) there is **no** `POST /api/guest`,
only `GET /api/guest-status`; compare with `node tools/dev-server.mjs --dir upstream --port 8788`, which
POSTs once per page load (plus retries). Without a backend the game cannot go past the splash screen
and the asset files are absent, so asset requests 404.

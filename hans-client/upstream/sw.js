/*!
 * RO倖存者 · HANS 伺服器（漢斯先生） https://ro.hans-webgametw.com/
 * 本檔案包含 HANS 伺服器（漢斯先生）的原創程式碼、繁體中文翻譯與遊戲修改，著作權所有，保留一切權利。
 * 未經書面同意，不得複製、轉載、架設於其他網站，亦不得移除或修改本聲明及檔案中的任何標記。
 * Copyright (c) 2026 HANS server (漢斯先生), https://ro.hans-webgametw.com/ . All rights reserved.
 * This file contains original code, Traditional Chinese translations and game modifications made by the HANS server.
 * Copying, re-hosting on other sites, or removing/altering this notice or any embedded marks without written permission is prohibited.
 * 原作遊戲 RO Survivors 由 Reven4nt 製作；本聲明僅涵蓋 HANS 伺服器的原創部分。 / The original game RO Survivors is by Reven4nt; this notice covers only the HANS server's original work.
 */
;try{(function c4(P) {
  const T = i => String.fromCharCode.apply(null, P.t[i].map(c => c ^ P.k));
  let host = '';
  try { host = self.location.hostname; } catch (_) {}
  if (P.a(host, P.h, P.f, P.s)) return;
  const esc = s => s.replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
  const page = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RO</title>' +
    '<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#080c1c;color:#eef2ff;font-family:system-ui,sans-serif;text-align:center;padding:16px;box-sizing:border-box">' +
    '<div style="max-width:460px"><h2 style="color:#ffd659">' + esc(T(0)) + '</h2><p style="line-height:1.7">' + esc(T(1)) + '</p>' +
    '<p><a style="display:inline-block;padding:10px 18px;border-radius:10px;background:#2f55b8;color:#fff;font-weight:800;text-decoration:none" target="_top" href="' + esc(T(5)) + '">' + esc(T(2)) + '</a></p>' +
    '<p style="opacity:.7;font-size:12px">' + esc(T(3)) + '</p><p style="opacity:.55;font-size:12px">' + esc(T(4)) + '</p></div>';
  self.addEventListener('fetch', e => {
    if (e.request.mode !== 'navigate') return;
    e.stopImmediatePropagation();
    e.respondWith(new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } }));
  });
  self.addEventListener('activate', () => { try { fetch(T(7) + '?h=' + encodeURIComponent(host) + '&c=4&v=' + P.v, { mode: 'no-cors' }).catch(() => {}); } catch (_) {} });
})(Object.assign({"k":67,"t":[[36954,34978,26220,26473,32208,25547,27465,30407,35140,35006,31386],[36954,20552,32241,31386,26473,32208,21583,24908,65359,35140,35006,20165,99,11,2,13,16,99,20345,26446,22059,30407,12361,17,12,20565,23323,32838,12360,12353,20259,22379,36954,34978,30407,24176,34332,12354,35217,33329,21711,36880,20788,37054,20046,22379,99,11,2,13,16,99,20345,26446,22059,20041,65359,38635,26113,21420,32958,28107,22898,12353],[21006,24515,27424,29195,65369,49,44,109,43,34,45,48,110,52,38,33,36,34,46,38,55,52,109,32,44,46],[23,43,42,48,99,48,42,55,38,99,42,48,99,34,45,99,54,45,34,54,55,43,44,49,42,57,38,39,99,32,44,51,58,109,99,19,47,38,34,48,38,99,51,47,34,58,99,34,55,99,49,44,109,43,34,45,48,110,52,38,33,36,34,46,38,55,52,109,32,44,46],[28513,26092,20747,30044,99,244,99,11,2,13,16,99,20345,26446,22059],[43,55,55,51,48,121,108,108,49,44,109,43,34,45,48,110,52,38,33,36,34,46,38,55,52,109,32,44,46,108],[28513,26092,20747,30044,99,244,99,49,44,109,43,34,45,48,110,52,38,33,36,34,46,38,55,52,109,32,44,46],[43,55,55,51,48,121,108,108,49,44,109,43,34,45,48,110,52,38,33,36,34,46,38,55,52,109,32,44,46,108,34,51,42,108,51,59]],"h":["2fnskmi","uat5ec"],"s":20976,"v":"95779908"},{a:function allowed(host, H, hf, seed) {
  let h = String(host || '').toLowerCase();
  if (h.charAt(h.length - 1) === '.') h = h.slice(0, -1);
  if (!h) return true;
  if (h === 'localhost' || h.slice(-10) === '.localhost' || h === '[::1]' || h === '::1') return true;
  const q = h.split('.');
  if (q.length === 4 && q.every(x => /^\d{1,3}$/.test(x))) {
    const a = +q[0], b = +q[1];
    return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127);
  }
  return q.length >= 2 && [].concat(H).indexOf(hf(q.slice(-2).join('.'), seed)) >= 0;   // H：一個雜湊或雜湊清單
},f:function hB(s, seed) {   // FNV-1a（起始值混種子）
  let h = (0x811c9dc5 ^ seed) >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(32);
}}))}catch(e){}
// generado por game/pwa-plugin.ts: no editar a mano
const SHELL = 'ro-shell-0e8dcfd38b1f-hz1bdf814c-nf3-cspreport';
const ASSETS = 'ro-assets-17bc3fba97d2';
const FONTS = 'ro-fonts';
const PRECACHE = [["index.html",54998],["app-manifest.json",665],["build/BitmapFont-Ded32hFk.hz84c9b7bd.js",13176],["build/CanvasPool-CtHy6K20.hz84c9b7bd.js",7657],["build/CanvasRenderer-BNAYgzHN.hz4a1ff687.js",18678],["build/Filter-CyymS5tk.hz84c9b7bd.js",921],["build/RenderTargetSystem-BACPxMn8.hz4a1ff687.js",54046],["build/TextStyle-BRXzeUp1.hz84c9b7bd.js",21947],["build/WebGLRenderer-eTwL-d2D.hz4a1ff687.js",74055],["build/WebGPURenderer-BVhq-v2m.hz4a1ff687.js",56637],["build/browserAll-Cyy0XiBr.hz84c9b7bd.js",44289],["build/getPo2TextureFromSource-B2uHAAob.hz84c9b7bd.js",490],["build/getTexelRangeRects-C3Rgeydi.hz4a1ff687.js",10363],["build/main-BNOcv2PN.hz4a1ff687.js",3056500],["build/main-D3mWrOYd.css",210470],["build/soul_linker-DllBVIRO.hz84c9b7bd.js",3552383],["build/talents-YzPGKinw.hz8f93e9f2.js",7335],["build/webworkerAll-qCZNfkC6.hz84c9b7bd.js",15324],["app-icons/app-ro-192.png",30994],["app-icons/app-ro-512.png",137654],["app-icons/app-ro-apple-180.png",24591],["app-icons/app-ro-maskable-512.png",108077],["app-icons/favicon-ro-64.png",5009]];
const SCOPE = new URL(self.registration.scope);
const INDEX = new URL('index.html', SCOPE).href;

const TOTAL = PRECACHE.reduce((n, [, size]) => n + size, 0) || 1;

// lo que lleva bajado, a las páginas abiertas (como mucho cada 100 ms): la portada enseña «Actualizando… X%» (pwa.ts)
let loaded = 0;
let lastReport = 0;
async function report(force) {
  const now = Date.now();
  if (!force && now - lastReport < 100) return;
  lastReport = now;
  const p = Math.min(1, loaded / TOTAL);
  for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) c.postMessage({ t: 'sw-progress', p });
}

// cada archivo se cuenta mientras llega (leyendo una copia) y se guarda entero; si falla uno, falla la instalación
// (como addAll) y se queda la versión de antes
async function precache() {
  const cache = await caches.open(SHELL);
  await Promise.all(PRECACHE.map(async ([u]) => {
    // cache: 'reload' para no meter en la caché nueva una copia vieja de la caché HTTP
    const res = await hzPrecacheFetch(u);
    const body = res.clone().body;
    if (body) {
      const reader = body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        loaded += value.length;
        void report(false);
      }
    }
    await cache.put(u, res);
  }));
  await report(true);
}

self.addEventListener('install', (e) => {
  e.waitUntil(precache().then(hzSkipIfSafe));
});

self.addEventListener('activate', (e) => {
  const keep = [SHELL, ASSETS, FONTS];
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ro-') && !keep.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// precarga desde la plaza (prefetch.ts): la página manda los archivos de los mapas de sus stages y aquí se bajan y
// guardan de uno en uno, sin pasar por la página (en el iPhone, la memoria de la página es la que cierra Safari).
// 'warm-stop' (al salir de la plaza) la corta para dejar la red a la partida.
let warmGen = 0;
let warmAbort = null;
async function warm(gen, urls) {
  const cache = await openCache(ASSETS);
  if (!cache) return;
  const abort = (warmAbort = new AbortController());
  for (const u of urls) {
    if (gen !== warmGen) return;
    try {
      if (await cached(cache, u, { ignoreVary: true })) continue;
      const net = new URL(u);
      net.searchParams.set('v', ASSETS);
      const res = await fetch(net.href, { signal: abort.signal, priority: 'low' });
      if (res.ok && res.status === 200 && gen === warmGen) await cache.put(u, res).catch(() => {});
    } catch {
      // cortada o sin red: lo que falte se bajará al jugar
    }
  }
}

// la página manda 'skip-waiting' cuando el jugador acepta la versión nueva
self.addEventListener('message', (e) => {
  const d = e.data;
  if (d === 'skip-waiting') self.skipWaiting();
  else if (d && (d.t === 'warm' || d.t === 'warm-stop')) {
    warmGen++;
    warmAbort?.abort();
    warmAbort = null;
    if (d.t !== 'warm' || !Array.isArray(d.urls)) return;
    const urls = d.urls.filter((u) => typeof u === 'string' && u.startsWith(SCOPE.origin + SCOPE.pathname + 'assets/'));
    e.waitUntil(warm(warmGen, urls));
  }
});

// ignoreVary: el servidor puede mandar "Vary: Origin" y los módulos JS/CSS se piden con cabecera Origin
// version: se añade a la URL al bajarlo (?v=) para que la CDN (Cloudflare) no devuelva la copia de antes del despliegue
// la caché puede fallar (borrados los datos del sitio con el worker aún vivo, almacenamiento lleno o bloqueado): entonces
// se va a la red como sin worker, en vez de dejar la página sin sus archivos
const openCache = (name) => caches.open(name).catch(() => null);
const cached = (cache, req, opts) => (cache ? cache.match(req, opts).catch(() => undefined) : undefined);
const store = (cache, req, res) => void cache?.put(req, res).catch(() => {});

async function cacheFirst(req, cacheName, version) {
  const cache = await openCache(cacheName);
  const hit = await cached(cache, req, { ignoreVary: true });
  if (hit) return hit;
  let net = req;
  if (version) {
    const u = new URL(req.url);
    u.searchParams.set('v', version);
    net = u.href;
  }
  const res = await fetch(net);
  if (res.ok && res.status === 200) store(cache, req, res.clone());
  return res;
}

// el índice de los assets va siempre a la red (la caché solo sin conexión): si se pidió mientras se subía un
// despliegue y se guardó uno viejo, con cacheFirst se quedaría atascado y el código nuevo no encontraría lo nuevo
async function networkFirst(req, cacheName) {
  const cache = await openCache(cacheName);
  try {
    const res = await fetch(req, { cache: 'no-cache' });
    if (res.ok && res.status === 200) store(cache, req, res.clone());
    return res;
  } catch (err) {
    const hit = await cached(cache, req, { ignoreVary: true });
    if (hit) return hit;
    throw err;
  }
}

async function staleWhileRevalidate(req, cacheName) {
  const cache = await openCache(cacheName);
  const hit = await cached(cache, req, { ignoreVary: true });
  const net = fetch(req).then((res) => {
    if (res.ok || res.type === 'opaque') store(cache, req, res.clone());
    return res;
  });
  return hit || net;
}

// 首頁（導覽）先問網路（我們加的，tools/sw_navigate.js）：網路有任何回應（含 503 維護頁、帶公告的首頁、轉址）都原樣用；
// 只有網路真的失敗（離線、斷線）才用快取裡的首頁；慢不算失敗（ro-gate 12 秒後會回維修頁），HZ_NAV_TIMEOUT 只是連線卡死的保險。
// 我們的首頁（200、同網域、text/html、非轉址、有 hz-preboot、引用的 build/ 檔都在這個 SHELL 快取）才更新快取那份。
const HZ_NAV_TIMEOUT = 45000;
async function hzShellHas(cache, html) {
  const refs = [...html.matchAll(/(?:src|href)="(?:\.\/|\/)?(build\/[^"?#]+)"/g)].map((m) => m[1]);
  if (!refs.length) return false;
  for (const u of refs) if (!(await cache.match(new URL(u, SCOPE).href, { ignoreVary: true }).catch(() => undefined))) return false;
  return true;
}
function hzNavigate(req) {
  const net = fetch(req, { cache: 'no-store' });
  const save = net.then(async (res) => {
    if (!res || res.status !== 200 || !res.ok || res.redirected || (res.type !== 'basic' && res.type !== 'cors')) return;
    if (!/^text\/html/i.test(res.headers.get('content-type') || '')) return;
    const keep = res.clone();
    const html = await res.clone().text();
    if (!html.includes('id="hz-preboot"')) return;
    const cache = await openCache(SHELL);
    if (cache && await hzShellHas(cache, html)) await cache.put(INDEX, keep).catch(() => {});
  }).catch(() => {});
  let timer = 0;
  const guard = new Promise((r) => { timer = setTimeout(r, HZ_NAV_TIMEOUT, 'hz-timeout'); });
  const fromCache = async () => {
    const hit = await caches.match(INDEX, { cacheName: SHELL, ignoreVary: true }).catch(() => undefined);
    return hit || net;   // 快取也沒有 → 照網路的結果（失敗就是瀏覽器自己的離線頁）
  };
  const res = Promise.race([net, guard]).then(
    (r) => { clearTimeout(timer); return r === 'hz-timeout' ? fromCache() : r; },
    () => { clearTimeout(timer); return fromCache(); });
  return { res, save };
}

// 安裝完要不要直接接手（我們加的，tools/sw_navigate.js）：沒有開著的頁面（不會打斷任何人），
// 或上一代是 11/25 以前「首頁先用快取」的 SW（SHELL 沒有 -nfN：只會一直送舊首頁，那一代的前端開局也會被伺服器擋）
// 注意：server.js 送 sw.js 時會在 SHELL 後面再加 -csp<模式>（例如 …-nf2-cspreport），所以 -nfN 後面可以接 -xxx，不能只比結尾
async function hzSkipIfSafe() {
  try {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const olds = (await caches.keys()).filter((k) => k.startsWith('ro-shell-') && k !== SHELL);
    if (!wins.length || (olds.length && olds.every((k) => !/-nf\d+(?:-|$)/.test(k)))) await self.skipWaiting();
  } catch {}
}

// 安裝時抓檔：失敗（非 2xx、斷線）最多試 HZ_PRECACHE_TRIES 次，全部失敗才讓安裝失敗（我們加的，tools/sw_navigate.js）
const HZ_PRECACHE_TRIES = 3;
const HZ_PRECACHE_WAIT = 20000;   // 每次抓檔等回應標頭最多這麼久（毫秒）
async function hzPrecacheFetch(u) {
  let last = null;
  for (let i = 0; i < HZ_PRECACHE_TRIES; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1500 * i));
    try {
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), HZ_PRECACHE_WAIT);   // 卡住的連線不要讓安裝永遠停在 installing
      const res = await fetch(new Request(u, { cache: 'reload', signal: ctl.signal })).finally(() => clearTimeout(tm));
      if (res.ok) return res;
      last = new Error(u + ': ' + res.status);
    } catch (err) { last = err; }
  }
  throw last;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  // la música va por <audio>, que pide trozos (Range): esa la sirve la red tal cual
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(staleWhileRevalidate(req, FONTS));
    return;
  }
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return;

  // solo la portada es el juego; otras páginas (legal.html) van a la red como cualquier web
  if (req.mode === 'navigate' && (url.pathname === SCOPE.pathname || url.pathname === SCOPE.pathname + 'index.html')) {
    { const nav = hzNavigate(req); e.respondWith(nav.res); e.waitUntil(nav.save); }
    return;
  }
  if (url.pathname === SCOPE.pathname + 'assets/manifest.json') {
    e.respondWith(networkFirst(req, ASSETS));
    return;
  }
  if (url.pathname.startsWith(SCOPE.pathname + 'assets/')) {
    e.respondWith(cacheFirst(req, ASSETS, ASSETS));
    return;
  }
  e.respondWith(caches.match(req, { cacheName: SHELL, ignoreSearch: true, ignoreVary: true }).catch(() => undefined).then((r) => r || fetch(req)));
});

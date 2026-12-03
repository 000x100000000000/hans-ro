#!/usr/bin/env python3
"""Build hans-client/dist from hans-client/upstream.

Every edit is an exact-string replacement that must match, so a drifted
upstream capture fails loudly instead of silently skipping a fix.

    python3 hans-client/tools/apply_patches.py
"""
import os
import re
import shutil
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), ".."))
UP = os.path.join(ROOT, "upstream")
DIST = os.path.join(ROOT, "dist")

MAIN = "build/main-BNOcv2PN.hz4a1ff687.js"
SOUL = "build/soul_linker-DllBVIRO.hz84c9b7bd.js"
CSS = "build/main-D3mWrOYd.css"
SPLASH = "hans-splash.js"

files = {}


def load(rel):
    with open(os.path.join(UP, rel), encoding="utf8") as fh:
        files[rel] = fh.read()


def replace(rel, old, new, label, count=1):
    text = files[rel]
    found = text.count(old)
    if found != count:
        sys.exit(f"[{label}] expected {count} match(es) in {rel}, found {found}")
    files[rel] = text.replace(old, new)
    print(f"ok  {label} ({rel})")


def regex(rel, pattern, repl, label, min_count=1):
    new, n = re.subn(pattern, repl, files[rel])
    if n < min_count:
        sys.exit(f"[{label}] regex matched {n} (< {min_count}) in {rel}")
    files[rel] = new
    print(f"ok  {label} x{n} ({rel})")


for rel in (MAIN, SOUL, CSS, SPLASH, "index_response.html", "sw.js"):
    load(rel)

# ---------------------------------------------------------------------------
# 1. Vault: String.fromCharCode(...bigArray) overflows the call stack and the
#    surrounding catch{} hid it. Same fix as coffee-surviors (Fx, 32 KB chunks).
# ---------------------------------------------------------------------------
replace(
    MAIN,
    "const ub=a=>btoa(String.fromCharCode(...a)),",
    'const ub=a=>{let t="";for(let o=0;o<a.length;o+=32768)t+=String.fromCharCode.apply(null,a.subarray(o,o+32768));return btoa(t)},',
    "vault-chunked-btoa",
)
replace(
    MAIN,
    "Q===a&&oi(vm(a.id),`${ub(e)}.${ub(s)}`)}catch{}}async function P1(",
    'Q===a&&oi(vm(a.id),`${ub(e)}.${ub(s)}`)}catch(err){console.warn("[vault] local recovery vault not written",err)}}async function P1(',
    "vault-log-instead-of-swallow",
)

# ---------------------------------------------------------------------------
# 2. Guest 403 spam: consult guest-status before POST /api/guest and never
#    retry a guestClosed answer.
# ---------------------------------------------------------------------------
replace(
    MAIN,
    "async function km(){if(xt()||Q)return;const a=uh(dh),e=Xh(!1);",
    'let hansGuestOff=!1,hansGuestAt=0;async function hansGuestClosed(){const n=Date.now();if(hansGuestOff&&n-hansGuestAt<6e4)return!0;try{const r=await fetch(E1()+"guest-status",{cache:"no-store"});if(r.ok){const j=await r.json();hansGuestOff=!!(j&&j.off);hansGuestAt=n;return hansGuestOff}}catch{}return!1}async function km(){if(xt()||Q)return;if(await hansGuestClosed())return;const a=uh(dh),e=Xh(!1);',
    "guest-skip-post-when-closed",
)
replace(
    MAIN,
    'catch(s){if(ni(s))return void alert(Mr(s.body));++mb<=3&&window.setTimeout(()=>void km(),2e4*mb);return}if(!Q){for(const s of[...Object.keys(a)',
    'catch(s){if(s&&s.code==="guestClosed"){hansGuestOff=!0;hansGuestAt=Date.now();return}if(ni(s))return void alert(Mr(s.body));++mb<=3&&window.setTimeout(()=>void km(),2e4*mb);return}if(!Q){for(const s of[...Object.keys(a)',
    "guest-no-retry-on-guestClosed",
)

# ---------------------------------------------------------------------------
# 3. Desktop lazy icon/item textures (RO_LZ was touch-only).
#    ?nolazy keeps the old eager behaviour as an escape hatch.
# ---------------------------------------------------------------------------
replace(
    SOUL,
    "RO_LZ.on = !/[?&]nolazy/.test(location.search) && (matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window);",
    "RO_LZ.on = !/[?&]nolazy/.test(location.search);",
    "desktop-lazy-textures",
)

# ---------------------------------------------------------------------------
# 4. News: "V0.19.1 V0.19.1 — ..." doubled version in the tab label.
#    (Kx / J_ / Q_ are three copies of the same zh-TW text; EN/ES bodies are
#    not translated by this patch.)
# ---------------------------------------------------------------------------
regex(
    MAIN,
    r"(?m)^## (V\d+(?:\.\d+)+) \1 — ",
    r"## \1 — ",
    "news-dedupe-version-heading",
    min_count=3,
)

# ---------------------------------------------------------------------------
# 5. hans-splash.js (standalone file) and its embedded copy inside main.
# ---------------------------------------------------------------------------
LANG_JS = (
    "function hzT(zh, en) { var l = ''; try { l = String(JSON.parse(localStorage.getItem('ro-survivors:settings') || '{}').lang || ''); } catch (e) { } "
    "l = l || document.documentElement.lang || 'zh-TW'; return /^zh/i.test(l) ? zh : en; }\n"
)


def splash_patch(rel):
    # shared language helper inside the main splash IIFE
    replace(
        rel,
        "var doc = document, $ = function (s, r) { return (r || doc).querySelector(s); };\n",
        "var doc = document, $ = function (s, r) { return (r || doc).querySelector(s); };\n  " + LANG_JS,
        "splash-lang-helper",
    )
    replace(rel, "SUB = '打裝備 · 放置 · 升級 · 爬塔'", "SUB = hzT('打裝備 · 放置 · 升級 · 爬塔', 'Loot · Idle · Level · Climb')", "i18n-sub")
    replace(rel, "op.innerHTML = ' · 伺服器營運：<b>HANS</b>';", "op.innerHTML = hzT(' · 伺服器營運：<b>HANS</b>', ' · Operated by <b>HANS</b>');", "i18n-operator")
    replace(
        rel,
        "'更新公告' + (n.ver ? '・' + n.ver : '')",
        "hzT('更新公告', 'Update notes') + (n.ver ? '・' + n.ver : '')",
        "i18n-news-tag",
    )
    replace(rel, "more.textContent = '看完整內容 ›';", "more.textContent = hzT('看完整內容 ›', 'Read more ›');", "i18n-news-more")

    # guest-closed panel
    replace(
        rel,
        "var off = false, MSG = '暫停訪客使用', doc = document;",
        "var off = false, MSG_ZH = '暫停訪客使用', MSG_EN = 'Guest play paused', MSG = MSG_ZH, doc = document;\n  " + LANG_JS,
        "noguest-lang-helper",
    )
    replace(
        rel,
        "function apply() {\n    var play = doc.getElementById('sp-play')",
        "function apply() {\n    MSG = hzT(MSG_ZH, MSG_EN);\n    var play = doc.getElementById('sp-play')",
        "noguest-msg-lang",
    )
    replace(
        rel,
        "請點上方「建立帳號」或「登入」後再開始遊戲。</div>';",
        "' + hzT('請點上方「建立帳號」或「登入」後再開始遊戲。', 'Please create an account or log in above to start playing.') + '</div>';",
        "noguest-hint-lang",
    )
    replace(
        rel,
        "if (sp && sp.textContent === MSG && play.dataset.hansNgText)",
        "if (sp && (sp.textContent === MSG_ZH || sp.textContent === MSG_EN) && play.dataset.hansNgText)",
        "noguest-restore-either-lang",
    )

    # notice: unify dismiss keys with the Worker (ro-notice-id-<id>) and localize
    replace(
        rel,
        "var doc = document;\n  var BAR =",
        "var doc = document;\n  " + LANG_JS + "  var BAR =",
        "notice-lang-helper",
    )
    replace(
        rel,
        "    var k = key(N);\n    try { if (localStorage.getItem(k)) return; } catch (e) { }",
        "    var k = key(N), k2 = N.id ? 'ro-notice-id-' + N.id : '';\n    try { if (localStorage.getItem(k) || (k2 && localStorage.getItem(k2))) return; } catch (e) { }",
        "notice-read-both-keys",
    )
    replace(rel, "txt(N.title || '公告')", "txt(N.title || hzT('公告', 'Notice'))", "i18n-notice-title")
    replace(
        rel,
        "x.setAttribute('aria-label', '關閉公告');",
        "x.setAttribute('aria-label', hzT('關閉公告', 'Dismiss notice'));",
        "i18n-notice-aria",
    )
    replace(rel, "x.textContent = '✕ 知道了，關閉';", "x.textContent = hzT('✕ 知道了，關閉', '✕ Got it, dismiss');", "i18n-notice-close")
    replace(
        rel,
        "x.addEventListener('click', function () { try { localStorage.setItem(k, '1'); } catch (e) { } el.remove(); });",
        "x.addEventListener('click', function () { try { localStorage.setItem(k, '1'); if (k2) localStorage.setItem(k2, '1'); } catch (e) { } el.remove(); });",
        "notice-write-both-keys",
    )

    # layout / stacking fixes (new IIFE appended after the notice IIFE)
    replace(
        rel,
        "if (doc.body) go(); else doc.addEventListener('DOMContentLoaded', go);\n})();\n",
        "if (doc.body) go(); else doc.addEventListener('DOMContentLoaded', go);\n})();\n" + LAYOUT_JS,
        "layout-fix-iife",
    )


LAYOUT_JS = r"""
// hans-ro layout fix: keep #ro-notice, .sp-top, .sp-card and .sp-foot from stacking on top of each other.
//   - #ro-notice sits above the splash but below #news-popup and is hidden while any .overlay is open
//   - the splash is pushed below the notice and reserves room for the fixed footer
(function () {
  if (window.__hansLayoutFix) return; window.__hansLayoutFix = 1;
  var doc = document, root = doc.documentElement;
  var st = doc.createElement('style'); st.id = 'hans-layout-fix-css';
  st.textContent = [
    '#ro-notice{z-index:36!important;max-height:min(40vh,300px);overflow-y:auto;box-sizing:border-box;overscroll-behavior:contain}',
    'body:has(.overlay:not(.hidden)) #ro-notice{display:none!important}',
    '#splash:not(.menu){top:var(--hz-notice-h,0px)!important;padding-top:56px!important;padding-bottom:var(--hz-foot,24px)!important;box-sizing:border-box}',
    '#splash:not(.menu) .sp-card{max-height:calc(100dvh - var(--hz-notice-h,0px) - 56px - var(--hz-foot,24px) - var(--hz-logo-h,0px))!important}',
    '@media(orientation:landscape){#splash:not(.menu) .sp-logo{min-height:0;max-height:100%;overflow-y:auto;scrollbar-width:thin}}',
    'body:has(#ro-notice) .sp-top{top:calc(var(--hz-notice-h,0px) + max(14px,env(safe-area-inset-top)))!important}'
  ].join('\n');
  (doc.head || root).appendChild(st);
  function h(el) { return el && el.getClientRects().length ? Math.ceil(el.getBoundingClientRect().height) : 0; }
  function sync() {
    var sp = doc.getElementById('splash'), card = doc.querySelector('#splash:not(.menu) .sp-card'), logo = doc.querySelector('#splash:not(.menu) .sp-logo');
    var n = h(doc.getElementById('ro-notice')), f = h(doc.querySelector('#splash:not(.menu) .sp-foot'));
    var reserve = f ? f + 16 : 24;
    if (f && card && card.getClientRects().length) {
      var fb = doc.querySelector('#splash .sp-foot').getBoundingClientRect(), cb = card.getBoundingClientRect();
      if (fb.right <= cb.left + 1) reserve = 24;
    }
    var stacked = sp && getComputedStyle(sp).gridTemplateColumns.trim().split(/\s+/).length < 2;
    root.style.setProperty('--hz-notice-h', n + 'px');
    root.style.setProperty('--hz-foot', reserve + 'px');
    root.style.setProperty('--hz-logo-h', stacked && logo ? h(logo) + 14 + 'px' : '0px');
  }
  function start() { sync(); setInterval(sync, 500); window.addEventListener('resize', sync); window.addEventListener('orientationchange', sync); }
  if (doc.body) start(); else doc.addEventListener('DOMContentLoaded', start);
})();
"""

splash_patch(SPLASH)
# The copy embedded in main is an older revision: patch only the pieces it shares.
try:
    splash_patch(MAIN)
except SystemExit as exc:
    sys.exit(f"embedded splash copy drifted: {exc}")

# ---------------------------------------------------------------------------
# 6. Reg bar copy (EN) -- standalone splash only; embedded copy has older text.
# ---------------------------------------------------------------------------
replace(
    SPLASH,
    "show(L > 0 ? '新帳號開放註冊：第 ' + WV + ' 波 剩餘 ' + fmt(L) + '／100（今天 9～20 點每整點開放 100 名，總數 1,200 名；同一個網路限 1 個帳號）' + mail\n"
    "        : (WV >= 12 || H >= 20 ? '今天 1,200 個新帳號名額已全部額滿，謝謝大家的支持！' : '第 ' + WV + ' 波名額已額滿，下一個整點開放第 ' + (WV + 1) + ' 波 100 名（總數 1,200 名）'));",
    "show(L > 0 ? hzT('新帳號開放註冊：第 ' + WV + ' 波 剩餘 ' + fmt(L) + '／100（今天 9～20 點每整點開放 100 名，總數 1,200 名；同一個網路限 1 個帳號）' + mail,\n"
    "          'New accounts open: wave ' + WV + ', ' + fmt(L) + '/100 left (100 slots every hour 9:00-20:00 Taiwan time, 1,200 total; one account per network)' + (j.on ? ' (a mailbox you can read is required)' : ''))\n"
    "        : (WV >= 12 || H >= 20 ? hzT('今天 1,200 個新帳號名額已全部額滿，謝謝大家的支持！', 'All 1,200 new-account slots for today are taken. Thank you for your support!')\n"
    "          : hzT('第 ' + WV + ' 波名額已額滿，下一個整點開放第 ' + (WV + 1) + ' 波 100 名（總數 1,200 名）', 'Wave ' + WV + ' is full; wave ' + (WV + 1) + ' (100 slots) opens at the next full hour (1,200 total)')));",
    "i18n-regbar",
)

# ---------------------------------------------------------------------------
# 7. CSS: same stacking rules for pages where the script has not run yet.
# ---------------------------------------------------------------------------
files[CSS] += (
    "\n/* hans-ro fixes */\n"
    "#ro-notice{z-index:36!important;max-height:min(40vh,300px);overflow-y:auto;box-sizing:border-box}\n"
    "body:has(.overlay:not(.hidden)) #ro-notice{display:none!important}\n"
)

# ---------------------------------------------------------------------------
# 8. index.html: drop edge-injected bits that are not part of the client.
# ---------------------------------------------------------------------------
html = files["index_response.html"]
html, n1 = re.subn(
    r'<input type="checkbox" id="ro-nx".*?</script>(?=\s*\n)',
    "",
    html,
    count=1,
    flags=re.S,
)
if n1 != 1:
    sys.exit("index: Worker-injected #ro-notice block not found")
html, n2 = re.subn(r"\n\s*<script>\(function\(\)\{function c\(\)\{var b=a\.contentDocument.*?</script>", "", html, count=1, flags=re.S)
if n2 != 1:
    sys.exit("index: Cloudflare challenge-platform script not found")
files["index.html"] = html
print("ok  index.html cleaned (Worker notice + CF challenge script removed)")

# service worker: new shell cache so patched same-URL bundles replace cached copies
replace("sw.js", "ro-shell-0e8dcfd38b1f-hz1bdf814c-nf3-cspreport", "ro-shell-0e8dcfd38b1f-hz1bdf814c-nf3-cspreport-hansro1", "sw-bump-shell-cache")

# ---------------------------------------------------------------------------
# write dist
# ---------------------------------------------------------------------------
if os.path.isdir(DIST):
    shutil.rmtree(DIST)
shutil.copytree(UP, DIST, ignore=shutil.ignore_patterns("index_response.html"))
for rel, text in files.items():
    if rel == "index_response.html":
        continue
    out = os.path.join(DIST, rel)
    os.makedirs(os.path.dirname(out) or DIST, exist_ok=True)
    with open(out, "w", encoding="utf8", newline="") as fh:
        fh.write(text)
print("dist written to", DIST)

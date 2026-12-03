// HANS 伺服器的入口頁外觀（使用者 2026-11-13）：金色 RO（圓體古文＋金屬漸層）、藍色緞帶「SURVIVOR／倖存者」、小標、
// 我們的網址、夜晚普隆德拉背景（景深＋雲霧＋月光）、頁尾「伺服器營運：HANS」、分頁標題。選角畫面左上的小 logo 同一套。
//   兩個地方會跑這支（哪個先到都行，只會做一次）：
//     1. tools/patch_mods.js 的 splashMod 建置時把整支內嵌進遊戲 main（熱更新就生效）
//     2. server.js 送 index.html 時加的 <script src="hans-splash.js">（頁面一出來就套好，不會先閃一下官方的塔）
//   文字一律「換新節點」：遊戲切語言時會把它記下的原始文字節點重設成翻譯，新節點不受影響。
//   走動的怪物名單、關掉塔頂雲霧特效在 patch_mods.js（那兩個在遊戲程式裡）。
(function () {
  if (window.__hansSplash) return; window.__hansSplash = 1;
  var URL_TEXT = 'ro.hans-webgametw.com', SUB = hzT('打裝備 · 放置 · 升級 · 爬塔', 'Loot · Idle · Level · Climb'), BG = 'hans-splash-bg.jpg';
  var doc = document, $ = function (s, r) { return (r || doc).querySelector(s); };
  function hzT(zh, en) { var l = ''; try { l = String(JSON.parse(localStorage.getItem('ro-survivors:settings') || '{}').lang || ''); } catch (e) { } l = l || document.documentElement.lang || 'zh-TW'; return /^zh/i.test(l) ? zh : en; }

  var font = doc.createElement('link'); font.rel = 'stylesheet';
  font.href = 'https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@900&family=Uncial+Antiqua&display=swap';
  doc.head.appendChild(font);

  var GOLD = 'linear-gradient(180deg,#fffef2 0%,#fff3ae 12%,#ffd84d 30%,#f2ae1c 46%,#a9650b 51%,#d9930f 58%,#ffd659 74%,#fff4bd 88%,#c98a12 100%)';
  var FOG_MASK = 'linear-gradient(180deg,#000 0%,#000 26%,transparent 44%,transparent 66%,#000 84%,#000 100%)';
  var css = [
    /* 金色 RO */
    '.sp-logo-name span.hz-ro,.brand-name span.hz-ro{font-family:"Uncial Antiqua",Georgia,serif;font-weight:400;background:' + GOLD + ';-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}',
    '.sp-logo-name span.hz-ro{filter:drop-shadow(1px 0 0 #7a4406) drop-shadow(-1px 0 0 #7a4406) drop-shadow(0 -1px 0 #7a4406) drop-shadow(0 1px 0 #7a4406) drop-shadow(0 0 1px #fff2b0) drop-shadow(1.5px 0 0 #4a2703) drop-shadow(-1.5px 0 0 #4a2703) drop-shadow(0 -1.5px 0 #4a2703) drop-shadow(0 3px 0 #4a2703) drop-shadow(0 6px 0 #2e1802) drop-shadow(0 14px 16px rgba(20,10,0,.55))}',
    '.brand-name span.hz-ro{filter:drop-shadow(1px 0 0 #5a3206) drop-shadow(-1px 0 0 #5a3206) drop-shadow(0 -1px 0 #5a3206) drop-shadow(0 1px 0 #5a3206) drop-shadow(0 3px 0 #2e1802) drop-shadow(0 7px 9px rgba(20,10,0,.5))}',
    /* 緞帶：中間主帶＋後方兩條燕尾＋摺角 */
    '.sp-logo-name b.hz-rb,.brand-name b.hz-rb{position:relative;display:block;padding:0;background:none;clip-path:none;text-indent:0;filter:drop-shadow(0 8px 10px rgba(8,16,60,.5))}',
    '.hz-rb .rb-band{position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;font-style:normal;line-height:1;padding:.2em 1.25em .16em;text-indent:.22em;color:#fff;-webkit-text-fill-color:#fff;' +
      'background:linear-gradient(180deg,rgba(255,255,255,.42) 0%,rgba(255,255,255,.08) 16%,rgba(255,255,255,0) 40%,rgba(4,10,50,.12) 72%,rgba(4,10,50,.45) 100%),linear-gradient(90deg,#1a3384 0%,#2f55b8 14%,#5d87e6 36%,#8fb4fb 50%,#5d87e6 64%,#2f55b8 86%,#1a3384 100%);' +
      'box-shadow:inset 0 0 0 1px rgba(255,255,255,.22);text-shadow:0 2px 0 #142a6b,0 3px 6px rgba(5,10,50,.5)}',
    '.hz-rb .rb-band::before{content:"";position:absolute;left:.3em;right:.3em;top:.1em;bottom:.1em;border-top:1.5px dashed rgba(255,233,168,.75);border-bottom:1.5px dashed rgba(255,233,168,.75);pointer-events:none}',
    '.hz-rb .rb-zh{font:900 max(.5em,11px) "Noto Serif TC",serif;font-style:normal;letter-spacing:.5em;text-indent:.5em;line-height:1.15;margin-top:.12em;background:linear-gradient(#fff6c8,#ffd659 60%,#e0a52a);' +
      '-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;text-shadow:none;filter:drop-shadow(0 1.5px 0 #142a6b)}',
    '.hz-rb .rb-tail{position:absolute;z-index:0;top:.32em;height:100%;width:2.1em}',
    '.hz-rb .rb-tail.l{left:-1.45em;background:linear-gradient(180deg,rgba(255,255,255,.2),rgba(0,0,40,.35)),linear-gradient(90deg,#3558b8,#16296e);clip-path:polygon(0 0,100% 0,100% 100%,0 100%,30% 50%)}',
    '.hz-rb .rb-tail.r{right:-1.45em;background:linear-gradient(180deg,rgba(255,255,255,.2),rgba(0,0,40,.35)),linear-gradient(270deg,#3558b8,#16296e);clip-path:polygon(0 0,100% 0,70% 50%,100% 100%,0 100%)}',
    '.hz-rb .rb-fold{position:absolute;z-index:1;top:100%;width:.65em;height:.32em;background:#0c1a4d}',
    '.hz-rb .rb-fold.l{left:0;clip-path:polygon(0 0,100% 0,100% 100%)}',
    '.hz-rb .rb-fold.r{right:0;clip-path:polygon(0 0,100% 0,0 100%)}',
    /* 背景：夜晚普隆德拉。底圖微柔焦；:before 是景深（天空、近景地板更糊，中段建築清楚） */
    '#splash .sp-bg{background:url(' + BG + ') 50% 58% / cover no-repeat;filter:saturate(1.15) brightness(1.38) contrast(1.02) blur(.6px)}',
    '#splash .sp-bg:before{-webkit-mask-image:' + FOG_MASK + ';mask-image:' + FOG_MASK + ';-webkit-mask-size:100% 100%;mask-size:100% 100%;-webkit-mask-position:0 0;mask-position:0 0;-webkit-mask-composite:source-over;mask-composite:add;filter:blur(5px)}',
    '#splash .sp-swirl{display:none}',
    '#splash .sp-veil,#splash.menu .sp-veil{background:radial-gradient(ellipse 90% 85% at 50% 48%,transparent 58%,rgba(3,6,30,.48) 100%),linear-gradient(180deg,rgba(6,10,44,.3) 0%,transparent 26%),linear-gradient(0deg,rgba(4,8,30,.35),transparent 22%)}',
    '.hz-moon{position:absolute;z-index:-2;left:0;top:0;width:100%;height:100%;pointer-events:none;background:radial-gradient(ellipse 38% 34% at 44% 22%,rgba(190,205,255,.22),transparent 70%);animation:hz-pulse 7s ease-in-out infinite alternate}',
    '@keyframes hz-pulse{from{opacity:.65}to{opacity:1}}',
    /* 雲霧：三層寬 200% 的霧帶慢慢橫飄（後半跟前半一樣，所以接得起來） */
    '.hz-fog{position:absolute;z-index:-2;left:0;width:200%;pointer-events:none;filter:blur(12px) brightness(1.5);will-change:transform;animation:hz-drift linear infinite}',
    '.hz-fog.a{top:44%;height:34%;animation-duration:70s;background:radial-gradient(ellipse 14% 46% at 8% 55%,rgba(170,195,255,.30),transparent 70%),radial-gradient(ellipse 18% 38% at 27% 40%,rgba(150,180,250,.24),transparent 70%),radial-gradient(ellipse 12% 50% at 42% 62%,rgba(190,210,255,.26),transparent 70%),' +
      'radial-gradient(ellipse 14% 46% at 58% 55%,rgba(170,195,255,.30),transparent 70%),radial-gradient(ellipse 18% 38% at 77% 40%,rgba(150,180,250,.24),transparent 70%),radial-gradient(ellipse 12% 50% at 92% 62%,rgba(190,210,255,.26),transparent 70%)}',
    '.hz-fog.b{top:62%;height:40%;opacity:.9;animation-duration:42s;animation-direction:reverse;background:radial-gradient(ellipse 20% 42% at 12% 60%,rgba(200,215,255,.26),transparent 70%),radial-gradient(ellipse 15% 55% at 35% 45%,rgba(160,185,245,.22),transparent 70%),' +
      'radial-gradient(ellipse 20% 42% at 62% 60%,rgba(200,215,255,.26),transparent 70%),radial-gradient(ellipse 15% 55% at 85% 45%,rgba(160,185,245,.22),transparent 70%)}',
    '.hz-fog.c{top:4%;height:30%;opacity:.7;animation-duration:110s;background:radial-gradient(ellipse 22% 40% at 15% 50%,rgba(120,140,220,.22),transparent 70%),radial-gradient(ellipse 16% 34% at 38% 60%,rgba(140,160,235,.16),transparent 70%),' +
      'radial-gradient(ellipse 22% 40% at 65% 50%,rgba(120,140,220,.22),transparent 70%),radial-gradient(ellipse 16% 34% at 88% 60%,rgba(140,160,235,.16),transparent 70%)}',
    '@keyframes hz-drift{from{transform:translateX(0)}to{transform:translateX(-50%)}}',
    '#splash .sp-motes i{background:rgba(200,220,255,.8);box-shadow:0 0 6px rgba(160,190,255,.9)}',
    '#splash.sp-updating .hz-fog,#splash.sp-updating .hz-moon{display:none}',
    '@media(prefers-reduced-motion:reduce){.hz-fog,.hz-moon{animation:none}}'
  ].join('\n');
  var st = doc.createElement('style'); st.id = 'hans-splash-css'; st.textContent = css; doc.head.appendChild(st);

  function text(el, s) { if (el) el.replaceChildren(doc.createTextNode(s)); }
  function logo(box, nameSel) {
    if (!box) return;
    var name = $(nameSel, box), ro = name && $('span', name), rb = name && $('b', name);
    if (ro) ro.classList.add('hz-ro');
    if (rb) {
      rb.classList.add('hz-rb');
      rb.innerHTML = '<i class="rb-tail l"></i><i class="rb-tail r"></i><i class="rb-fold l"></i><i class="rb-fold r"></i><em class="rb-band">Survivor<i class="rb-zh">倖存者</i></em>';
    }
    for (var i = 0; i < box.children.length; i++) if (box.children[i].tagName === 'SMALL') { text(box.children[i], SUB); break; }
  }
  var splash = doc.getElementById('splash');
  logo($('#splash .sp-logo'), '.sp-logo-name');       // 入口頁大 logo
  logo($('#charselect .brand'), '.brand-name');       // 選角畫面左上的小 logo
  var tags = doc.querySelectorAll('#splash .sp-tags .sp-tag');
  if (tags[0]) text(tags[0], 'HANS · BETA');
  if (tags[1]) text(tags[1], URL_TEXT);

  var veil = splash && $('.sp-veil', splash);
  if (veil) ['hz-moon', 'hz-fog c', 'hz-fog a', 'hz-fog b'].forEach(function (c) { var d = doc.createElement('div'); d.className = c; splash.insertBefore(d, veil); });

  var meta = $('#splash .sp-meta');
  if (meta && !$('.hz-op', meta)) {
    // 還沒被伺服器拿掉的「Fan game por Reven4nt」（熱更新先到、伺服器還是舊版時）一起拿掉
    var a = $('a[href*="x.com/Reven4nt"]', meta);
    if (a) { var sp = a.previousElementSibling; [a.previousSibling, a].forEach(function (n) { if (n) n.remove(); }); if (sp && sp.tagName === 'SPAN') { if (sp.previousSibling && sp.previousSibling.nodeType === 3) sp.previousSibling.remove(); sp.remove(); } }
    var op = doc.createElement('span'); op.className = 'hz-op'; op.innerHTML = hzT(' · 伺服器營運：<b>HANS</b>', ' · Operated by <b>HANS</b>'); meta.appendChild(op);
  }
  // 公告卡（使用者 2026-11-13）：logo 下面直接顯示最新一次更新的重點，按鈕打開「最新消息」看全文。
  //   資料是 hans-news.json（建置時 tools/hans_mods/10_cleanup.js 從 i18n/hans_news.json 的最新一筆產生）；抓不到就不顯示。
  var box = $('#splash .sp-logo');
  if (box && window.fetch) fetch('hans-news.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (n) {
    if (!n || !n.title || $('.hz-news', box)) return;
    var d = /^\d{4}-(\d{2})-(\d{2})$/.exec(n.date || ''), card = doc.createElement('div'); card.className = 'hz-news';
    var h = doc.createElement('div'); h.className = 'hz-news-h';
    var tag = doc.createElement('span'); tag.textContent = (d ? (+d[1]) + '/' + (+d[2]) + ' ' : '') + hzT('更新公告', 'Update notes') + (n.ver ? '・' + n.ver : ''); h.appendChild(tag);
    var ul = doc.createElement('ul');
    (n.highlights || []).slice(0, 6).forEach(function (s) { var li = doc.createElement('li'); li.textContent = s; ul.appendChild(li); });
    var more = doc.createElement('button'); more.type = 'button'; more.className = 'hz-news-more'; more.textContent = hzT('看完整內容 ›', 'Read more ›');
    more.onclick = function () { var b = doc.getElementById('news-btn'); if (b) b.click(); };
    card.appendChild(h); card.appendChild(ul); card.appendChild(more); box.appendChild(card);
  }).catch(function () {});
  // 註冊名額公告（使用者 2026-11-25：「12 點開放 1500 名額，寫在首頁黃色的公告」）：問伺服器 GET api/regmail，有設批次名額（quota）才顯示。
  //   還沒開放 → 「M/D HH:MM 開放 N 個新帳號名額」；開放中 → 「新帳號開放註冊中：剩餘 n／N」；額滿 → 「已額滿」；伺服器關註冊（closed）就不顯示。
  //   每 60 秒更新一次剩餘名額（只在首頁看得到時）。
  //   伺服器還沒有名額資料（還沒設批次、或伺服器是舊版）時，改讀 hans-regbar.json 的固定文字 {"text":"…","until":"ISO 時間"}
  //   （可以熱更新：放 hot/public/，不用重開；until 過了就不顯示）。伺服器有名額資料時一律以伺服器為準。
  function regBar() {
    if (!box || !window.fetch) return;
    var tw = function (ms) { var d = new Date(ms + 8 * 3600e3), p = function (n) { return (n < 10 ? '0' : '') + n; }; return (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()); };
    var fmt = function (n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
    var show = function (txt) {
      var bar = doc.getElementById('hz-regbar');
      if (!txt) { if (bar) bar.remove(); return; }
      if (!bar) { bar = doc.createElement('div'); bar.id = 'hz-regbar'; box.insertBefore(bar, $('.hz-news', box) || null); }
      bar.textContent = txt;
    };
    var fixed = function () {
      return fetch('hans-regbar.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (s) {
        var until = s && s.until ? Date.parse(s.until) : 0;
        show(s && typeof s.text === 'string' && s.text && !(until && Date.now() > until) ? s.text.slice(0, 120) : '');
      }).catch(function () { show(''); });
    };
    fetch('api/regmail', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !(j.quota > 0)) return fixed();
      if (j.closed) return show('');
      var mail = j.on ? '（需要可以收信的電子信箱）' : '';
      // 2026-12-03 站長：今天 9～20 點每整點開放一波 100 名（共 12 波、1,200 名；上一波剩餘不保留）→ 顯示「第 N 波：剩餘 L／100」
      var L = Math.max(0, j.left | 0), H = new Date(Date.now() + 8 * 3600e3).getUTCHours(), WV = Math.min(12, Math.max(1, H - 8));
      show(L > 0 ? hzT('新帳號開放註冊：第 ' + WV + ' 波 剩餘 ' + fmt(L) + '／100（今天 9～20 點每整點開放 100 名，總數 1,200 名；同一個網路限 1 個帳號）' + mail,
          'New accounts open: wave ' + WV + ', ' + fmt(L) + '/100 left (100 slots every hour 9:00-20:00 Taiwan time, 1,200 total; one account per network)' + (j.on ? ' (a mailbox you can read is required)' : ''))
        : (WV >= 12 || H >= 20 ? hzT('今天 1,200 個新帳號名額已全部額滿，謝謝大家的支持！', 'All 1,200 new-account slots for today are taken. Thank you for your support!')
          : hzT('第 ' + WV + ' 波名額已額滿，下一個整點開放第 ' + (WV + 1) + ' 波 100 名（總數 1,200 名）', 'Wave ' + WV + ' is full; wave ' + (WV + 1) + ' (100 slots) opens at the next full hour (1,200 total)')));
    }).catch(function () { fixed(); });
  }
  regBar(); setInterval(function () { if (!doc.hidden && $('#splash') && !$('#splash.menu')) regBar(); }, 60000);
  var st2 = doc.createElement('style'); st2.textContent = [
    '#hz-regbar{margin-top:6px;width:min(100%,430px);box-sizing:border-box;padding:8px 14px;border-radius:12px;background:linear-gradient(#ffe27a,#f2ae1c);color:#3a2203;font-weight:900;font-size:15px;line-height:1.45;text-align:center;box-shadow:0 6px 18px rgba(0,0,20,.4)}',
    '@media(max-width:820px),(max-height:620px){#hz-regbar{font-size:13px;padding:6px 10px;width:auto}}',
    '#splash.sp-updating #hz-regbar,#splash.menu #hz-regbar{display:none}',
    '.hz-news{margin-top:6px;width:min(100%,430px);box-sizing:border-box;padding:10px 14px 10px;border-radius:12px;background:rgba(10,18,56,.72);border:1px solid rgba(160,190,255,.35);box-shadow:0 6px 18px rgba(0,0,20,.4);color:#eaf0ff;text-align:left;line-height:1.45;font-size:14px;font-weight:700;backdrop-filter:blur(3px)}',
    '.hz-news-h{display:flex;align-items:center;gap:8px;margin-bottom:4px}',
    '.hz-news-h span{background:linear-gradient(#ffe27a,#f2ae1c);color:#3a2203;font-weight:900;font-size:12px;padding:2px 9px;border-radius:999px;letter-spacing:1px}',
    '.hz-news ul{margin:0;padding:0 0 0 1.15em}',
    '.hz-news li{margin:1px 0}',
    '.hz-news li::marker{color:#ffd659}',
    '.hz-news-more{margin-top:6px;padding:3px 12px;border:1px solid rgba(255,220,120,.6);border-radius:999px;background:rgba(255,214,89,.14);color:#ffe9a8;font:inherit;font-size:13px;cursor:pointer}',
    '.hz-news-more:hover{background:rgba(255,214,89,.3)}',
    '@media(max-width:820px),(max-height:620px){.hz-news{padding:6px 12px;font-size:13px;display:flex;align-items:center;gap:10px;width:auto}.hz-news ul{display:none}.hz-news-h{margin:0}.hz-news-more{margin:0}}',
    '#splash .sp-logo{z-index:3}',   /* 公告卡蓋在走動／飛行的怪物上面（使用者：公告比較重要） */
    '#splash.sp-updating .hz-news,#splash.menu .hz-news{display:none}'
  ].join('\n'); doc.head.appendChild(st2);

  doc.title = 'RO倖存者 · HANS 伺服器';
})();

// 暫停訪客（使用者 2026-11-14：「留住訪客的 UI 但文案寫 暫停訪客使用」）：伺服器 GET api/guest-status → {off:true} 時，
//   沒登入帳號的人在「訪客」分頁看到「暫停訪客使用」、開始按鈕停用；登入帳號後照常。開關在伺服器（tools/local_server/guestgate.js），不用改前端。
(function () {
  if (window.__hansNoGuest) return; window.__hansNoGuest = 1;
  var off = false, MSG_ZH = '暫停訪客使用', MSG_EN = 'Guest play paused', MSG = MSG_ZH, doc = document;
  function hzT(zh, en) { var l = ''; try { l = String(JSON.parse(localStorage.getItem('ro-survivors:settings') || '{}').lang || ''); } catch (e) { } l = l || document.documentElement.lang || 'zh-TW'; return /^zh/i.test(l) ? zh : en; }

  function isGuest() { var l = doc.getElementById('sp-leave'); return !l || l.classList.contains('hidden'); }
  function apply() {
    MSG = hzT(MSG_ZH, MSG_EN);
    var play = doc.getElementById('sp-play'), pane = doc.querySelector('[data-sp-pane="guest"]');
    if (!play || !pane) return;
    var on = off && isGuest(), note = doc.getElementById('hans-noguest'), sp = play.querySelector('span');
    if (on) {
      if (!note) {
        note = doc.createElement('div'); note.id = 'hans-noguest';
        note.style.cssText = 'margin:4px 0 8px;padding:10px 12px;border-radius:10px;background:rgba(120,20,20,.55);border:1px solid rgba(255,160,140,.6);color:#fff;font-weight:700;line-height:1.5;text-align:center';
        note.innerHTML = '<div style="font-size:18px;color:#ffd659">' + MSG + '</div><div style="font-size:13px;font-weight:600">' + hzT('請點上方「建立帳號」或「登入」後再開始遊戲。', 'Please create an account or log in above to start playing.') + '</div>';
        pane.insertBefore(note, pane.firstChild);
      }
      if (!play.disabled) { play.disabled = true; play.dataset.hansNg = '1'; }
      if (sp && sp.textContent !== MSG) { if (!play.dataset.hansNgText) play.dataset.hansNgText = sp.textContent; sp.textContent = MSG; }
    } else {
      if (note) note.remove();
      if (play.dataset.hansNg) { play.disabled = false; delete play.dataset.hansNg; }
      if (sp && (sp.textContent === MSG_ZH || sp.textContent === MSG_EN) && play.dataset.hansNgText) sp.textContent = play.dataset.hansNgText;
      delete play.dataset.hansNgText;
    }
  }
  doc.addEventListener('click', function (e) {
    if (off && isGuest() && e.target && e.target.closest && e.target.closest('#sp-play')) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
  function check() {
    fetch('api/guest-status', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j) { off = !!j.off; apply(); } }).catch(function () { });
  }
  function start() {
    check(); setInterval(check, 60000);
    new MutationObserver(function () { if (off) apply(); }).observe(doc.getElementById('splash') || doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'disabled'], characterData: true });
    window.addEventListener('ro-account', function () { setTimeout(apply, 0); });
  }
  if (doc.body) start(); else doc.addEventListener('DOMContentLoaded', start);
})();

// 首頁黃色公告（2026-11-26 RO1 NOTICEFE）：Cloudflare Worker ro-gate 只掛在 / 與 /index.html，網址帶查詢字串（/?v=…）不經過 Worker → 看不到公告。
//   使用者選「首頁自己拿公告」：開頁時抓 /hans-notice.json（伺服器 no-store；正式機 kvset.js 寫 KV notice 時同步寫 hot/public），
//   有內容又沒過期 → 插一條跟 Worker noticeBar 完全一樣的公告（同樣的 id ro-notice／ro-notice-x、樣式、文字、localStorage 關閉 key）。
//   頁面上已經有 #ro-notice（Worker 插的）就不插；同一則公告關過（任一邊關的）就不再出現。抓不到／格式不對：安靜略過。
//   判斷跟 Worker 的 getNotice／noticeKey 一樣：lines 要是非空陣列、until（毫秒）有值且已過 → 不顯示；key＝'ro-notice-'＋(title＋lines.join('|')) 逐字 h=(h*31+字碼)|0 的 36 進位。
//   ⚠ Worker 用 for…of（一個字＝一個 code point，取 charCodeAt(0)）：emoji 等 4 位元組字只算前半（高位代理），這裡照做，key 才會一樣。
//   這支會跑兩次（index.html 的 <script> 與 main 內嵌那份）→ window.__hansNotice 只做一次。
(function () {
  if (window.__hansNotice) return; window.__hansNotice = 1;
  var doc = document;
  function hzT(zh, en) { var l = ''; try { l = String(JSON.parse(localStorage.getItem('ro-survivors:settings') || '{}').lang || ''); } catch (e) { } l = l || document.documentElement.lang || 'zh-TW'; return /^zh/i.test(l) ? zh : en; }
  var BAR = "position:fixed;left:0;right:0;top:0;z-index:2147483000;padding:calc(env(safe-area-inset-top,0px) + 8px) 12px 8px;background:linear-gradient(180deg,#ffe27a,#f6b92b);color:#3a2600;font:700 clamp(12px,3.4vw,15px)/1.5 system-ui,-apple-system,'Noto Sans TC','Microsoft JhengHei',sans-serif;text-align:center;box-shadow:0 2px 12px rgba(0,0,0,.4)";
  var BTN = "display:block;margin:8px auto 0;min-width:120px;height:40px;padding:0 18px;border:0;border-radius:999px;background:#3a2600;color:#ffe27a;font:900 15px system-ui,-apple-system,'Noto Sans TC',sans-serif;cursor:pointer;touch-action:manipulation";
  function key(N) {
    var s = (N.title || '') + N.lines.join('|'), h = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i); h = (h * 31 + c) | 0;
      if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) { var d = s.charCodeAt(i + 1); if (d >= 0xDC00 && d <= 0xDFFF) i++; }   // 代理對：for…of 當一個字
    }
    return 'ro-notice-' + (h >>> 0).toString(36);
  }
  function ok(N) { return !!(N && typeof N === 'object' && Array.isArray(N.lines) && N.lines.length && !(N.until && Date.now() > N.until)); }
  function txt(v) { return v === null || v === undefined ? '' : String(v); }
  function bar(N) {
    if (!doc.body || doc.getElementById('ro-notice')) return;
    var k = key(N), k2 = N.id ? 'ro-notice-id-' + N.id : '';
    try { if (localStorage.getItem(k) || (k2 && localStorage.getItem(k2))) return; } catch (e) { }
    var el = doc.createElement('div'); el.id = 'ro-notice'; el.setAttribute('style', BAR);
    var t = doc.createElement('div'); t.setAttribute('style', 'font-weight:900;font-size:1.06em'); t.textContent = '📢 ' + txt(N.title || hzT('公告', 'Notice')); el.appendChild(t);
    for (var i = 0; i < N.lines.length; i++) { var l = doc.createElement('div'); l.textContent = txt(N.lines[i]); el.appendChild(l); }
    var x = doc.createElement('button'); x.id = 'ro-notice-x'; x.setAttribute('aria-label', hzT('關閉公告', 'Dismiss notice')); x.setAttribute('style', BTN); x.textContent = hzT('✕ 知道了，關閉', '✕ Got it, dismiss');
    x.addEventListener('click', function () { try { localStorage.setItem(k, '1'); if (k2) localStorage.setItem(k2, '1'); } catch (e) { } el.remove(); });
    el.appendChild(x);
    doc.body.insertBefore(el, doc.body.firstChild);
  }
  function go() {
    if (!window.fetch || doc.getElementById('ro-notice')) return;
    fetch('/hans-notice.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (N) { if (ok(N)) bar(N); }).catch(function () { });
  }
  window.__hansNoticeKey = key;   // 測試用（跟 Worker 的 noticeKey 對照）
  if (doc.body) go(); else doc.addEventListener('DOMContentLoaded', go);
})();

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

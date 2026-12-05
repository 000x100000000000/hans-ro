#!/usr/bin/env node
// Solo/offline play server for the patched Hans client.
// Extends the splash mock with guest/login/register/save/run + a tiny plaza WebSocket
// so character select → Prontera plaza → first field run can proceed without Hans's backend.
//
//   node tools/play-server.mjs [--port 8787] [--dir dist] [--assets play-assets]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? [...a, [v.slice(2), all[i + 1]]] : a), []));
const dirName = args.dir || 'dist';
const port = Number(args.port || process.env.PORT || 8787);
const siteDir = path.join(root, dirName);
const mockDir = path.join(root, 'mock-api');
const assetsDir = path.resolve(root, args.assets || process.env.PLAY_ASSETS || 'play-assets');
const dataFile = path.join(root, 'play-data', 'accounts.json');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp', '.gif': 'image/gif',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.bin': 'application/octet-stream',
};

const stats = { requests: 0, guestPosts: 0, guestStatusGets: 0, byPath: {}, ws: 0 };
const accounts = new Map(); // id -> {id,name,password,rev,doc,guest,recovery}
const sessions = new Map(); // token -> accountId
const names = new Map(); // lowerName -> {accountId, charId}
const runs = new Map(); // runId -> {id,accountId,stage,char,key,request}
const lobby = new Map(); // accountId -> {ws, person}

fs.mkdirSync(path.dirname(dataFile), { recursive: true });
if (fs.existsSync(dataFile)) {
  try {
    const raw = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
    for (const a of raw.accounts || []) accounts.set(a.id, a);
    for (const [tok, id] of Object.entries(raw.sessions || {})) sessions.set(tok, id);
    for (const [n, v] of Object.entries(raw.names || {})) names.set(n, v);
  } catch (e) {
    console.warn('play-data load failed', e.message);
  }
}

const persist = () => {
  const payload = {
    accounts: [...accounts.values()].map(a => ({ ...a, password: a.password || '' })),
    sessions: Object.fromEntries(sessions),
    names: Object.fromEntries(names),
  };
  fs.writeFileSync(dataFile, JSON.stringify(payload));
};

const send = (res, status, body, type = 'application/json; charset=utf-8') => {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'access-control-allow-origin': '*' });
  res.end(data);
};

const readBody = (req) => new Promise((resolve) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const raw = Buffer.concat(chunks).toString('utf8');
    if (!raw) return resolve({});
    try { resolve(JSON.parse(raw)); } catch { resolve({}); }
  });
});

const token = () => crypto.randomBytes(24).toString('base64url');
const id = () => crypto.randomBytes(6).toString('hex');
const emptyDoc = () => ({});

const tradeProjection = () => ({ uids: [], bound: [], cards: {}, ores: {}, kafra: 0 });
const saveReply = (a) => ({
  id: a.id,
  name: a.name || '',
  rev: a.rev,
  doc: a.doc || {},
  recovery: a.recovery ?? null,
  pending: [],
  px: 1,
  trade: tradeProjection(),
});

const auth = (req) => {
  const t = req.headers['x-session'];
  if (!t || !sessions.has(t)) return null;
  const a = accounts.get(sessions.get(t));
  return a || null;
};

const ensureAccount = (opts = {}) => {
  const a = {
    id: opts.id || id(),
    name: opts.name || '',
    password: opts.password || '',
    rev: opts.rev ?? 0,
    doc: opts.doc && typeof opts.doc === 'object' ? opts.doc : emptyDoc(),
    guest: !!opts.guest,
    recovery: opts.recovery ?? null,
  };
  accounts.set(a.id, a);
  return a;
};

const openSession = (a) => {
  const t = token();
  sessions.set(t, a.id);
  persist();
  return { ...saveReply(a), token: t };
};

const findFile = (rel) => {
  const clean = path.normalize(rel).replace(/^(\.\.(\/|\\|$))+/, '');
  const candidates = [
    path.join(assetsDir, clean.replace(/^assets\//, '')),
    path.join(siteDir, clean.startsWith('assets/') ? clean : path.join('assets', clean)),
    path.join(siteDir, clean),
  ];
  // When request is /assets/foo, also try play-assets/foo
  if (clean.startsWith('assets/')) {
    candidates.unshift(path.join(assetsDir, clean.slice('assets/'.length)));
  }
  for (const f of candidates) {
    if (f.startsWith(assetsDir) || f.startsWith(siteDir)) {
      if (fs.existsSync(f) && fs.statSync(f).isFile()) return f;
    }
  }
  return null;
};

const assetExists = (rel) => !!findFile(rel.startsWith('assets/') ? rel : 'assets/' + rel);

// Hans eagerly preloads every manifest entry and aborts splash with
// "下載資料不完全" if any sprite JSON 404s. Serve a filtered manifest of
// files that actually exist under play-assets/ + dist/assets/.
const buildPlayManifest = () => {
  // Prefer the Hans dist manifest (d2/h2 part paths, extra jobs/items) and drop
  // entries whose files are missing from play-assets. Fall back to coffee's copy.
  const hansSrc = path.join(siteDir, 'assets', 'manifest.json');
  const src = fs.existsSync(hansSrc) ? hansSrc : (findFile('assets/manifest.json') || hansSrc);
  const raw = JSON.parse(fs.readFileSync(src, 'utf8'));
  const out = {};
  let kept = 0, dropped = 0;
  for (const [cat, entries] of Object.entries(raw)) {
    if (cat === 'characters' || cat === 'equipment') {
      // Keep structure; missing part files are tolerated after splash (RO_LZ / lazy paths).
      out[cat] = entries;
      continue;
    }
    if (Array.isArray(entries)) {
      out[cat] = entries.filter((rel) => {
        const ok = assetExists(rel);
        if (ok) kept++; else dropped++;
        return ok;
      });
      continue;
    }
    if (entries && typeof entries === 'object') {
      const next = {};
      for (const [k, v] of Object.entries(entries)) {
        if (typeof v === 'string') {
          if (assetExists(v)) { next[k] = v; kept++; } else dropped++;
        } else if (v && typeof v === 'object') {
          // items/cards metadata — keep if icon/image exists, else keep entry anyway for data
          const file = v.icon || v.image;
          if (!file || assetExists(file)) { next[k] = v; kept++; } else dropped++;
        } else {
          next[k] = v;
        }
      }
      out[cat] = next;
      continue;
    }
    out[cat] = entries;
  }
  return { manifest: out, kept, dropped };
};
let playManifestCache = null;
const getPlayManifest = () => {
  if (!playManifestCache) playManifestCache = buildPlayManifest();
  return playManifestCache;
};

const apiHandlers = {
  async 'GET /api/guest-status'() {
    stats.guestStatusGets++;
    return { status: 200, body: { off: false } };
  },
  async 'POST /api/guest'(req, body) {
    stats.guestPosts++;
    const a = ensureAccount({ guest: true, doc: body.doc || {} });
    return { status: 200, body: openSession(a) };
  },
  async 'POST /api/register'(req, body) {
    const name = String(body.name || '');
    const password = String(body.password || '');
    if (!/^\w{3,16}$/.test(name) || password.length < 8) return { status: 400, body: { error: 'bad' } };
    if ([...accounts.values()].some(a => a.name.toLowerCase() === name.toLowerCase())) {
      return { status: 409, body: { error: 'nameTaken' } };
    }
    const a = ensureAccount({ name, password, doc: body.doc || {}, guest: false });
    return { status: 200, body: openSession(a) };
  },
  async 'POST /api/login'(req, body) {
    const name = String(body.name || '');
    const password = String(body.password || '');
    const a = [...accounts.values()].find(x => x.name && x.name.toLowerCase() === name.toLowerCase());
    if (!a || a.password !== password) return { status: 403, body: { error: 'wrong' } };
    return { status: 200, body: openSession(a) };
  },
  async 'POST /api/logout'(req) {
    const t = req.headers['x-session'];
    if (t) sessions.delete(t);
    persist();
    return { status: 200, body: { ok: true } };
  },
  async 'GET /api/save'(req) {
    const a = auth(req);
    if (!a) return { status: 401, body: { error: 'session' } };
    return { status: 200, body: saveReply(a) };
  },
  async 'PUT /api/save'(req, body) {
    const a = auth(req);
    if (!a) return { status: 401, body: { error: 'session' } };
    if (typeof body.rev === 'number' && body.rev !== a.rev) {
      return { status: 409, body: { error: 'conflict', rev: a.rev, doc: a.doc, soft: true, ...saveReply(a) } };
    }
    if (body.doc && typeof body.doc === 'object') a.doc = body.doc;
    else if (body.patch && typeof body.patch === 'object') {
      const doc = { ...a.doc };
      for (const [k, v] of Object.entries(body.patch)) {
        if (v == null) delete doc[k];
        else doc[k] = v;
      }
      a.doc = doc;
    }
    a.rev += 1;
    persist();
    return { status: 200, body: { rev: a.rev, px: 1, trade: tradeProjection() } };
  },
  async 'POST /api/name'(req, body) {
    const a = auth(req);
    if (!a) return { status: 401, body: { error: 'session' } };
    const charName = String(body.name || '');
    const cid = String(body.char || '');
    if (!charName || !cid) return { status: 400, body: { error: 'bad' } };
    const key = charName.caseFold ? charName.caseFold() : charName.toLowerCase();
    const taken = names.get(key);
    if (taken && (taken.accountId !== a.id || taken.charId !== cid)) {
      return { status: 409, body: { error: 'nameTaken' } };
    }
    names.set(key, { accountId: a.id, charId: cid });
    persist();
    return { status: 200, body: { ok: true } };
  },
  async 'POST /api/guest-name'(req, body) {
    return apiHandlers['POST /api/name'](req, body);
  },
  async 'POST /api/guest-names'() {
    return { status: 200, body: { ok: true } };
  },
  async 'POST /api/run'(req, body) {
    const a = auth(req);
    if (!a) return { status: 401, body: { error: 'session' } };
    const stage = String(body.stage || 'prontera');
    let cid = body.char;
    if (!cid) {
      try {
        const chars = JSON.parse(a.doc['characters.v1'] || '[]');
        cid = chars[0]?.id;
      } catch { /* ignore */ }
    }
    const key = String(body.key || token());
    const existing = [...runs.values()].find(r => r.accountId === a.id && r.key === key);
    if (existing) {
      return {
        status: 200,
        body: {
          run: existing.id,
          rewardRules: {},
          extraMonsters: [],
          cap: { jewels: 0 },
          inc: 0,
          used: 0,
          incenseProtocolVersion: 1,
        },
      };
    }
    const rid = token();
    runs.set(rid, { id: rid, accountId: a.id, stage, char: cid, key, request: body });
    return {
      status: 200,
      body: {
        run: rid,
        rewardRules: {},
        extraMonsters: [],
        cap: { jewels: 0 },
        inc: 0,
        used: 0,
        incenseProtocolVersion: 1,
      },
    };
  },
  async 'POST /api/op'(req, body) {
    const a = auth(req);
    if (!a) return { status: 401, body: { error: 'session' } };
    if (body.op === 'tick' || body.op === 'runstate') {
      return { status: 200, body: body.op === 'runstate' ? { s: 'open' } : { ok: true } };
    }
    if (body.op === 'loot') {
      return { status: 200, body: { ...saveReply(a), granted: { gear: [], cards: [], eggs: [], mats: {}, zeny: 0 } } };
    }
    if (body.op === 'gacha' && !('ball' in body)) return { status: 200, body: { gacha: {} } };
    a.rev += 1;
    persist();
    return { status: 200, body: { ...saveReply(a) } };
  },
  async 'GET /api/mail'() { return { status: 200, body: { mail: [] } }; },
  async 'POST /api/mail/read'() { return { status: 200, body: { ok: true } }; },
  async 'POST /api/mail/delete'() { return { status: 200, body: { ok: true } }; },
  async 'GET /api/lobbies'() {
    return { status: 200, body: { lobbies: [{ id: 1, n: lobby.size, up: true, state: 'normal' }] } };
  },
  async 'GET /api/gearshop'() { return { status: 200, body: { items: [] } }; },
  async 'GET /api/endless'(req) {
    const u = new URL(req.url, 'http://localhost');
    return { status: 200, body: { char: u.searchParams.get('char'), floor: 1, skills: [], upgrades: {} } };
  },
  async 'GET /api/ladder'() { return { status: 200, body: { rows: [], me: [], season: 'local' } }; },
  async 'POST /api/visit'() { return { status: 200, body: { ok: true } }; },
  async 'POST /api/crash'() { return { status: 200, body: { ok: true } }; },
  async 'POST /api/presence'() { return { status: 200, body: { ok: true } }; },
  async 'POST /api/enter'() { return { status: 200, body: { ok: true } }; },
  async 'POST /api/env'() { return { status: 200, body: { ok: true } }; },
  async 'POST /api/antimod'() { return { status: 200, body: { ok: true } }; },
  async 'POST /api/dpslog'() { return { status: 200, body: { ok: true } }; },
  async 'POST /api/runintr'() { return { status: 200, body: { ok: true } }; },
  async 'POST /api/vitals'() { return { status: 200, body: { ok: true } }; },
  async 'POST /api/csp-report'() { return { status: 204, body: '' }; },
  async 'GET /api/afk'() { return { status: 200, body: { ok: true, need: false } }; },
  async 'POST /api/afk'() { return { status: 200, body: { ok: true } }; },
  async 'GET /api/notice'() {
    const f = path.join(mockDir, 'notice');
    return { status: 200, body: fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { n: null } };
  },
  async 'GET /api/raidinfo'() {
    const f = path.join(mockDir, 'raidinfo');
    return { status: 200, body: fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { on: false } };
  },
  async 'GET /api/gsgate'() {
    const f = path.join(mockDir, 'gsgate');
    return { status: 200, body: fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { on: false } };
  },
  async 'GET /api/regmail'() {
    return { status: 200, body: { on: true, left: 9999, quota: 9999 } };
  },
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  let p = url.pathname;
  stats.requests++;
  stats.byPath[p] = (stats.byPath[p] || 0) + 1;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'content-type,x-session,x-ro-tab,x-maint-key',
      'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
    });
    return res.end();
  }

  if (p === '/__mock/stats') return send(res, 200, stats);
  if (p === '/__play/health') {
    return send(res, 200, {
      ok: true,
      mode: 'solo-offline',
      assets: fs.existsSync(assetsDir),
      assetGaps: fs.existsSync(path.join(assetsDir, 'ASSET-GAPS.json'))
        ? JSON.parse(fs.readFileSync(path.join(assetsDir, 'ASSET-GAPS.json'), 'utf8')).gaps
        : null,
      accounts: accounts.size,
      ws: lobby.size,
    });
  }

  if (p === '/hans-notice.json') {
    const f = path.join(mockDir, 'hans-notice.json');
    const notice = fs.existsSync(f)
      ? JSON.parse(fs.readFileSync(f, 'utf8'))
      : { id: 'local-play', text: '本機離線遊玩（solo mock）', until: Date.now() + 864e5 };
    // Prefer a short local banner that does not contradict guest/offline play.
    notice.text = '本機 solo 模式：訪客/註冊可用，進度存在 play-data/。';
    notice.id = notice.id || 'local-play';
    return send(res, 200, notice);
  }

  if (p.startsWith('/api/')) {
    const key = `${req.method} ${p.split('?')[0]}`;
    // Normalize GET /api/endless?char=
    const basePath = p.split('?')[0];
    const baseKey = `${req.method} ${basePath}`;
    let handler = apiHandlers[baseKey] || apiHandlers[key];
    if (!handler && basePath.startsWith('/api/endless')) handler = apiHandlers['GET /api/endless'];
    if (!handler && basePath.startsWith('/api/ladder')) handler = apiHandlers['GET /api/ladder'];
    if (handler) {
      const body = ['POST', 'PUT'].includes(req.method || '') ? await readBody(req) : {};
      const out = await handler(req, body);
      if (out.status === 204) return send(res, 204, '');
      return send(res, out.status, out.body);
    }
    // Fall back to mock-api files for any leftover GET-ish endpoints.
    const f = path.join(mockDir, basePath.slice(5));
    if (fs.existsSync(f) && fs.statSync(f).isFile()) return send(res, 200, fs.readFileSync(f));
    // Permissive default so Hans-only probes do not hard-lock the client.
    if (req.method === 'GET') return send(res, 200, { ok: true });
    return send(res, 200, { ok: true });
  }

  let rel = decodeURIComponent(p === '/' ? '/index.html' : p);
  if (rel === '/index.html' && !fs.existsSync(path.join(siteDir, 'index.html'))) rel = '/index_response.html';

  if (rel === '/assets/manifest.json') {
    const { manifest, kept, dropped } = getPlayManifest();
    res.setHeader('x-play-manifest-kept', String(kept));
    res.setHeader('x-play-manifest-dropped', String(dropped));
    return send(res, 200, manifest);
  }

  // Prefer play-assets for /assets/*
  if (rel.startsWith('/assets/')) {
    const f = findFile(rel.slice(1));
    if (f) return send(res, 200, fs.readFileSync(f), TYPES[path.extname(f)] || 'application/octet-stream');
  }

  const f = path.normalize(path.join(siteDir, rel));
  if (!f.startsWith(siteDir)) return send(res, 403, 'forbidden', 'text/plain');
  if (fs.existsSync(f) && fs.statSync(f).isFile()) {
    return send(res, 200, fs.readFileSync(f), TYPES[path.extname(f)] || 'application/octet-stream');
  }
  // Last chance: asset under play-assets without /assets prefix quirks
  const alt = findFile(rel.replace(/^\//, ''));
  if (alt) return send(res, 200, fs.readFileSync(alt), TYPES[path.extname(alt)] || 'application/octet-stream');
  send(res, 404, 'not found', 'text/plain');
});

const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url || '/', 'http://localhost');
  if (url.pathname !== '/ws' && url.pathname !== '/ws-run') {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    stats.ws++;
    let uid = null;
    ws.on('message', (raw) => {
      let data;
      try { data = JSON.parse(String(raw)); } catch { return; }
      const t = data.t;
      if (t === 'hello') {
        const a = data.token && sessions.has(data.token) ? accounts.get(sessions.get(data.token)) : null;
        if (!a) {
          ws.close(1008, 'session');
          return;
        }
        uid = a.id;
        let chars = [];
        try { chars = JSON.parse(a.doc['characters.v1'] || '[]'); } catch { /* ignore */ }
        const char = chars.find(c => c.id === data.char) || chars[0] || {
          id: 'solo', name: a.name || 'Guest', job: 'swordsman', level: 1, jobLevel: 1,
          look: { gender: 'm' }, gs: 0,
        };
        const person = {
          id: uid, mid: uid, channel: 1, online: true, inRun: !!data.run,
          name: char.name || 'Guest', job: char.job || 'swordsman',
          level: char.level || 1, jobLevel: char.jobLevel || 1,
          gender: char.look?.gender || 'm', gs: char.gs || 0,
          look: data.look || {}, x: data.x || 0, y: data.y || 0, f: data.f || 0,
        };
        lobby.set(uid, { ws, person });
        ws.send(JSON.stringify({ t: 'welcome', id: uid, players: [...lobby.values()].filter(x => x.person.id !== uid).map(x => x.person), channel: 1 }));
        ws.send(JSON.stringify({ t: 'friends', list: [], asks: [] }));
        ws.send(JSON.stringify({ t: 'channels', c: [{ id: 1, n: lobby.size }], me: 1 }));
        if (data.run) {
          ws.send(JSON.stringify({ t: 'runWelcome', me: uid, host: uid, mates: [] }));
        }
        return;
      }
      if (!uid) return;
      if (t === 'channels') {
        ws.send(JSON.stringify({ t: 'channels', c: [{ id: 1, n: lobby.size }], me: 1 }));
      } else if (t === 'move') {
        const entry = lobby.get(uid);
        if (entry) {
          entry.person.x = data.x; entry.person.y = data.y; entry.person.f = data.f;
          for (const [id2, other] of lobby) {
            if (id2 !== uid && other.ws.readyState === 1) {
              other.ws.send(JSON.stringify({ t: 'moves', m: [[uid, data.x, data.y, data.f]] }));
            }
          }
        }
      } else if (t === 'chat') {
        const entry = lobby.get(uid);
        const msg = { t: 'chat', id: uid, name: entry?.person?.name || '', text: String(data.text || '').slice(0, 200), ch: data.ch || 1 };
        for (const other of lobby.values()) {
          if (other.ws.readyState === 1) other.ws.send(JSON.stringify(msg));
        }
      } else if (t === 'profile' && data.p) {
        const entry = lobby.get(uid);
        if (entry) Object.assign(entry.person, data.p);
      }
      // Ignore party/raid/etc. — solo mock.
    });
    ws.on('close', () => {
      if (uid) lobby.delete(uid);
    });
  });
});

server.listen(port, '0.0.0.0', () => {
  const assetsOk = fs.existsSync(assetsDir);
  console.log(`hans-client PLAY server: http://127.0.0.1:${port}/`);
  console.log(`  dir=${dirName}  assets=${assetsDir} (${assetsOk ? 'ok' : 'MISSING — run tools/sync-play-assets.mjs'})`);
  console.log('  guest/register/login enabled; plaza WS on /ws; progress in play-data/');
  if (!assetsOk) console.warn('WARNING: play-assets missing; maps/sprites will 404');
});

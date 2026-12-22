// מנוע ההורדה של דף המסירה. רץ ברקע (Worker) כדי שהדף לא ייתקע.
// מוריד כל קובץ מ-Google Drive ישר לתיקייה במחשב, ממשיך מאותה נקודה אחרי ניתוק,
// ובודק כל קובץ מול טביעת האצבע (MD5) ש-Google שומר.
'use strict';

/* ---------- MD5 מצטבר ---------- */
const S = [7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21];
const K = new Int32Array(64);
for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
class MD5 {
  constructor() {
    this.s = new Int32Array([0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476]);
    this.buf = new Uint8Array(64); this.n = 0; this.total = 0; this.w = new Int32Array(16);
  }
  block(d, o) {
    const w = this.w, s = this.s;
    for (let i = 0; i < 16; i++, o += 4) w[i] = d[o] | d[o + 1] << 8 | d[o + 2] << 16 | d[o + 3] << 24;
    let a = s[0], b = s[1], c = s[2], e = s[3];
    for (let i = 0; i < 64; i++) {
      let f, g; const r = i >> 4;
      if (r === 0) { f = e ^ (b & (c ^ e)); g = i; }
      else if (r === 1) { f = c ^ (e & (b ^ c)); g = (5 * i + 1) & 15; }
      else if (r === 2) { f = b ^ c ^ e; g = (3 * i + 5) & 15; }
      else { f = c ^ (b | ~e); g = (7 * i) & 15; }
      const t = (a + f + K[i] + w[g]) | 0, q = S[r * 4 + (i & 3)];
      a = e; e = c; c = b; b = (b + (t << q | t >>> (32 - q))) | 0;
    }
    s[0] = s[0] + a | 0; s[1] = s[1] + b | 0; s[2] = s[2] + c | 0; s[3] = s[3] + e | 0;
  }
  update(d) {
    this.total += d.length; let o = 0;
    if (this.n) {
      const t = Math.min(64 - this.n, d.length);
      this.buf.set(d.subarray(0, t), this.n); this.n += t; o = t;
      if (this.n < 64) return;
      this.block(this.buf, 0); this.n = 0;
    }
    for (; o + 64 <= d.length; o += 64) this.block(d, o);
    if (o < d.length) { this.buf.set(d.subarray(o)); this.n = d.length - o; }
  }
  hex() {
    const tot = this.total, pad = new Uint8Array((this.n < 56 ? 56 : 120) - this.n + 8);
    pad[0] = 0x80;
    const v = new DataView(pad.buffer);
    v.setUint32(pad.length - 8, (tot * 8) >>> 0, true);
    v.setUint32(pad.length - 4, Math.floor(tot / 536870912), true);
    this.update(pad);
    return [...new Uint8Array(this.s.buffer)].map(x => x.toString(16).padStart(2, '0')).join('');
  }
}

/* ---------- זיכרון: אילו קבצים אנחנו כתבנו ---------- */
let dbp;
function db() {
  return dbp || (dbp = new Promise((ok, no) => {
    const r = indexedDB.open('mesira-files', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  }));
}
async function recGet(k) {
  try { const d = await db(); return await new Promise(ok => { const r = d.transaction('files').objectStore('files').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); }); }
  catch (e) { return null; }
}
async function recSet(k, v) {
  try { const d = await db(); await new Promise(ok => { const t = d.transaction('files', 'readwrite'); t.objectStore('files').put(v, k); t.oncomplete = t.onerror = t.onabort = ok; }); } catch (e) {}
}

/* ---------- מצב ---------- */
let job = null, paused = false, wake = [];
const running = new Set();
const CHECKPOINT = 2 * 1024 ** 3;      // שמירת ביניים לקבצים ענקיים
let checkpoint = CHECKPOINT, STALL = 60000;
class Fail extends Error { constructor(code) { super(code); this.code = code; } }
class Again extends Error {}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const gate = () => paused ? new Promise(r => wake.push(r)) : null;

const dirty = new Map(); let timer = null;
function report(f, state, extra) {
  Object.assign(f, { state }, extra);
  dirty.set(f.i, { i: f.i, state: f.state, got: f.got || 0, err: f.err || null, savedAs: f.savedAs || null });
  if (!timer) timer = setTimeout(flush, 200);
}
function flush() { clearTimeout(timer); timer = null; if (dirty.size) { postMessage({ type: 'progress', items: [...dirty.values()] }); dirty.clear(); } }

onmessage = async e => {
  const m = e.data;
  if (m.type === 'start') start(m);
  else if (m.type === 'pause') { paused = true; running.forEach(c => c.abort()); }
  else if (m.type === 'resume') { paused = false; wake.splice(0).forEach(r => r()); }
};

async function start(m) {
  job = m; paused = false;
  if (m.checkpoint) checkpoint = m.checkpoint;
  if (m.stall) STALL = m.stall;
  const q = m.files.slice(); let fatal = null;
  const lane = async () => {
    while (q.length && !fatal) {
      await gate();
      const f = q.shift(); if (!f) break;
      try { await one(f, f.name, 0); }
      catch (x) {
        const code = x.code && typeof x.code === 'string' ? x.code : x.name === 'QuotaExceededError' ? 'disk' : x.name === 'NotAllowedError' ? 'permission' : x.name === 'TypeError' ? 'name' : 'write';
        if (code === 'disk' || code === 'permission') fatal = code;
        report(f, 'error', { err: code });
      }
    }
  };
  await Promise.all([lane(), lane(), lane()]);
  flush();
  postMessage({ type: 'done', fatal });
}

async function dirOf(path) { let d = job.root; for (const p of path) d = await d.getDirectoryHandle(p, { create: true }); return d; }
function altName(n) { const i = n.lastIndexOf('.'); return i > 0 ? n.slice(0, i) + ' (מסירה)' + n.slice(i) : n + ' (מסירה)'; }

async function hashInto(md5, blob, f, count) {
  const rd = blob.stream().getReader(); let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; md5.update(value); n += value.length; if (count) report(f, 'checking', { got: n }); }
}

async function one(f, name, depth) {
  report(f, 'checking', { got: 0 });
  const dir = await dirOf(f.path);
  const key = job.folder + '|' + f.path.concat(name).join('/');
  let fh, cur = null;
  try { fh = await dir.getFileHandle(name); cur = await fh.getFile(); } catch (x) { if (x.name !== 'NotFoundError') throw x; }

  let offset = 0;
  if (cur && cur.size > 0) {
    const rec = await recGet(key);
    const ours = rec && rec.size === cur.size && rec.mod === cur.lastModified;
    if (ours && rec.done && rec.md5 === f.md5 && cur.size === f.size) return ok(f, name, depth);
    if (cur.size === f.size && f.md5) {
      const h = new MD5(); await hashInto(h, cur, f, true);
      if (h.hex() === f.md5) { await recSet(key, { size: cur.size, mod: cur.lastModified, md5: f.md5, done: true }); return ok(f, name, depth); }
    }
    if (ours && !rec.done && rec.md5 === f.md5 && cur.size < f.size) offset = cur.size;   // חצי קובץ שלנו: ממשיכים
    else if (!ours) {                                                                     // קובץ של הלקוח: לא דורסים
      if (depth > 3) throw new Fail('conflict');
      return one(f, altName(name), depth + 1);
    }
  }
  if (!fh) fh = await dir.getFileHandle(name, { create: true });

  for (let attempt = 0; ; attempt++) {
    const good = await fetchFile(f, fh, key, offset);
    if (good) break;
    offset = 0;
    if (attempt >= 2) { try { await dir.removeEntry(name); } catch (x) {} throw new Fail('checksum'); }
  }
  ok(f, name, depth);
}
function ok(f, name, depth) { report(f, 'done', { got: f.size, savedAs: depth ? name : null }); }

async function fetchFile(f, fh, key, offset) {
  let md5 = new MD5(), pos = offset, saved = offset, out = null, tries = 0;
  if (offset) await hashInto(md5, await fh.getFile(), f, true);
  const open = async () => { out = await fh.createWritable({ keepExistingData: pos > 0 }); if (pos > 0) await out.seek(pos); };
  const commit = async done => {
    await out.close(); out = null; saved = pos;
    const g = await fh.getFile();
    await recSet(key, { size: g.size, mod: g.lastModified, md5: f.md5, done });
  };
  const restart = async () => { if (out) { try { await out.abort(); } catch (x) {} out = null; } md5 = new MD5(); pos = saved = 0; };
  try {
    while (pos < f.size) {
      if (paused) { if (out && pos > saved) await commit(false); report(f, 'paused', { got: pos }); await gate(); }
      if (!out) await open();
      const ctl = new AbortController(); running.add(ctl);
      let watch; const kick = () => { clearTimeout(watch); watch = setTimeout(() => ctl.abort(), STALL); };
      try {
        kick(); report(f, 'loading', { got: pos });
        const r = await fetch(`${job.api}/files/${encodeURIComponent(f.id)}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(job.key)}`, {
          signal: ctl.signal, cache: 'no-store',
          headers: Object.assign({}, pos ? { Range: `bytes=${pos}-` } : {}, f.rk ? { 'X-Goog-Drive-Resource-Keys': `${f.id}/${f.rk}` } : {})
        });
        if (!r.ok) await httpFail(r);
        if (pos && r.status !== 206) await restart().then(open);            // השרת התעלם מנקודת ההמשך
        const cr = r.headers.get('Content-Range'), st = cr && /bytes (\d+)-/.exec(cr);
        if (r.status === 206 && st && +st[1] !== pos) throw new Again('range');
        const rd = r.body.getReader();
        for (;;) {
          const { done, value } = await rd.read(); if (done) break;
          kick();
          if (pos + value.length > f.size) { await restart(); return false; }
          await out.write(value); md5.update(value); pos += value.length; tries = 0;
          report(f, 'loading', { got: pos });
          if (pos - saved >= Math.max(checkpoint, saved) && pos < f.size) { await commit(false); await open(); }
        }
        if (pos < f.size) throw new Again('short');
      } catch (x) {
        if (x instanceof Fail) throw x;
        const net = x instanceof Again || x.name === 'AbortError' || (x instanceof TypeError);
        if (!net) throw x;
        if (paused) continue;
        if (++tries > 20 && navigator.onLine) throw new Fail('busy');   // כ-9 דקות בלי אף בית
        report(f, 'waiting', { got: pos });
        await sleep(Math.min(30000, 1000 * 2 ** Math.min(tries - 1, 5)) * (0.7 + Math.random() * 0.3));
      } finally { clearTimeout(watch); running.delete(ctl); }
    }
    if (!out) await open();
    if (f.md5 && md5.hex() !== f.md5) { await restart(); return false; }
    await commit(true);
    return true;
  } catch (x) {
    if (out) { try { if (pos > saved) await commit(false); else await out.abort(); } catch (y) {} }
    throw x;
  }
}

const hits = new Map();
async function httpFail(r) {
  let reason = '';
  try { const j = await r.json(); reason = (j.error.errors && j.error.errors[0] && j.error.errors[0].reason) || ''; } catch (e) {}
  if (/downloadQuotaExceeded|dailyLimit|quotaExceeded/i.test(reason) && !/rate/i.test(reason)) throw new Fail('quota');
  if (r.status === 404) throw new Fail('missing');
  if (r.status === 429 || r.status >= 500 || /rate/i.test(reason) || r.status === 408) {
    const n = (hits.get(r.url) || 0) + 1; hits.set(r.url, n);
    if (n > 8) throw new Fail('busy');
    throw new Again('busy');
  }
  if (r.status === 416) throw new Fail('missing');
  throw new Fail(r.status === 403 ? 'denied' : 'http');
}

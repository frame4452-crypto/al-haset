/* "על הסט" · ניסוי שיתוף מפיקים
   צד נותן השירות: שליחת סיכום יום מהיומן למפיק, וסטטוס אישור על כל יום בלוח.
   צד המפיק: יצירת הפקה עם קוד הצטרפות, קבלת סיכומי ימים מהצוות, אישור או החזרה לתיקון.
   נתונים משותפים (כל משתמש כותב רק בתיקייה שלו):
     pr/{uid}          — המפיק: שם והפקות {prods:{pid:{name,company,code,at,archived}}}
     join/{uid}        — איש צוות: שם, וההפקות שהצטרף אליהן {list:[{owner,pid,at}]}
     rep/{uid}/r/{id}  — סיכומי ימים שאיש הצוות שלח (id = owner__pid__day)
     ok/{uid}/r/{id}   — החלטות המפיק (id = crew__pid__day)
   היומן הפרטי נשאר ב־data/users/{uid} ואף אחד אחר לא רואה אותו.
   הצפנה: לכל משתמש זוג מפתחות RSA-OAEP 3072. המפתח הפרטי נשמר רק באזור הפרטי שלו (data/users/{uid}/pkey),
   הציבורי מתפרסם ב־pr/join. כל סיכום יום והערת מפיק מוצפנים ב־AES-256-GCM עם מפתח חד־פעמי,
   והמפתח החד־פעמי עטוף רק למפיק ולאיש הצוות. בגלוי נשאר רק: איזה יום, לאיזו הפקה, ממי, ומצב (ממתין/אושר/לתיקון). */
(function () {
  'use strict';
  const ACC = '#E8542F', ACC2 = '#C8234E';
  const FB = !!window.AL_P; // the producer page of "על הסט" (Firebase), not the Claude test copy
  const FBC = !!window.AL_C; // the crew side inside the main "על הסט" app (Firebase)
  const P = {
    db: null, user: null, me: null, ready: false,
    pr: null, join: null, prOf: {}, reps: {}, oks: {},
    crew: {}, crewReps: {}, myOks: {},
    tab: null, sel: null, inboxOpen: {}, showClosed: false, q: '', filter: 'wait', open: {}, fixFor: null, busy: false, msg: '', creating: false
  };
  const subs = {};
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LOGO_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
  const safeLogo = v => (typeof v === 'string' && v.length < 200000 && LOGO_RE.test(v)) ? v : '';
  const logoImg = (src, cls) => { src = safeLogo(src); return src ? '<img class="lg ' + (cls || '') + '" alt="" src="' + src + '">' : ''; };
  const nf = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
  const money = v => '₪' + nf.format(Math.round(Number(v) || 0));
  const safe = s => String(s).replace(/[\/\s]/g, '_');
  const hebFmt = new Intl.DateTimeFormat('he-IL-u-ca-hebrew', { timeZone: 'UTC', day: 'numeric', month: 'long' });
  const WD = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  function dayLabel(k) {
    const [y, m, d] = k.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d, 12));
    let h = ''; try { h = hebFmt.format(dt); } catch (e) { }
    return { wd: 'יום ' + WD[dt.getUTCDay()], greg: d + '.' + m + '.' + String(y).slice(2), heb: h };
  }
  const fmtH = min => { const h = Math.round((Number(min) || 0) / 15) / 4; return (Number.isInteger(h) ? String(h) : h.toFixed(2).replace(/0$/, '')) + ' ש׳'; };
  /* ---------- encryption ---------- */
  const subtle = (window.crypto && crypto.subtle) || null;
  const RSA = { name: 'RSA-OAEP', modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
  const b64 = buf => { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const pubMin = j => j ? { kty: 'RSA', n: j.n, e: j.e } : null;
  const samePub = (a, b) => !!(a && b && a.n === b.n && a.e === b.e);
  const pubCache = new Map();
  function importPub(j) { const k = j.n; if (!pubCache.has(k)) pubCache.set(k, subtle.importKey('jwk', { kty: 'RSA', n: j.n, e: j.e, alg: 'RSA-OAEP-256', ext: true }, RSA, false, ['encrypt'])); return pubCache.get(k); }
  let K = null;
  async function ensureKeys() {
    if (!subtle) throw new Error('nocrypto');
    const ref = P.db.doc('data/users/' + P.me + '/pkey');
    let snap = null;
    let readErr = null;
    for (let i = 0; i < 6; i++) {
      try { snap = await ref.get(); readErr = null; if (!(snap.metadata && snap.metadata.fromCache)) break; } catch (e) { snap = null; readErr = e; }
      await sleep(800 * (i + 1));
    }
    if (!snap) throw new Error(readErr && /permission|denied|forbidden|403/i.test(String(readErr && (readErr.code || readErr.message))) ? 'nowrite' : 'offline');
    if (snap.exists && snap.data() && snap.data().priv) {
      const d = snap.data();
      K = { priv: await subtle.importKey('jwk', d.priv, RSA, false, ['decrypt']), pub: pubMin(d.pub) };
      return;
    }
    // never create a new key unless the server really said there is none (a new key would lock old summaries)
    if (snap.metadata && snap.metadata.fromCache) throw new Error('offline');
    const kp = await subtle.generateKey(RSA, true, ['encrypt', 'decrypt']);
    const priv = await subtle.exportKey('jwk', kp.privateKey), pub = pubMin(await subtle.exportKey('jwk', kp.publicKey));
    try { await ref.set({ priv, pub, at: Date.now() }); } catch (e) { throw new Error('nowrite'); }
    K = { priv: kp.privateKey, pub };
  }
  async function seal(obj, recips, aad) {
    const key = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(aad) }, key, new TextEncoder().encode(JSON.stringify(obj)));
    const raw = await subtle.exportKey('raw', key); const k = [];
    for (const r of recips) { if (!r.pub || k.some(x => x.u === r.u)) continue; k.push({ u: r.u, k: b64(await subtle.encrypt({ name: 'RSA-OAEP' }, await importPub(r.pub), raw)) }); }
    return { v: 1, iv: b64(iv), ct: b64(ct), k };
  }
  async function unseal(enc, aad) {
    if (!K || !enc) return null; const slot = (enc.k || []).find(x => x.u === P.me); if (!slot) return null;
    try {
      const raw = await subtle.decrypt({ name: 'RSA-OAEP' }, K.priv, unb64(slot.k));
      const key = await subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
      const pt = await subtle.decrypt({ name: 'AES-GCM', iv: unb64(enc.iv), additionalData: new TextEncoder().encode(aad) }, key, unb64(enc.ct));
      return JSON.parse(new TextDecoder().decode(pt));
    } catch (e) { return null; }
  }
  const repAad = d => ['rep', d.owner, d.crew, d.pid, d.day, d.ver].join('|');
  const okAad = (owner, d) => ['ok', owner, d.crew, d.pid, d.day, d.ver].join('|');
  const dcache = new Map();
  async function openDocs(list, aadOf) {
    const out = {};
    await Promise.all(list.map(async d => {
      const meta = Object.assign({}, d); delete meta.enc; delete meta.fenc;
      if (!d.enc) { out[d.id] = Object.assign(meta, { _plain: true }); return; }
      const ck = aadOf(d) + '|' + d.enc.iv;
      let pl = dcache.get(ck); if (pl === undefined) { pl = await unseal(d.enc, aadOf(d)); if (pl) dcache.set(ck, pl); }
      let fl = null;
      if (d.fenc) { const fk = aadOf(d) + '|f|' + d.fenc.iv; fl = dcache.get(fk); if (fl === undefined) { fl = await unseal(d.fenc, aadOf(d) + '|f'); if (fl) dcache.set(fk, fl); } }
      out[d.id] = Object.assign({}, pl || { _locked: true }, meta, fl && Array.isArray(fl.files) ? { files: fl.files } : {});
    }));
    return out;
  }
  const rid = () => { const a = crypto.getRandomValues(new Uint8Array(9)); return b64(a).replace(/[+/=]/g, 'x'); };

  function newCode() { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; const L = 8; let c = ''; while (c.length < L) { const v = crypto.getRandomValues(new Uint8Array(1))[0]; if (v < 248) c += A[v % 31]; } return c; }
  const repId = (owner, pid, day) => safe(owner) + '__' + safe(pid) + '__' + day;
  const okId = (crew, pid, day) => safe(crew) + '__' + safe(pid) + '__' + day;

  /* ---------- styles ---------- */
  const css = `
#prodHost{display:none;max-width:560px;margin:0 auto;padding:12px 16px 120px;font-family:var(--font-body,'Assistant',system-ui,sans-serif);color:var(--ink)}
html.in-prod #prodHost{display:block}
html.in-prod #app,html.in-prod #journalHost,html.in-prod #todayHost,html.in-prod nav.tabs{display:none!important}
#prodHost *{box-sizing:border-box;min-width:0}
#prodHost h2{font-family:var(--font-display,'Rubik',sans-serif);font-size:24px;line-height:1.15;margin:4px 0 4px;text-wrap:balance}
#prodHost h3{font-family:var(--font-display,'Rubik',sans-serif);font-size:17px;margin:0}
#prodHost p{margin:0}
.pv-seg{display:flex;gap:4px;padding:4px;border-radius:14px;background:var(--line);margin:6px 0 14px}
.pv-seg button{flex:1;min-width:0;border:0;background:none;border-radius:11px;padding:10px 6px;font-weight:700;font-size:15px;color:var(--muted);min-height:44px}
.pv-seg button[aria-pressed="true"]{background:var(--surface);color:var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.1)}
.pv-hero{border-radius:22px;padding:20px 18px;color:#fff;background:linear-gradient(150deg,#F7941D 0%,${ACC} 55%,${ACC2} 100%);box-shadow:0 10px 26px rgba(200,35,78,.22);margin-bottom:14px}
.pv-hero h2{color:#fff}
.pv-hero p{opacity:.95;font-size:15px;line-height:1.5}
.pv-hero .pv-code{display:flex;align-items:center;gap:10px;margin-top:12px;flex-wrap:wrap}
.pv-hero .pv-code b{font-family:var(--font-display,'Rubik',sans-serif);font-size:32px;letter-spacing:.16em;background:rgba(255,255,255,.18);border-radius:12px;padding:4px 12px;direction:ltr}
.pv-hero a,.pv-hero button.pv-w{background:#fff;color:${ACC2};border:0;border-radius:999px;padding:9px 14px;font-weight:700;font-size:14px;text-decoration:none;min-height:40px;display:inline-flex;align-items:center}
.pv-card{background:var(--surface);border:1px solid var(--line);border-radius:18px;padding:14px;margin-bottom:12px}
.pv-row{display:flex;align-items:center;gap:10px;justify-content:space-between}
.pv-mu{color:var(--muted);font-size:14px}
.pv-tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:12px}
.pv-tile{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:10px 10px 12px}
.pv-tile small{display:block;color:var(--muted);font-size:13px;font-weight:600}
.pv-tile b{display:block;font-family:var(--font-display,'Rubik',sans-serif);font-size:22px;line-height:1.2;white-space:nowrap}
.pv-tile i{font-style:normal;font-size:13px;color:var(--muted);white-space:nowrap}
.pv-tile.wait b{color:#B86E00}.pv-tile.ok b{color:#0E8A5C}
.pv-chips{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;margin-bottom:10px}
.pv-chip{flex:none;border:1px solid var(--line);background:var(--surface);border-radius:999px;padding:8px 14px;font-weight:700;font-size:14px;min-height:40px}
.pv-chip[aria-pressed="true"]{background:${ACC};border-color:${ACC};color:#fff}
.pv-chip.add{color:${ACC};border-style:dashed}
.pv-rep{border:1px solid var(--line);border-radius:16px;padding:12px;margin-bottom:8px;background:var(--surface)}
.pv-rep.wait{border-inline-start:4px solid #E9A23B}.pv-rep.ok{border-inline-start:4px solid #0E8A5C}.pv-rep.fix{border-inline-start:4px solid #CF2F57}
.pv-rep .top{display:flex;justify-content:space-between;gap:8px;align-items:flex-start;width:100%;background:none;border:0;padding:0;text-align:start;cursor:pointer}
.pv-rep .top>div:first-child{flex:1}.pv-rep .top>div:last-child{flex:none}.pv-rep .who{font-weight:700;font-size:16px}
.pv-rep .amt{font-family:var(--font-display,'Rubik',sans-serif);font-weight:600;font-size:18px;white-space:nowrap}
.pv-pill{display:inline-block;border-radius:999px;padding:2px 9px;font-size:12px;font-weight:700;white-space:nowrap}
.pv-pill.wait{background:#FBEBD2;color:#8A5200}.pv-pill.ok{background:#DDF3EA;color:#0A6B47}.pv-pill.fix{background:#FBE0E7;color:#A8213F}.pv-pill.chg{background:#E5E3FA;color:#3B33A8}
.pv-lines{margin:10px 0 0;border-top:1px dashed var(--line);padding-top:8px;font-size:14px}
.pv-lines div{display:flex;justify-content:space-between;gap:8px;padding:2px 0}
.pv-lines div b{white-space:nowrap}
.pv-lines .sum{border-top:1px solid var(--line);margin-top:4px;padding-top:6px;font-weight:700}
.pv-note{background:var(--bg);border-radius:10px;padding:8px 10px;font-size:14px;margin-top:8px}
.pv-note.fix{background:#FBE0E7;color:#7D1730}
.pv-act{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
.pv-btn{border:1px solid var(--line);background:var(--surface);border-radius:12px;padding:10px 14px;font-weight:700;font-size:15px;min-height:44px;cursor:pointer}
.pv-btn.pri{background:${ACC};border-color:${ACC};color:#fff}
.pv-btn.ok{background:#0E8A5C;border-color:#0E8A5C;color:#fff}
.pv-btn.fix{color:#CF2F57;border-color:#F2B8C6}
.pv-btn.ghost{border-color:transparent;background:none;color:var(--muted)}
.pv-btn:disabled{opacity:.5}
#prodHost label{display:block;font-weight:600;font-size:14px;margin-bottom:10px}
#prodHost input,#prodHost textarea,#prodHost select{display:block;width:100%;margin-top:4px;border:1px solid var(--line);border-radius:12px;padding:10px 12px;font:inherit;font-size:16px;background:var(--surface);color:var(--ink)}
#prodHost textarea{min-height:70px;resize:vertical}
#prodHost input.code{letter-spacing:.2em;text-transform:uppercase;direction:ltr;text-align:center;font-weight:700}
.pv-err{color:#CF2F57;font-weight:700;font-size:14px;min-height:1em;margin-top:4px}
.pv-crew{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:4px 12px;font-size:14px;align-items:baseline}
.pv-crew b{font-size:15px}.pv-crew span{white-space:nowrap;text-align:left}
.pv-empty{text-align:center;padding:22px 12px;color:var(--muted)}
.pv-tag{display:inline-block;background:#FFF0EA;color:${ACC2};border-radius:8px;padding:2px 8px;font-size:12px;font-weight:700;margin-bottom:6px}
.pv-plist{background:var(--surface);border:1px solid var(--line);border-radius:18px;overflow:hidden}
.pv-plist.closed{opacity:.75;margin-top:8px}
.pv-prow{display:flex;width:100%;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;border:0;border-bottom:1px solid var(--line);background:none;text-align:start;font:inherit;color:inherit;cursor:pointer;min-height:60px}
.pv-prow:last-child{border-bottom:0}
.pv-prow b{font-size:16px}
.pv-pw{text-align:left;flex:none}.pv-pw b{display:block;font-family:var(--font-display,'Rubik',sans-serif);font-size:17px;white-space:nowrap}
.pv-big{font-family:var(--font-display,'Rubik',sans-serif);font-size:38px;font-weight:600;line-height:1.1;margin:2px 0}
.pv-xtra{margin-top:10px;font-size:15px}.pv-xtra b{color:${ACC2}}
.pv-stack{display:flex;height:14px;border-radius:7px;overflow:hidden;margin:12px 0 6px;background:var(--line)}.pv-stack i{display:block;height:100%}
.pv-cats{display:flex;flex-direction:column}
.pv-cat{display:flex;align-items:center;gap:8px;width:100%;border:0;border-bottom:1px solid var(--line);background:none;padding:11px 2px;font:inherit;color:inherit;text-align:start;min-height:44px;cursor:pointer}
.pv-cat .dot{width:12px;height:12px;border-radius:4px;flex:none}.pv-cat .nm{flex:1;font-weight:600}.pv-cat .pc{color:var(--muted);font-size:14px}.pv-cat b{min-width:76px;text-align:left;white-space:nowrap}
.pv-catd{background:var(--bg);border-radius:12px;padding:6px 10px;margin:6px 0 8px;font-size:14px}
.pv-catd>div{display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px dashed var(--line)}.pv-catd>div:last-child{border-bottom:0}
.pv-catd small{color:var(--muted);font-size:13px}.pv-catd>div>b{white-space:nowrap}
.pv-day{display:block;width:100%;border:0;border-top:1px solid var(--line);background:none;padding:10px 2px;font:inherit;color:inherit;text-align:start;cursor:pointer}
.pv-day .pv-row>b{white-space:nowrap}
.pv-dbar{display:flex;height:10px;border-radius:5px;overflow:hidden;margin:6px 0 4px;background:var(--line)}.pv-dbar i{display:block;height:100%;background:#B9C0CC}.pv-dbar i.x{background:${ACC}}
#prodHost [hidden]{display:none!important}
.pv-files{display:flex;flex-direction:column;gap:6px;margin:8px 0 2px}.pv-files a{display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:44px;padding:8px 12px;border-radius:12px;background:#EAF2FE;color:#1B4F9C;font-weight:600;text-decoration:none;overflow-wrap:anywhere}.pv-files a span{flex:none;font-size:13px;opacity:.8}
.pl-sec{padding:0}.pl-h{display:flex;justify-content:space-between;align-items:center;width:100%;border:0;background:none;padding:14px;font:inherit;color:inherit;text-align:start;min-height:52px;cursor:pointer}.pl-h b{font-size:16px}.pl-h span{color:var(--muted);font-size:14px;white-space:nowrap}
.pl-b{padding:0 14px 14px}
.pl-row{border:1px solid var(--line);border-radius:14px;padding:10px 10px 4px;margin-bottom:8px;background:var(--bg)}
.pl-g2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 8px}.pl-g3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0 8px}
#prodHost .pl-row label{margin-bottom:8px;font-size:13px}
.pl-foot{display:flex;justify-content:space-between;align-items:center;gap:8px;padding-bottom:4px}.pl-foot b{font-size:16px;white-space:nowrap}
.pl-sch{display:grid;grid-template-columns:128px minmax(0,1fr) 44px;gap:6px;margin-bottom:6px;align-items:center}#prodHost .pl-sch input{margin:0}
.pl-tot{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:12px}.pl-tot div{background:rgba(255,255,255,.16);border-radius:12px;padding:8px}.pl-tot small{display:block;font-size:12px;opacity:.9}.pl-tot b{font-family:var(--font-display,'Rubik',sans-serif);font-size:18px;white-space:nowrap}
#prodHost .pl-chk{display:flex;align-items:center;gap:10px;font-size:16px;margin:12px 0 6px}#prodHost .pl-chk input{width:22px;height:22px;margin:0;flex:none}
.pl-bar{position:sticky;bottom:10px;display:flex;gap:8px;background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:8px;box-shadow:0 6px 18px rgba(0,0,0,.12);z-index:5;margin-bottom:10px}.pl-bar .pri{flex:1}
.pl-cs{border-inline-start:4px solid #169C9C}
.sp-cta{border:2px dashed #F4B49A;background:linear-gradient(160deg,rgba(247,148,29,.08),rgba(200,35,78,.05))}
.sp-radios{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-bottom:10px}#prodHost .sp-radios label{display:flex;align-items:center;gap:8px;border:1px solid var(--line);border-radius:12px;padding:10px;margin:0;font-size:15px;min-height:44px}#prodHost .sp-radios input{width:20px;height:20px;margin:0;flex:none}
.sp-doc{border-bottom:1px solid var(--line);padding:10px 0}.sp-doc:last-of-type{border-bottom:0}
#prodHost label.sp-up{display:inline-flex;align-items:center;margin:0;cursor:pointer}
.sp-prev{margin-top:8px;text-align:center}.sp-prev img{max-width:100%;border-radius:10px;border:1px solid var(--line)}
.dl-main{margin-top:4px}.dl-main button{font-size:15px}
.dl-bars{margin-top:12px}.dl-bars>div{display:grid;grid-template-columns:minmax(0,7.5em) minmax(0,1fr) auto;gap:8px;align-items:center;padding:4px 0;font-size:14px}.dl-bars i{display:block;height:12px;border-radius:6px;min-width:2px}.dl-bars b{white-space:nowrap}
.dl-auto{display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;text-align:start;border:0;border-inline-start:4px solid #E9A23B;background:var(--bg);border-radius:10px;padding:10px 12px;margin-bottom:6px;font:inherit;font-size:15px;color:inherit;cursor:pointer;min-height:44px}
.dl-auto.fix{border-inline-start-color:#CF2F57}.dl-auto.ok{border-inline-start-color:#0E8A5C}
.dl-task{display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--line)}.dl-task:last-child{border-bottom:0}
#prodHost .dl-task label{display:flex;align-items:center;gap:10px;flex:1;margin:0;font-weight:500;font-size:15px;min-height:40px}#prodHost .dl-task input{width:22px;height:22px;margin:0;flex:none;accent-color:#0E8A5C}
.dl-task.done span{text-decoration:line-through;color:var(--muted)}
.dl-add{display:grid;grid-template-columns:minmax(0,1fr) 130px;gap:6px;margin-top:10px}.dl-add button{grid-column:1/-1}#prodHost .dl-add input{margin:0}
.dl-late{border-color:#F2B8C6}
.lg{width:40px;height:40px;object-fit:contain;border-radius:10px;background:#fff;padding:3px;border:1px solid var(--line);flex:none}.lg.big{width:52px;height:52px;border-radius:12px}
.pv-hero .lg{border-color:rgba(255,255,255,.5);box-shadow:0 4px 12px rgba(0,0,0,.12)}
.sp-brand{display:flex;align-items:center;gap:10px;min-width:0}
.sp-plogo{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:-6px 0 6px;font-size:14px}
.rp{margin-bottom:10px}.rp-l{display:block;font-weight:600;font-size:13px;margin-bottom:4px}
.rp-btn{display:flex;width:100%;align-items:center;justify-content:space-between;gap:8px;border:1px solid var(--line);border-radius:12px;padding:9px 12px;background:var(--surface);color:var(--ink);font:inherit;font-size:16px;text-align:start;min-height:46px;cursor:pointer}
.rp-btn small{display:block;font-size:12px;color:var(--muted);font-weight:500}.rp-btn.empty span{color:var(--muted)}.rp-btn i{font-style:normal;color:var(--muted);font-size:12px}
.rp-pan{margin-top:6px;border:1px solid var(--line);border-radius:14px;background:var(--surface);overflow:hidden;max-height:340px;overflow-y:auto;box-shadow:0 6px 18px rgba(0,0,0,.08)}
.rp-d{display:flex;width:100%;align-items:center;gap:8px;border:0;border-bottom:1px solid var(--line);background:none;padding:10px 12px;font:inherit;font-size:15px;font-weight:600;color:var(--ink);text-align:start;min-height:44px;cursor:pointer}
.rp-d span{flex:1}.rp-d small{font-size:12px;color:var(--muted);font-weight:500;white-space:nowrap}.rp-d i{font-style:normal;color:var(--muted);font-size:12px;width:12px;text-align:center}
.rp-d.has span::after{content:" ●";color:${ACC};font-size:10px}
.rp-roles{display:flex;flex-wrap:wrap;gap:6px;padding:8px 12px 12px;background:var(--bg);border-bottom:1px solid var(--line)}
.rp-r{border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:999px;padding:6px 12px;font:inherit;font-size:14px;min-height:36px;cursor:pointer}
.rp-r[aria-pressed="true"]{background:${ACC};border-color:${ACC};color:#fff}
.rp-clear{display:block;width:100%;border:0;background:none;padding:10px;color:var(--muted);font:inherit;font-size:14px;cursor:pointer}
.sd-item{margin-bottom:8px}.sd-item .pv-rep{margin-bottom:2px}.sd-pn{margin:0 6px 6px;font-size:13px}
.pv-lab{font-size:12px;color:var(--muted);margin-top:16px;text-align:center;line-height:1.5}
`;
  const st = document.createElement('style'); st.textContent = css + `
html.space-prod .topbar,html.space-prod #app,html.space-prod #journalHost,html.space-prod #todayHost,html.space-prod nav.tabs,html.space-prod #setupWiz,html.space-choose #setupWiz{display:none!important}
html.space-prod #prodHost{display:block}
html.invite #setupWiz,html.invite #spaceChooser{display:none!important}
.rq-inv p{opacity:.95}.rq-inv .pv-w{margin-top:10px}
.rq-ask{border:2px solid #F4B49A;background:linear-gradient(160deg,rgba(247,148,29,.1),rgba(200,35,78,.06))}
.rq-pr{padding:8px 0;border-bottom:1px solid var(--line)}.rq-pr:last-of-type{border-bottom:0}
.rq-btns{margin:8px 0 2px}
html.space-choose body{overflow:hidden}
.toprole{flex:none;height:38px;display:inline-flex;align-items:center;gap:4px;padding:0 12px;border-radius:13px;background:#FFF1EA;color:#C8234E;font-weight:700;font-size:14px;text-decoration:none;white-space:nowrap;box-shadow:0 1px 3px rgba(15,23,42,.08)}
.sp-top{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0 12px}
.sp-top b{font-family:var(--font-display,'Rubik',sans-serif);font-size:22px;color:${ACC2}}.sp-top span{display:block;color:var(--muted);font-size:13px;font-weight:600}
#spaceChooser{position:fixed;inset:0;z-index:200;overflow:auto;direction:rtl;background:linear-gradient(160deg,#F7941D 0%,${ACC} 50%,${ACC2} 100%);color:#fff;font-family:var(--font-body,'Assistant',system-ui,sans-serif)}
#spaceChooser .spc{max-width:460px;margin:0 auto;padding:max(48px,env(safe-area-inset-top)) 20px 40px}
#spaceChooser .spc-logo{width:64px;height:64px;border-radius:18px;background:#fff;color:${ACC2};font:700 34px/64px var(--font-display,'Rubik',sans-serif);text-align:center;box-shadow:0 8px 20px rgba(0,0,0,.15)}
#spaceChooser h1{font-family:var(--font-display,'Rubik',sans-serif);font-size:32px;line-height:1.1;margin:18px 0 6px}
#spaceChooser p{font-size:17px;margin:0 0 18px;opacity:.95}
#spaceChooser .spc-o{display:block;width:100%;text-align:start;background:#fff;color:#1d1d1f;border:0;border-radius:20px;padding:18px;margin-bottom:12px;box-shadow:0 10px 24px rgba(120,20,40,.25);font:inherit;cursor:pointer}
#spaceChooser .spc-o b{display:block;font-family:var(--font-display,'Rubik',sans-serif);font-size:21px;color:${ACC2};margin-bottom:4px}
#spaceChooser .spc-o span{font-size:15px;line-height:1.45;color:#555}
#spaceChooser .spc-n{font-size:14px;text-align:center;opacity:.9;margin-top:8px}
`; document.head.appendChild(st);

  /* ---------- two spaces: crew (journal, business, productions) and producer ---------- */
  function getSpace() { if (FB) return 'prod'; if (FBC) return 'crew'; try { return localStorage.getItem('space') || ''; } catch (e) { return P.space || ''; } }
  function setSpace(v) { P.space = v; try { localStorage.setItem('space', v); } catch (e) { } applySpace(true); }
  function applySpace(switched) {
    const sp = getSpace(), R = document.documentElement;
    R.classList.toggle('space-prod', sp === 'prod'); R.classList.toggle('space-choose', !sp);
    let ch = document.getElementById('spaceChooser');
    if (!sp && !ch) {
      ch = document.createElement('div'); ch.id = 'spaceChooser'; ch.setAttribute('role', 'dialog'); ch.setAttribute('aria-modal', 'true'); ch.setAttribute('aria-labelledby', 'spT');
      ch.innerHTML = '<div class="spc"><div class="spc-logo">₪</div><h1 id="spT">ברוכים הבאים ל"על הסט"</h1><p>איך אתם עובדים בהפקות?</p>' +
        '<button class="spc-o" data-sw="crew"><b>אני איש צוות</b><span>יומן ימי עבודה, חישוב שכר לפי אקט, העסק שלי, ושליחת ימים למפיק לאישור</span></button>' +
        '<button class="spc-o" data-sw="prod"><b>אני מפיק</b><span>הפקות, תכנון ימי צילום ותקציב, דף יום לצוות, כרטיסי ספקים ואישור ימים</span></button>' +
        '<p class="spc-n">אפשר לעבור בין המרחבים בכל רגע.</p></div>';
      document.body.appendChild(ch);
    } else if (sp && ch) ch.remove();
    if (sp === 'prod') { R.classList.add('in-prod'); window.scrollTo(0, 0); render(); }
    else if (sp === 'crew' && switched) { R.classList.remove('in-prod'); const j = document.querySelector('#switcher [data-app="journal"]'); if (j) j.click(); window.scrollTo(0, 0); }
  }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-sw]'); if (!b) return; e.preventDefault(); setSpace(b.dataset.sw); });

  /* ---------- switching to the "הפקות" screen ---------- */
  function showProd(on) {
    document.documentElement.classList.toggle('in-prod', on);
    if (on) document.querySelectorAll('#switcher [data-app]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.app === 'prod')));
    if (on) { if (!FBC) { try { localStorage.setItem('lastApp', 'prod'); } catch (e) { } } window.scrollTo(0, 0); render(); }
  }
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('#switcher [data-app]'); if (!b) return;
    if (b.dataset.app === 'prod') { e.stopImmediatePropagation(); e.preventDefault(); showProd(true); return; }
    if (document.documentElement.classList.contains('in-prod')) {
      document.documentElement.classList.remove('in-prod');
      document.querySelectorAll('#switcher [data-app]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    }
  }, true);

  /* ---------- data ---------- */
  function sub(key, fn) { if (subs[key]) return; try { subs[key] = fn(); } catch (e) { } }
  function unsub(key) { if (subs[key]) { try { subs[key](); } catch (e) { } delete subs[key]; } }
  const docs = s => (s && s.docs || []).map(d => Object.assign({ id: d.id }, d.data()));
  let rT = 0; function soon() { clearTimeout(rT); rT = setTimeout(() => { render(); jRefresh(); }, 60); }

  (function readJoin() {
    if (!FBC) return; const m = /^#join=([A-Za-z0-9]{8})$/.exec(location.hash || ''); if (!m) return;
    P.preCode = m[1].toUpperCase(); try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { }
    let n = 0; const go = () => { const sw = document.getElementById('switcher'); if (sw && !sw.hidden) showProd(true); else if (n++ < 400) setTimeout(go, 300); };
    setTimeout(go, 600);
  })();
  async function init() {
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
    if (!db || !user) { P.ready = 'none'; render(); return; }
    P.db = db; P.user = user;
    try { P.me = await user.id(); } catch (e) { }
    if (!P.me) { P.ready = 'none'; render(); return; }
    try { await ensureKeys(); } catch (e) {
      P.keyErr = e && e.message || 'offline';
      if (P.keyErr !== 'nocrypto') { try { const w = await user.can('data.write'); if (w === false) P.keyErr = 'nowrite'; } catch (x) { } }
      P.ready = 'nokey'; render(); jRefresh(); return;
    }
    P.keyErr = null;
    P.ready = true;
    try { const ps = await user.profiles([P.me]); P.profName = (ps[P.me] && ps[P.me].name) || ''; } catch (e) { }
    // what I sent, and my productions as crew
    let sq1 = 0;
    sub('myreps', () => db.collection('rep/' + P.me + '/r').onSnapshot(async s => { const n = ++sq1; const list = docs(s); P.repRaw = list; const o = await openDocs(list, repAad); if (n !== sq1) return; P.reps = o; soon(); migrateMine(list); }, () => { }));
    sub('myjoin', () => db.doc('join/' + P.me).onSnapshot(s => { P.join = s.exists ? Object.assign({}, s.data()) : { list: [] }; P.joinLive = !(s.metadata && s.metadata.fromCache); syncSupSoon();
      if (s.exists && P.joinLive && !samePub(P.join.pub, K.pub)) db.doc('join/' + P.me).set(Object.assign({}, P.join, { pub: K.pub })).catch(() => { });
      watchOwners(); syncAsks(); soon(); }, () => { }));
    // as producer
    sub('mypr', () => db.doc('pr/' + P.me).onSnapshot(s => { P.pr = s.exists ? Object.assign({}, s.data()) : { prods: {} }; P.prLive = !(s.metadata && s.metadata.fromCache); P.prOf[P.me] = P.pr;
      if (s.exists && P.prLive && !samePub(P.pr.pub, K.pub)) db.doc('pr/' + P.me).set(Object.assign({}, P.pr, { pub: K.pub })).catch(() => { });
      soon(); }, () => { }));
    let sq2 = 0;
    sub('myok', () => db.collection('ok/' + P.me + '/r').onSnapshot(async s => { const n = ++sq2; const list = docs(s); const o = await openDocs(list, d => okAad(P.me, d)); if (n !== sq2) return; P.myOks = o; soon(); }, () => { }));
    startMembers();
    startPlanSubs(); startSupSubs(); startDealSubs(); startReqSubs(); startManualSubs(); loadInvite(); startInbox(); startBankSubs(); setTimeout(publish, 3000);
    render(); jRefresh();
  }
  function watchOwners() {
    const owners = [...new Set(((P.join && P.join.list) || []).map(x => x.owner))].filter(o => o !== P.me);
    Object.keys(subs).filter(k => k.startsWith('mem:')).forEach(k => { const o = k.slice(4); if (!owners.includes(o)) { unsub(k); closeOwner(o); } });
    owners.forEach(o => sub('mem:' + o, () => P.db.doc('mem/' + o + '/r/' + P.me).onSnapshot(s => {
      if (!s.exists && s.metadata && s.metadata.fromCache) return;
      const m = s.exists ? s.data() : null;
      if (m && (m.pids || []).length) { P.memOf[o] = m; openOwner(o); } else closeOwner(o);
      soon();
    }, () => { })));
  }
  function closeOwner(o) {
    ['ownok:', 'cs:', 'req:'].forEach(k => unsub(k + o)); Object.keys(subs).filter(k => k.startsWith('prd:' + o + ':')).forEach(unsub); delete P.memOf[o]; P.prOf[o] = null; delete P.reqIn[o];
    [P.oks, P.csIn].forEach(m => Object.keys(m).forEach(k => { if (k.startsWith(o + '|')) delete m[k]; })); syncSupSoon();
  }
  // what a producer publishes is open to me only after the approval
  function openOwner(o) {
    if (P.prOf[o] === null) delete P.prOf[o];
    watchCsOf(o); watchReqOf(o);
const pids = (P.memOf[o] && P.memOf[o].pids) || [], pre = 'prd:' + o + ':';
    Object.keys(subs).filter(k => k.startsWith(pre) && !pids.includes(k.slice(pre.length))).forEach(k => { unsub(k); if (P.prOf[o]) delete P.prOf[o].prods[k.slice(pre.length)]; });
    pids.forEach(pid => sub(pre + pid, () => P.db.doc('prd/' + o + '/r/' + pid).onSnapshot(s => {
      if (!P.memOf[o]) return; const d = s.exists ? s.data() : null;
      if (d) { const cur = P.prOf[o] || { prods: {} }; P.prOf[o] = { name: d.oname, logo: d.ologo, pub: d.pub, prods: Object.assign({}, cur.prods, pid === SUPL ? {} : { [pid]: { name: d.name, company: d.company, logo: d.logo, archived: d.archived } }) }; }
      else if (!P.prOf[o]) P.prOf[o] = null;
      soon(); syncSupSoon(); if (P.repRaw) migrateMine(P.repRaw);
    }, () => { })));
    let sq = 0;
    sub('ownok:' + o, () => P.db.collection('ok/' + o + '/r').where('crew', '==', P.me).onSnapshot(async s => {
      const n = ++sq; const mine = await openDocs(docs(s).filter(d => d.crew === P.me), d => okAad(o, d)); if (n !== sq || !P.memOf[o]) return;
      Object.keys(P.oks).forEach(k => { if (P.oks[k]._o === o) delete P.oks[k]; });
      Object.keys(mine).forEach(k => { mine[k]._o = o; P.oks[o + '|' + k] = mine[k]; });
      soon();
    }, () => { }));
  }
  const logoOf = (owner, pid) => { const pr = P.prOf[owner] || (owner === P.me ? P.pr : null); if (!pr) return ''; const p = pr.prods && pr.prods[pid]; return safeLogo(p && p.logo) || safeLogo(pr.logo); };
  async function makeLogo(file) {
    if (!/^image\//.test(file.type || '')) throw new Error('צריך קובץ תמונה (PNG, JPG או SVG)');
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('לא הצלחנו לקרוא את התמונה')); i.src = url; });
      const w0 = img.naturalWidth || 512, h0 = img.naturalHeight || 512, k = Math.min(1, 360 / Math.max(w0, h0));
      const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w0 * k)); cv.height = Math.max(1, Math.round(h0 * k));
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      let out = cv.toDataURL('image/png');
      if (out.length > 120000) { const w = cv.toDataURL('image/webp', 0.86); if (w.startsWith('data:image/webp') && w.length < out.length) out = w; }
      if (out.length > 160000) out = cv.toDataURL('image/jpeg', 0.85);
      if (!safeLogo(out)) throw new Error('הלוגו גדול מדי');
      return out;
    } finally { URL.revokeObjectURL(url); }
  }
  document.addEventListener('change', async e => {
    const el = e.target; if (!el || !el.dataset || !el.dataset.logo || !host() || !host().contains(el)) return;
    const file = el.files && el.files[0]; if (!file) return; const target = el.dataset.logo;
    try { const data = await makeLogo(file); await savePr(n => { if (target === 'all') n.logo = data; else if (n.prods[target]) n.prods[target].logo = data; }); mainToast('הלוגו עודכן. הצוות יראה אותו'); }
    catch (err) { mainToast(err && /[א-ת]/.test(err.message) ? err.message : 'לא הצלחנו לשמור את הלוגו'); }
    render();
  });
  document.addEventListener('click', async e => {
    const b = e.target.closest && e.target.closest('[data-logorm]'); if (!b || !host() || !host().contains(b)) return;
    const t = b.dataset.logorm; try { await savePr(n => { if (t === 'all') delete n.logo; else if (n.prods[t]) delete n.prods[t].logo; }); mainToast('הלוגו הוסר'); } catch (x) { } render();
  });
  const prodOf = (owner, pid) => { const p = P.prOf[owner]; const j = joinItem(owner, pid); return p && p.prods && p.prods[pid] || (j && j.name && !approvedIn(owner, pid) ? { name: j.name, company: '' } : null); };
  const myName = () => (P.join && P.join.name) || P.profName || '';
  function okFor(rep) { return P.oks[rep.owner + '|' + okId(P.me, rep.pid, rep.day)] || null; }
  function repState(rep, ok) {
    if (!rep) return null;
    if (ok && ok.ver === rep.ver) return ok.status === 'ok' ? 'ok' : 'fix';
    return 'wait';
  }
  const STATE_TXT = { wait: 'ממתין לאישור', ok: 'אושר', fix: 'הוחזר לתיקון', chg: 'שונה אחרי השליחה' };

  /* ---------- building a day summary from the journal ---------- */
  function linesOf(e, c) {
    const L = [];
    const add = (t, v, k) => { v = Math.round(Number(v) || 0); if (v) L.push([t, v, k]); };
    if (e.cancelled) { const fee = window.__jApi ? window.__jApi.billOf(e) : 0; add('דמי ביטול', fee, 'cancel'); return L; }
    if (!c) return L;
    add(c.pct ? 'יום עבודה (אחרי הנחה)' : 'יום עבודה', c.base, 'base');
    (c.tiers || []).forEach(t => add(t.label || ('שעות נוספות ' + Math.round(t.m * 100) + '%'), t.amt, 'ot'));
    add('תוספת לילה', c.night, 'night'); add('איחור בארוחה', c.mealDelay, 'meal'); add('ארוחה מקוצרת', c.mealShort, 'meal'); add('מנוחה קצרה בין ימים', c.restAmt, 'meal');
    add('זמן נסיעה', c.trav && c.trav.amt, 'travel'); add('נסיעות (ק״מ)', c.kmAmt, 'travel'); add('כבישי אגרה', c.toll, 'travel'); add('חניה', c.park, 'travel');
    add('ציוד', c.equip, 'equip'); add('שונות', c.misc, 'other');
    (c.items || []).forEach(i => add(i.name || 'פריט', i.amt, 'other'));
    return L;
  }
  function build(k, e, owner, pid) {
    const api = window.__jApi; const c = api && !e.cancelled ? api.calcPay(e) : null;
    const lines = linesOf(e, c);
    const total = e.cancelled ? (api ? api.billOf(e) : 0) : (c ? c.total : Number(e.pay) || 0);
    const role = (window.ACT && window.ACT.ROLE[e.role]) ? window.ACT.ROLE[e.role].label : '';
    const r = {
      owner, pid, day: k, crew: P.me, crewName: myName(),
      role, client: e.client || '', project: e.project || '', place: /^https?:/i.test(e.place || '') ? '' : (e.place || ''),
      start: e.start || '', end: e.end || '', mins: c ? c.mins : 0, travel: Number(e.travel) || 0,
      cancelled: !!e.cancelled, lines, total: Math.round(Number(total) || 0), note: e.docNote || ''
    };
    r.h = hashOf(r); return r;
  }
  function hashOf(r) {
    const s = JSON.stringify([r.start, r.end, r.mins, r.travel, r.cancelled, (r.lines || []).map(l => [l[0], l[1]]), r.total, r.role, r.client, r.project, r.place, r.note]);
    let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36);
  }
  function repsForDay(k) { return Object.values(P.reps).filter(r => r.day === k); }

  /* ---- file deliveries (מסירת קבצים) linked to a day: their links go to the producer, sealed, without touching the approval ---- */
  P.mfiles = null; let mfBusy = null;
  function loadFiles(force) {
    if (!window.Mesira || typeof window.Mesira.list !== 'function') return Promise.resolve();
    if (mfBusy && !force) return mfBusy;
    mfBusy = (async () => {
      try {
        const d = await window.Mesira.list(!!force); const m = {};
        ((d && d.list) || []).forEach(x => { if (!x.day || !x.sid) return; (m[x.day] = m[x.day] || []).push({ s: x.sid, u: new URL('m/#' + x.sid, location.href).href, t: x.project || x.client || 'קבצים', n: x.files || 0 }); });
        P.mfiles = m;
      } catch (e) { }
      mfBusy = null; jRefresh();
    })();
    return mfBusy;
  }
  const filesN = v => { const n = Math.floor(Number(v)) || 0; return n > 0 ? ' · ' + (n === 1 ? 'קובץ אחד' : n + ' קבצים') : ''; };
  const filesFor = k => (P.mfiles && P.mfiles[k]) || [];
  const filesHash = fl => { const t = fl.map(f => f.s).sort().join(','); let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  const filesTxt = fl => fl.map(f => f.t + filesN(f.n)).join(', ');
  async function sealFiles(meta, fl, pub) {
    meta.fenc = await seal({ files: fl.map(f => ({ u: f.u, t: f.t, n: f.n })) }, [{ u: meta.owner, pub }, { u: P.me, pub: K.pub }], repAad(meta) + '|f');
    meta.fh = filesHash(fl); meta.fAt = Date.now();
  }
  async function sendFiles(rep) {
    await loadFiles(true);
    const fl = filesFor(rep.day); if (!fl.length) throw new Error('לא נמצאה מסירת קבצים שמקושרת ליום הזה.');
    const pr = P.prOf[rep.owner]; if (!pr || !pr.pub) throw new Error('המפיק עוד לא פתח את האפליקציה. בקשו ממנו לפתוח אותה פעם אחת, ונסו שוב.');
    const id = repId(rep.owner, rep.pid, rep.day);
    const raw = (P.repRaw || []).find(x => x.id === id); if (!raw || !raw.enc) throw new Error('קודם שולחים את היום למפיק.');
    const meta = Object.assign({}, raw); delete meta.id;
    await sealFiles(meta, fl, pr.pub);
    await P.db.doc('rep/' + P.me + '/r/' + id).set(meta);
  }
  window.addEventListener('mesira-closed', () => loadFiles(true));
  window.addEventListener('mesira-got', () => loadFiles(false));

  async function sendDay(k, owner, pid) {
    try { await Promise.race([loadFiles(true), new Promise(ok => setTimeout(ok, 4000))]); } catch (x) { }
    const api = window.__jApi; const e = api && api.getDays()[k];
    if (!e) throw new Error('save-first');
    const pr = P.prOf[owner];
    if (!pr || !pr.pub) throw new Error('המפיק עוד לא פתח את האפליקציה מאז שנוספה ההצפנה. בקשו ממנו לפתוח אותה פעם אחת, ונסו שוב.');
    const r = build(k, e, owner, pid);
    const meta = { owner, pid, day: k, crew: P.me, ver: rid(), sentAt: Date.now() };
    meta.enc = await seal(r, [{ u: owner, pub: pr.pub }, { u: P.me, pub: K.pub }], repAad(meta));
    const fl = filesFor(k); if (fl.length) await sealFiles(meta, fl, pr.pub);
    await P.db.doc('rep/' + P.me + '/r/' + repId(owner, pid, k)).set(meta);
    // remember the production last used for this client
    try { const m = JSON.parse(localStorage.getItem('prodByClient') || '{}'); m[(e.client || '').trim()] = owner + '|' + pid; localStorage.setItem('prodByClient', JSON.stringify(m)); } catch (x) { }
  }
  let migrating = false;
  async function migrateMine(list) {
    if (migrating) return; const old = list.filter(d => !d.enc); if (!old.length) return; migrating = true;
    try { for (const d of old) { const pr = P.prOf[d.owner]; const e = window.__jApi && window.__jApi.getDays()[d.day];
      if (!e) await P.db.doc('rep/' + P.me + '/r/' + d.id).delete(); else if (pr && pr.pub) await sendDay(d.day, d.owner, d.pid); } } catch (x) { }
    migrating = false;
  }
  async function unsendDay(rep) { await P.db.doc('rep/' + P.me + '/r/' + repId(rep.owner, rep.pid, rep.day)).delete(); }

  const SUPL = '_sup';
  const myMail = () => { try { return firebase.auth().currentUser.email || ''; } catch (e) { return ''; } };
  async function joinByCode(code, name) {
    code = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 8) throw new Error('הקוד צריך להיות 8 תווים. אם קיבלתם קוד ישן וקצר, בקשו מהמפיק קוד חדש.');
    const s = await P.db.doc('code/' + code).get(), d = s.exists ? s.data() : null;
    if (!d || !d.owner || !d.pid) throw new Error('לא נמצאו הפקה או רשימת ספקים עם הקוד הזה. בדקו עם המפיק.');
    if (d.owner === P.me) throw new Error('זה קוד של הפקה שלך.');
    const sup = d.pid === SUPL, what = sup ? 'רשימת הספקים של ' + (d.oname || 'המפיק') : (d.name || 'הפקה');
    // the email is checked by the database against the Google account of the code's owner
    if (!confirm('בדקו שזה המפיק הנכון:\n\n' + what + (sup ? '' : '\nמפיק: ' + (d.oname || 'לא כתב שם')) + '\nחשבון: ' + d.email + '\n\nאחרי שהמפיק יאשר, הוא יקבל את כרטיס הספק שלך, כולל פרטי בנק. לשלוח בקשת הצטרפות?')) throw new Error('הבקשה לא נשלחה.');
    const cur = Object.assign({ list: [] }, P.join || {});
    const list = (cur.list || []).filter(x => !(x.owner === d.owner && x.pid === d.pid));
    list.push({ owner: d.owner, pid: d.pid, at: Date.now(), name: what, oname: d.oname || '', email: d.email });
    const nm = (name || cur.name || P.profName || '').trim();
    await writeAsk(d.owner, list, nm);
    await P.db.doc('join/' + P.me).set({ name: nm, list, pub: K.pub });
    P.preCode = '';
    return { owner: d.owner, pid: d.pid, p: { name: what }, sup };
  }
  // ask/{producer}/r/{me}: my request to join. Only that producer and I can read it
  async function writeAsk(owner, list, name) {
    const l = list.filter(x => x.owner === owner), ref = P.db.doc('ask/' + owner + '/r/' + P.me);
    if (!l.length) { await ref.delete(); return; }
    await ref.set({ name: name || '', email: myMail(), pub: K.pub, pids: l.map(x => x.pid), at: Math.max(...l.map(x => x.at || 0)) });
  }
  let askKey = '';
  async function syncAsks() {
    if (!(FB || FBC) || !P.joinLive || !P.join) return; const list = P.join.list || [];
    const key = JSON.stringify([list, P.join.name, K.pub]); if (key === askKey) return; askKey = key;
    for (const o of new Set(list.map(x => x.owner))) { if (o === P.me) continue; try { await writeAsk(o, list, P.join.name); } catch (e) { askKey = ''; } }
  }
  const joinItem = (owner, pid) => ((P.join && P.join.list) || []).find(x => x.owner === owner && x.pid === pid);
  const approvedIn = (owner, pid) => !!(P.memOf[owner] && (P.memOf[owner].pids || []).includes(pid));
  const waitPill = (owner, pid) => approvedIn(owner, pid) ? '' : ' <span class="pv-pill wait">ממתין לאישור המפיק</span>';
  async function leaveProd(owner, pid) {
    const cur = Object.assign({ list: [] }, P.join || {}), list = (cur.list || []).filter(x => !(x.owner === owner && x.pid === pid));
    await writeAsk(owner, list, cur.name);
    await P.db.doc('join/' + P.me).set({ name: cur.name || '', list, pub: K.pub });
  }
  async function saveName(name) {
    const cur = Object.assign({ list: [] }, P.join || {});
    await P.db.doc('join/' + P.me).set({ name: String(name || '').trim(), list: cur.list || [], pub: K.pub });
  }
  async function savePr(fn) {
    if (!P.prLive) { const s = await P.db.doc('pr/' + P.me).get(); P.pr = s.exists ? Object.assign({}, s.data()) : { prods: {} }; P.prLive = true; }
    const next = JSON.parse(JSON.stringify(P.pr || { prods: {} })); next.prods = next.prods || {};
    fn(next); next.pub = K.pub; await P.db.doc('pr/' + P.me).set(next);
    P.pr = next; publish();
  }
  // a code or a form link that reached the wrong people is replaced, and the old one stops working at once
  const rotBtn = pid => (FB || FBC) ? '<button class="pv-w" data-rot="' + esc(pid) + '">החלפת קוד</button>' : '';
  document.addEventListener('click', async e => {
    const b = e.target.closest && e.target.closest('[data-rot]'); if (!b || !host() || !host().contains(b)) return;
    const pid = b.dataset.rot, sup = pid === SUPL, old = sup ? P.pr.supCode : (P.pr.prods[pid] || {}).code; if (!old) return;
    if (!confirm('להחליף את הקוד? הקוד הישן' + (sup ? ' והקישור לטופס הספקים יפסיקו' : ' יפסיק') + ' לעבוד מיד. מי שכבר אישרת נשאר מאושר.')) return;
    b.disabled = true;
    try {
      await savePr(n => { if (sup) n.supCode = newCode(); else if (n.prods[pid]) n.prods[pid].code = newCode(); });
      if (sup) await P.db.doc('pub/' + old).delete().catch(() => { });
      await P.db.doc('code/' + old).delete();
      mainToast('הקוד הוחלף');
    } catch (x) { mainToast('לא הצלחנו להחליף. נסו שוב'); }
    render();
  });
  const publish = () => syncCodes().then(syncPub).then(syncPrd);
  // prd/{producer}/r/{production}: what a member of that production sees. No codes, and nothing about the other productions
  const prdKey = {};
  async function syncPrd() {
    if (!(FB || FBC) || P.ready !== true || !P.prLive || !P.pr) return;
    const me = { oname: P.pr.name || '', ologo: safeLogo(P.pr.logo) || '', pub: K.pub }, want = {};
    Object.entries(P.pr.prods || {}).forEach(([pid, p]) => { if (p) want[pid] = Object.assign({ name: p.name || '', company: p.company || '', logo: safeLogo(p.logo) || '', archived: !!p.archived }, me); });
    if (P.pr.supCode) want[SUPL] = Object.assign({ name: '', company: '', logo: '', archived: false }, me);
    for (const [pid, d] of Object.entries(want)) { const key = JSON.stringify(d); if (prdKey[pid] === key) continue; try { await P.db.doc('prd/' + P.me + '/r/' + pid).set(d); prdKey[pid] = key; } catch (e) { } }
  }
  // code/{CODE}: opened one at a time by whoever holds the code, never listed; the database keeps one owner per code
  const codeKey = {}, badCodes = new Set(); let codeBusy = false;
  async function syncCodes() {
    if (!(FB || FBC) || codeBusy || P.ready !== true || !P.prLive || !P.pr || !myMail()) return;
    codeBusy = true; let again = false;
    try {
      const bad = c => c && (c.length !== 8 || badCodes.has(c));
      const all = Object.entries(P.pr.prods || {}).filter(([, p]) => p);
      if (bad(P.pr.supCode) || all.some(([, p]) => bad(p.code))) {
        const old = P.pr.supCode;
        await savePr(n => { if (bad(n.supCode)) n.supCode = newCode(); Object.values(n.prods).forEach(p => { if (p && bad(p.code)) p.code = newCode(); }); });
        if (bad(old)) { try { await P.db.doc('pub/' + old).delete(); } catch (e) { } }
      }
      const want = Object.entries(P.pr.prods || {}).filter(([, p]) => p && p.code).map(([pid, p]) => ({ code: p.code, off: !!p.archived, d: { owner: P.me, pid, name: p.name || '', company: p.company || '' } }));
      if (P.pr.supCode) want.push({ code: P.pr.supCode, d: { owner: P.me, pid: SUPL, name: '', company: '' } });
      for (const w of want) {
        Object.assign(w.d, { oname: P.pr.name || '', email: myMail() });
        const key = w.off ? 'off' : JSON.stringify(w.d); if (codeKey[w.code] === key) continue;
        try { if (w.off) await P.db.doc('code/' + w.code).delete(); else await P.db.doc('code/' + w.code).set(w.d); codeKey[w.code] = key; }
        catch (e) { if (w.off) codeKey[w.code] = key; else if (/permission/.test(String(e && (e.code || e.message))) && badCodes.size < 5) { badCodes.add(w.code); again = true; } }
      }
    } catch (e) { }
    codeBusy = false;
    if (again) await syncCodes();
  }

  /* ---------- the producer approves everyone who asks to join ----------
     mem/{producer}/r/{crew} = {pids:[approved], no:{pid:when}}: written by the producer only */
  P.asks = {}; P.mems = {}; P.memOf = {};
  function startMembers() {
    if (!FB) return;
    sub('asks', () => P.db.collection('ask/' + P.me + '/r').onSnapshot(s => { const o = {}; docs(s).forEach(d => o[d.id] = d); P.asks = o; rebuildCrew(); }, () => { }));
    sub('mems', () => P.db.collection('mem/' + P.me + '/r').onSnapshot(s => { const o = {}; docs(s).forEach(d => o[d.id] = d); P.mems = o; rebuildCrew(); }, () => { }));
  }
  const crewKey = {};
  function rebuildCrew() {
    const crew = {};
    Object.values(P.asks).forEach(a => { const ok = (P.mems[a.id] && P.mems[a.id].pids) || []; const l = (a.pids || []).filter(p => ok.includes(p)); if (l.length) crew[a.id] = { id: a.id, name: a.name || '', email: a.email || '', pub: a.pub, list: l.map(pid => ({ owner: P.me, pid, at: a.at || 0 })) }; });
    Object.keys(crewKey).forEach(cid => { if (!crew[cid]) { unsub('card:' + cid); unsub('crewrep:' + cid); delete P.crewReps[cid]; delete P.cards[cid]; delete crewKey[cid]; } });
    P.crew = crew;
    Object.keys(crew).forEach(cid => {
      watchCard(cid); const pids = crew[cid].list.map(x => x.pid), key = pids.slice().sort().join(',');
      if (crewKey[cid] === key) return; if (crewKey[cid] !== undefined) unsub('crewrep:' + cid); crewKey[cid] = key;
      let sq = 0;
      sub('crewrep:' + cid, () => P.db.collection('rep/' + cid + '/r').where('owner', '==', P.me).onSnapshot(async s => {
        const n = ++sq, o = await openDocs(docs(s).filter(d => d.crew === cid && pids.includes(d.pid)), repAad); if (n !== sq || crewKey[cid] !== key) return; P.crewReps[cid] = o; soon();
      }, () => { }));
    });
    syncCsSoon(); soon();
  }
  function pending() {
    const out = [];
    Object.values(P.asks).forEach(a => { const m = P.mems[a.id] || {}; (a.pids || []).forEach(pid => { if ((m.pids || []).includes(pid)) return; const no = (m.no || {})[pid]; if (no && (a.at || 0) <= no) return;
      const p = P.pr && P.pr.prods && P.pr.prods[pid]; if (pid !== SUPL && (!p || p.archived)) return; out.push({ a, pid, what: pid === SUPL ? 'רשימת הספקים שלך' : p.name }); }); });
    return out;
  }
  async function setMem(cid, fn) { const m = JSON.parse(JSON.stringify(P.mems[cid] || {})); const n = { pids: m.pids || [], no: m.no || {} }; fn(n); await P.db.doc('mem/' + P.me + '/r/' + cid).set(n); P.mems[cid] = Object.assign({ id: cid }, n); rebuildCrew(); }
  function pendBox() {
    const l = pending(); if (!l.length) return '';
    return '<div class="pv-card rq-ask"><h3>מבקשים להצטרף (' + l.length + ')</h3><div class="pv-mu">אשרו רק מי שאתם מכירים. מי שמאושר מקבל את דפי היום של ההפקה.</div>' + l.map(x =>
      '<div class="rq-pr"><b>' + esc(x.a.name || 'בלי שם') + '</b><div class="pv-mu">' + esc((x.a.email || '') + ' · ' + x.what) + '</div><div class="pv-act"><button class="pv-btn ok" data-ap="yes" data-c="' + esc(x.a.id) + '" data-p="' + esc(x.pid) + '">אישור</button><button class="pv-btn fix" data-ap="no" data-c="' + esc(x.a.id) + '" data-p="' + esc(x.pid) + '">דחייה</button></div></div>').join('') + '</div>';
  }
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#prodHost [data-out]') && window.alHasetSignOut) window.alHasetSignOut(); });
  document.addEventListener('click', async e => {
    const b = e.target.closest && e.target.closest('[data-ap]'); if (!b || !host() || !host().contains(b)) return;
    const a = b.dataset.ap, c = b.dataset.c, p = b.dataset.p;
    if (a === 'rm' && !b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'לחצו שוב להסרת הגישה'; return; }
    b.disabled = true;
    try {
      if (a === 'yes') { await setMem(c, n => { if (!n.pids.includes(p)) n.pids.push(p); delete n.no[p]; }); mainToast('אושר'); }
      else if (a === 'no') { await setMem(c, n => { n.no[p] = Date.now(); }); mainToast('הבקשה נדחתה'); }
      else if (a === 'rm') { await setMem(c, n => { n.pids.forEach(x => n.no[x] = Date.now()); n.pids = []; }); mainToast('הגישה הוסרה'); }
    } catch (x) { b.disabled = false; mainToast('לא הצלחנו לשמור'); }
  });
  async function decide(rep, status, note) {
    const d = { crew: rep.crew, pid: rep.pid, day: rep.day, ver: rep.ver, status, at: Date.now() };
    if (note) { const c = P.crew[rep.crew]; d.enc = await seal({ note }, [{ u: rep.crew, pub: c && c.pub }, { u: P.me, pub: K.pub }], okAad(P.me, d)); }
    await P.db.doc('ok/' + P.me + '/r/' + okId(rep.crew, rep.pid, rep.day)).set(d);
  }
  async function undecide(rep) { await P.db.doc('ok/' + P.me + '/r/' + okId(rep.crew, rep.pid, rep.day)).delete(); }

  /* ---------- the journal: badges on the calendar + a card in the day sheet ---------- */
  let jRoot = null, jKey = null;
  const JCSS = `
.pbadge{position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;font:700 10px/16px system-ui,sans-serif;text-align:center;color:#fff;pointer-events:none;box-shadow:0 0 0 1.5px var(--surface,#fff)}
.pbadge.wait{background:#E9A23B}.pbadge.ok{background:#0E8A5C}.pbadge.fix{background:#CF2F57}.pbadge.chg{background:#5B53D6}
.cell{position:relative}
.pcard{border:1px solid var(--line);border-radius:14px;padding:12px;margin:10px 0 6px;background:linear-gradient(160deg,rgba(247,148,29,.10),rgba(200,35,78,.07))}
.pcard .ph{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px}
.pcard .ph b{font-size:16px}
.pcard .pmu{color:var(--muted);font-size:13px;line-height:1.45}
.pcard select,.pcard input{width:100%;margin:6px 0;border:1px solid var(--line);border-radius:10px;padding:9px 10px;font:inherit;font-size:16px;background:var(--surface);color:var(--ink)}
.pcard input.code{letter-spacing:.2em;text-transform:uppercase;direction:ltr;text-align:center;font-weight:700}
.pcard .pbtn{display:block;width:100%;border:0;border-radius:12px;padding:11px;font:inherit;font-weight:700;font-size:16px;color:#fff;background:linear-gradient(120deg,#F7941D,#E8542F 60%,#C8234E);margin-top:6px;min-height:44px}
.pcard .pbtn.sec{background:none;color:var(--muted);border:1px solid var(--line);font-size:14px;padding:8px;min-height:40px}
.pcard .pbtn:disabled{opacity:.55}
.pcard .pst{display:inline-block;border-radius:999px;padding:2px 9px;font-size:12px;font-weight:700}
.pcard .pst.wait{background:#FBEBD2;color:#8A5200}.pcard .pst.ok{background:#DDF3EA;color:#0A6B47}.pcard .pst.fix{background:#FBE0E7;color:#A8213F}.pcard .pst.chg{background:#E5E3FA;color:#3B33A8}
.pcard .pfix{background:#FBE0E7;color:#7D1730;border-radius:10px;padding:8px 10px;font-size:14px;margin:6px 0}
.pcard .lg{width:40px;height:40px;object-fit:contain;border-radius:10px;background:#fff;padding:3px;border:1px solid var(--line)}
.pcard .perr{color:#CF2F57;font-weight:700;font-size:13px;min-height:1em}
`;
  function ensureJCss(root) { if (root.getElementById('pjcss')) return; const s = document.createElement('style'); s.id = 'pjcss'; s.textContent = JCSS; root.appendChild(s); }
  function dayState(k, e) {
    const rs = repsForDay(k); if (!rs.length) return null;
    const rep = rs.sort((a, b) => (b.sentAt || 0) - (a.sentAt || 0))[0];
    let s = repState(rep, okFor(rep));
    if (e && rep.h && build(k, e, rep.owner, rep.pid).h !== rep.h) s = 'chg';
    return { rep, s };
  }
  function decorate(root, days) {
    jRoot = root; ensureJCss(root);
    if (P.ready !== true) return;
    root.querySelectorAll('#grid .cell[data-k]').forEach(c => {
      const k = c.dataset.k; const old = c.querySelector('.pbadge'); if (old) old.remove();
      const d = dayState(k, days[k]); if (!d) return;
      const b = document.createElement('span'); b.className = 'pbadge ' + d.s; b.textContent = d.s === 'ok' ? '✓' : d.s === 'fix' ? '!' : d.s === 'chg' ? '↻' : '⏳'; b.setAttribute('aria-hidden', 'true');
      c.appendChild(b);
    });
  }
  function onOpen(k, root) { jRoot = root; jKey = k; ensureJCss(root); renderCard(); loadFiles(true); }
  function jRefresh() {
    if (!jRoot) return;
    try { decorate(jRoot, window.__jApi ? window.__jApi.getDays() : {}); } catch (e) { }
    const sc = jRoot.getElementById('scrim'); if (sc && sc.classList.contains('open') && jKey) renderCard();
  }
  function myProds() {
    return ((P.join && P.join.list) || []).map(x => ({ owner: x.owner, pid: x.pid, p: prodOf(x.owner, x.pid) })).filter(x => x.p && !x.p.archived && approvedIn(x.owner, x.pid));
  }
  function guessProd(e) {
    const list = myProds(); if (!list.length) return null;
    try { const m = JSON.parse(localStorage.getItem('prodByClient') || '{}'); const v = m[(e && e.client || '').trim()]; if (v) { const [o, p] = v.split('|'); const h = list.find(x => x.owner === o && x.pid === p); if (h) return h; } } catch (x) { }
    const cl = (e && (e.client || e.project) || '').trim();
    if (cl) { const h = list.find(x => [x.p.name, x.p.company].some(n => n && (n.includes(cl) || cl.includes(n)))); if (h) return h; }
    return list.length === 1 ? list[0] : null;
  }
  let cardMsg = '', cardBusy = false, cardCode = '';
  function renderCard() {
    const root = jRoot; if (!root || !jKey) return;
    const sheet = root.getElementById('sheet'); if (!sheet) return;
    const fa = root.activeElement; if (fa && fa.closest && fa.closest('#pcard') && /INPUT|SELECT/.test(fa.tagName) && !cardBusy) return;
    let card = root.getElementById('pcard');
    if (!card) { card = document.createElement('div'); card.id = 'pcard'; card.className = 'pcard'; const anchor = root.getElementById('pdfBtn'); const g = anchor ? (anchor.closest('.grp') || anchor) : null;
      if (g && g.parentNode) g.parentNode.insertBefore(card, g); else sheet.appendChild(card); }
    if (P.ready === 'none') { card.innerHTML = '<div class="pmu">שליחה למפיק זמינה רק כשמחוברים.</div>'; return; }
    if (P.ready === 'nokey') { card.innerHTML = '<div class="pmu">מפתח ההצפנה לא נטען. בדקו חיבור ורעננו את הדף.</div>'; return; }
    if (!P.ready) { card.innerHTML = '<div class="pmu">טוען הפקות…</div>'; return; }
    const api = window.__jApi, days = api ? api.getDays() : {}, e = days[jKey];
    const d = dayState(jKey, e);
    const list = myProds();
    const sh = sheetForDay(jKey);
    let pre = '';
    if (sh) pre = '<div class="pmu" style="margin-bottom:8px">📋 <b>דף יום' + (sh.prod ? ' · ' + esc(sh.prod) : '') + ':</b> ' + esc([sh.call ? 'קריאה ' + sh.call : '', sh.wrap ? 'סיום משוער ' + sh.wrap : '', sh.loc && (sh.loc.name || sh.loc.addr)].filter(Boolean).join(' · ')) +
      (sh.loc && sh.loc.addr ? ' · <a href="https://waze.com/ul?q=' + encodeURIComponent(sh.loc.addr) + '&navigate=yes" target="_blank" rel="noopener">Waze</a>' : '') + '</div>';
    let h = pre + '<div class="ph"><b>📤 שליחה למפיק</b>' + (d ? '<span class="pst ' + d.s + '">' + STATE_TXT[d.s] + '</span>' : '') + '</div>';
    if (!list.length && !d) {
      h += '<div class="pmu">המפיק נתן לכם קוד הפקה? הצטרפו פעם אחת, ותוכלו לשלוח לו את סיכום היום לאישור.</div>' +
        '<input class="code" id="pjCode" maxlength="8" placeholder="קוד הפקה" autocomplete="off" value="' + esc(cardCode) + '">' +
        '<button type="button" class="pbtn" data-pj="join">הצטרפות להפקה</button>';
    } else {
      if (d) {
        const p = prodOf(d.rep.owner, d.rep.pid);
        const jl = logoOf(d.rep.owner, d.rep.pid); if (jl) h += '<div style="margin:2px 0 6px">' + logoImg(jl) + '</div>';
        h += '<div class="pmu">נשלח ל' + esc(p ? p.name : 'הפקה') + ' · ' + money(d.rep.total) + (d.rep.mins ? ' · ' + fmtH(d.rep.mins) : '') + '</div>';
        const ok = okFor(d.rep);
        if (ok && ok.status === 'fix' && ok.ver === d.rep.ver) h += '<div class="pfix"><b>הערת המפיק:</b> ' + esc(ok.note || 'בלי הערה') + '</div>';
        if (ok && ok.status === 'ok' && ok.ver === d.rep.ver && ok.note) h += '<div class="pmu">המפיק: ' + esc(ok.note) + '</div>';
        if (d.s === 'chg') h += '<div class="pmu">שיניתם את היום אחרי השליחה. המפיק עוד רואה את הגרסה הקודמת.</div>';
        if (d.s === 'fix') h += '<div class="pmu">מתקנים את היום ולוחצים "שמירה". אחר כך פותחים אותו שוב ושולחים את הגרסה המעודכנת.</div>';
        if (d.s === 'chg') h += '<button type="button" class="pbtn" data-pj="resend">שליחת הגרסה המעודכנת</button>';
        const fl = filesFor(jKey);
        if (fl.length && d.rep.fh !== filesHash(fl)) h += '<div class="pmu" style="margin-top:6px">📁 יש מסירת קבצים ליום הזה (' + esc(filesTxt(fl)) + '), והמפיק עוד לא קיבל אותה.</div><button type="button" class="pbtn" data-pj="files">📁 שליחת הקבצים למפיק</button>';
        else if (fl.length && d.rep.fh) h += '<div class="pmu" style="margin-top:6px">📁 קישור הקבצים נשלח למפיק: ' + esc(filesTxt(fl)) + '</div>';
        h += '<button type="button" class="pbtn sec" data-pj="unsend">ביטול השליחה</button>';
      } else if (!e) {
        h += '<div class="pmu">קודם שומרים את היום, ואז אפשר לשלוח אותו למפיק.</div>';
      } else {
        const g = guessProd(e);
        h += '<select id="pjSel" aria-label="לאיזו הפקה לשלוח">' + (g ? '' : '<option value="">בחרו הפקה…</option>') + list.map(x => '<option value="' + esc(x.owner + '|' + x.pid) + '"' + (g && g.owner === x.owner && g.pid === x.pid ? ' selected' : '') + '>' + esc(x.p.name + (x.p.company ? ' · ' + x.p.company : '')) + '</option>').join('') + '</select>' +
          (filesFor(jKey).length ? '<div class="pmu">📁 קישור הקבצים (' + esc(filesTxt(filesFor(jKey))) + ') יישלח למפיק יחד עם היום.</div>' : '') +
          '<button type="button" class="pbtn" data-pj="send">שליחת סיכום היום למפיק</button>' +
          '<div class="pmu">🔒 נשלח מוצפן אל המפיק של ההפקה, ומשתמשים אחרים לא יכולים לפתוח: שעות, תפקיד ופירוט התשלום. ההערות לעצמכם לא נשלחות.</div>';
      }
    }
    h += '<div class="perr" id="pjMsg">' + esc(cardMsg) + '</div>';
    card.innerHTML = h;
    card.querySelectorAll('[data-pj]').forEach(b => b.disabled = cardBusy);
  }
  async function cardAct(a) {
    const root = jRoot; if (!root || cardBusy) return; cardMsg = '';
    const api = window.__jApi, e = api && api.getDays()[jKey];
    const codeV = (root.getElementById('pjCode') || {}).value || '', selV = (root.getElementById('pjSel') || {}).value || '';
    cardCode = codeV; cardBusy = true; renderCard();
    try {
      if (a === 'join') { await joinByCode(codeV); cardMsg = ''; cardCode = ''; }
      else if (a === 'send') {
        const v = selV; if (!v) throw new Error('בחרו לאיזו הפקה לשלוח');
        const [o, p] = v.split('|'); await sendDay(jKey, o, p); toastJ('נשלח למפיק ✓');
      } else if (a === 'resend') { const d = dayState(jKey, e); if (d) { await sendDay(jKey, d.rep.owner, d.rep.pid); toastJ('העדכון נשלח למפיק'); } }
      else if (a === 'files') { const d = dayState(jKey, e); if (d) { await sendFiles(d.rep); toastJ('הקבצים נשלחו למפיק ✓'); } }
      else if (a === 'unsend') { const d = dayState(jKey, e); if (d) { await unsendDay(d.rep); toastJ('השליחה בוטלה'); } }
    } catch (err) { cardMsg = err && err.message === 'save-first' ? 'קודם שומרים את היום.' : (err && err.message && /[א-ת]/.test(err.message) ? err.message : 'לא הצלחנו לשמור. בדקו חיבור ונסו שוב.'); }
    cardBusy = false; renderCard();
  }
  function toastJ(t) { const r = jRoot; if (!r) return; const el = r.getElementById('toastTxt'), box = r.getElementById('toast'); if (!el || !box) return; el.textContent = t; const u = r.getElementById('toastUndo'); if (u) u.hidden = true; box.hidden = false; clearTimeout(toastJ.t); toastJ.t = setTimeout(() => box.hidden = true, 2600); }
  // clicks inside the journal's shadow DOM
  document.addEventListener('click', e => {
    const path = e.composedPath ? e.composedPath() : [];
    const b = path.find(n => n && n.dataset && n.dataset.pj); if (b) { e.preventDefault(); cardAct(b.dataset.pj); }
  });
  window.__prodJ = { decorate, onOpen };

  /* ---------- the "הפקות" screen ---------- */
  function host() { return $('prodHost'); }
  function render() {
    const H = host(); if (!H || !document.documentElement.classList.contains('in-prod')) return;
    const ae = document.activeElement; if (ae && H.contains(ae) && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) return;
    if (P.ready === 'none') { H.innerHTML = '<div class="pv-card pv-empty">כדי לשתף עם מפיקים צריך להיות מחוברים לחשבון Claude.</div>'; return; }
    if (P.ready === 'nokey') {
      const why = P.keyErr === 'nowrite' ? '<b>אין לך הרשאה לשמור בדף הזה.</b><br>כנראה הדף שותף איתך לצפייה בלבד. בקשו ממי ששלח את הקישור לשנות את ההרשאה שלכם להרשאה שמאפשרת לפעול בדף, ואז רעננו.'
        : P.keyErr === 'nocrypto' ? '<b>הדפדפן הזה לא תומך בהצפנה.</b><br>פתחו את הקישור בכרום או באפליקציית Claude המעודכנת.'
        : '<b>מפתח ההצפנה שלך לא נטען.</b><br>כנראה החיבור לאינטרנט נקטע. בדקו חיבור ונסו שוב.';
      H.innerHTML = '<div class="pv-card pv-empty" style="line-height:1.6">' + why + '<br><button class="pv-btn pri" style="margin-top:12px" data-kr="1">ניסיון חוזר</button></div>'; return;
    }
    if (!P.ready) { H.innerHTML = '<div class="pv-card pv-empty">טוען…</div>'; return; }
    const sp = getSpace(); P.tab = sp === 'prod' ? 'prod' : 'crew';
    if (sp !== 'prod') document.querySelectorAll('#switcher [data-app]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.app === 'prod')));
    const myLogo = P.pr && safeLogo(P.pr.logo);
    let h = sp === 'prod' ? '<div class="sp-top"><div class="sp-brand">' + (myLogo ? logoImg(myLogo, 'big') : '') + '<div><b>' + esc(myLogo && P.pr.name ? P.pr.name : 'על הסט') + '</b><span>' + (myLogo ? 'על הסט · מרחב מפיק' : 'מרחב מפיק') + '</span></div></div>' + (FB ? '<a class="toprole" href="../" aria-label="מעבר לאפליקציית איש הצוות">איש צוות <span aria-hidden="true">⇄</span></a>' : '<button class="pv-btn ghost" data-sw="crew">למרחב איש צוות ⇄</button>') + '</div>' : '';
    h += P.tab === 'prod' ? (P.draft ? '' : bankBox() + pendBox() + inboxBox()) + prodView() : crewView();
    if (sp !== 'prod' && !P.supEdit) h += FBC ? '<a class="pv-btn ghost" style="width:100%;margin-top:8px;display:block;text-align:center;text-decoration:none" href="p/">יש לך גם הפקות משלך? מעבר למרחב המפיק ⇄</a>' : '<button class="pv-btn ghost" style="width:100%;margin-top:8px" data-sw="prod">יש לך גם הפקות משלך? מעבר למרחב המפיק ⇄</button>';
    h += '<div class="pv-lab">🔒 ' + ((FB || FBC) ? '' : 'גרסת ניסוי של "על הסט" עם שיתוף מפיקים. ') + 'היומן והעסק שלכם פרטיים. סיכומי הימים והערות המפיק מוצפנים, ומבין המשתמשים רק איש הצוות והמפיק של אותה הפקה יכולים לפתוח אותם. הפירוט המלא בתנאי השימוש והפרטיות.</div>';
    if (FB) h += '<div class="pv-mu" style="text-align:center;margin-top:12px">מחובר עם <b dir="ltr">' + esc(myMail()) + '</b></div><button class="pv-btn ghost" style="width:100%" data-out="1">יציאה מהחשבון ומחיקת הנתונים מהמכשיר</button>';
    H.innerHTML = h;
    applySearch();
    if (P.qs && $('pvSearchS')) { const q = P.qs.trim().toLowerCase(); document.querySelectorAll('#prodHost .sd-item').forEach(x => { x.hidden = !!q && !x.dataset.q.includes(q); }); }
  }

  function crewView() {
    if (P.supEdit && P.supDraft) return supEditor();
    let h = '';
    const list = ((P.join && P.join.list) || []).filter(x => x.pid !== SUPL).map(x => ({ owner: x.owner, pid: x.pid, p: prodOf(x.owner, x.pid) }));
    const supl = ((P.join && P.join.list) || []).filter(x => x.pid === SUPL);
    const all = Object.values(P.reps);
    if (!list.length) {
      h += '<div class="pv-hero"><span class="pv-tag" style="background:rgba(255,255,255,.2);color:#fff">נותן שירות</span><h2>שולחים למפיק את היום, מקבלים אישור</h2><p>המפיק פותח הפקה ומקבל קוד. אתם מצטרפים עם הקוד, ובסוף כל יום שולחים מהיומן את הסיכום. המפיק מאשר או מחזיר לתיקון, והסטטוס מופיע על היום בלוח.</p></div>';
    }
    h = inviteBanner() + reqBanners() + h + supSummary() + sendPanel();
    supl.forEach(x => { const pr = P.prOf[x.owner], lg = pr && safeLogo(pr.logo);
      h += '<div class="pv-card pv-row"><div class="sp-brand">' + (lg ? logoImg(lg) : '') + '<div><b>רשום/ה כספק אצל ' + esc((pr && pr.name) || x.oname || 'מפיק') + '</b>' + waitPill(x.owner, SUPL) + '<div class="pv-mu">' + (approvedIn(x.owner, SUPL) ? '🔒 כרטיס הספק שלך משותף איתו גם בלי הפקה' : 'הכרטיס יעבור אליו רק אחרי שיאשר אותך') + '</div></div></div><button class="pv-btn ghost" data-pv="leave" data-o="' + esc(x.owner) + '" data-p="' + SUPL + '">יציאה</button></div>'; });
    h += '<div class="pv-card"><h3>' + (list.length ? 'הצטרפות להפקה נוספת' : 'הצטרפות להפקה') + '</h3>' +
      '<label>השם שהמפיק יראה<input id="pvName" value="' + esc(myName()) + '" placeholder="למשל: יעקב · סאונד" autocomplete="name"></label>' +
      '<label>קוד הפקה או קוד ספקים<input id="pvCode" class="code" maxlength="8" placeholder="ABCD2345" autocomplete="off" value="' + esc(P.preCode || '') + '"></label>' +
      '<button class="pv-btn pri" data-pv="join" style="width:100%"' + (P.busy ? ' disabled' : '') + '>הצטרפות</button><div class="pv-err">' + esc(P.msg) + '</div></div>';
    if (list.length > 1) h += '<input id="pvSearchC" type="search" placeholder="🔍 חיפוש הפקה, חברה או מפיק" autocomplete="off" style="margin-bottom:12px" value="' + esc(P.qc || '') + '">';
    list.forEach(x => {
      const reps = all.filter(r => r.owner === x.owner && r.pid === x.pid).sort((a, b) => b.day.localeCompare(a.day));
      const cnt = { wait: 0, ok: 0, fix: 0 }; let okSum = 0, waitSum = 0;
      reps.forEach(r => { const s = repState(r, okFor(r)); cnt[s]++; if (s === 'ok') okSum += r.total; else waitSum += r.total; });
      const pr = P.prOf[x.owner];
      const xl = logoOf(x.owner, x.pid);
      h += '<div class="pv-card pv-cprod" data-q="' + esc([x.p && x.p.name, x.p && x.p.company, pr && pr.name].filter(Boolean).join(' ').toLowerCase()) + '"><div class="pv-row"><div class="sp-brand">' + (xl ? logoImg(xl, 'big') : '') + '<div><h3>' + esc(x.p ? x.p.name : 'הפקה') + '</h3>' + waitPill(x.owner, x.pid) + '<div class="pv-mu">' + esc([x.p && x.p.company, pr && pr.name ? 'מפיק: ' + pr.name : ''].filter(Boolean).join(' · ')) + (x.p && x.p.archived ? ' · ההפקה נסגרה' : '') + '</div></div></div>' +
        '<button class="pv-btn ghost" data-pv="leave" data-o="' + esc(x.owner) + '" data-p="' + esc(x.pid) + '">יציאה</button></div>';
      h += '<div class="pv-tiles" style="margin-top:10px"><div class="pv-tile ok"><small>אושר</small><b>' + money(okSum) + '</b><i>' + cnt.ok + ' ימים</i></div><div class="pv-tile wait"><small>ממתין</small><b>' + money(waitSum) + '</b><i>' + cnt.wait + ' ימים</i></div><div class="pv-tile"><small>לתיקון</small><b>' + cnt.fix + '</b><i>ימים</i></div></div>';
      const shs = sheetsFor(x.owner, x.pid).filter(s => s.day >= todayKey());
      if (shs.length) h += '<div class="pv-mu" style="font-weight:700;margin:4px 2px 6px">ימי צילום קרובים</div>' + shs.map(s => sheetCard(s)).join('');
      if (!reps.length) h += '<div class="pv-mu">עוד לא שלחתם ימים להפקה הזו. פותחים יום ביומן ולוחצים "שליחת סיכום היום למפיק".</div>';
      reps.forEach(r => { h += repCard(r, repState(r, okFor(r)), okFor(r), false); });
      h += '</div>';
    });
    if (list.length > 1) h += '<div class="pv-empty" id="pvNoHitC" hidden>לא נמצאה הפקה כזו.</div>';
    return h;
  }

  function repCard(r, s, ok, asProducer) {
    if (r._locked) return '<div class="pv-rep"><div class="who">' + esc(asProducer ? crewName(r.crew) : dayLabel(r.day).wd + ' ' + dayLabel(r.day).greg) + '</div><div class="pv-mu">🔒 הסיכום הזה לא נפתח במכשיר הזה (נוצר במפתח אחר).</div></div>';
    const d = dayLabel(r.day), id = (asProducer ? 'P' : 'C') + r.crew + r.pid + r.day, open = !!P.open[id];
    const who = asProducer ? esc(r.crewName || crewName(r.crew)) : esc(d.wd + ' ' + d.greg);
    const sub = asProducer ? [r.role, d.wd + ' ' + d.greg + (d.heb ? ' · ' + d.heb : '')] : [r.role, d.heb];
    let h = '<div class="pv-rep ' + s + '"><button class="top" data-pv="open" data-id="' + esc(id) + '" aria-expanded="' + open + '"><div><div class="who">' + who + '</div><div class="pv-mu">' + esc(sub.filter(Boolean).join(' · ')) + '</div>' +
      '<div class="pv-mu">' + (r.cancelled ? 'יום שבוטל' : esc([r.start && r.end ? r.start + '–' + r.end : '', r.mins ? fmtH(r.mins) : '', r.client || r.project, r.place].filter(Boolean).join(' · '))) + '</div></div>' +
      '<div style="text-align:left"><div class="amt">' + money(r.total) + '</div><span class="pv-pill ' + s + '">' + STATE_TXT[s] + '</span></div></button>';
    if (r.files && r.files.length) h += '<div class="pv-files">' + r.files.map(f => '<a href="' + esc(/^https?:\/\//.test(f.u) ? f.u : '#') + '" target="_blank" rel="noopener" data-fseen="' + esc(r.crew + '|' + r.pid + '|' + r.day + '|' + (r.fh || '')) + '">📁 ' + esc(f.t || 'קבצים') + filesN(f.n) + '<span>פתיחה ←</span></a>').join('') + '</div>';
    if (ok && ok.note && (s === 'fix' || s === 'ok')) h += '<div class="pv-note' + (s === 'fix' ? ' fix' : '') + '"><b>' + (asProducer ? 'כתבת:' : 'המפיק:') + '</b> ' + esc(ok.note) + '</div>';
    if (asProducer && ok && ok.ver !== r.ver) h += '<div class="pv-note">איש הצוות עדכן את היום אחרי ההחלטה הקודמת שלך.</div>';
    if (open) {
      h += '<div class="pv-lines">' + (r.lines || []).map(l => '<div><span>' + esc(l[0]) + '</span><b>' + money(l[1]) + '</b></div>').join('') +
        '<div class="sum"><span>סה״כ לפני מע״מ</span><b>' + money(r.total) + '</b></div></div>';
      if (r.travel) h += '<div class="pv-mu" style="margin-top:4px">נסיעה הלוך וחזור: ' + fmtH(r.travel) + '</div>';
      if (r.note) h += '<div class="pv-note"><b>הערה:</b> ' + esc(r.note) + '</div>';
      if (r.sentAt) h += '<div class="pv-mu" style="margin-top:4px">נשלח ' + new Date(r.sentAt).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) + '</div>';
    }
    if (asProducer) {
      const key = r.crew + '|' + r.pid + '|' + r.day;
      if (P.fixFor === key) {
        h += '<label style="margin-top:10px">מה צריך לתקן?<textarea id="pvFixNote" placeholder="למשל: הסיום היה ב־19:30 ולא ב־20:15"></textarea></label><div class="pv-act"><button class="pv-btn fix" data-pv="fixSend" data-k="' + esc(key) + '">החזרה לתיקון</button><button class="pv-btn ghost" data-pv="fixCancel">ביטול</button></div>';
      } else if (s === 'wait') {
        h += '<div class="pv-act"><button class="pv-btn ok" data-pv="approve" data-k="' + esc(key) + '">אישור</button><button class="pv-btn fix" data-pv="fix" data-k="' + esc(key) + '">החזרה לתיקון</button></div>';
      } else {
        h += '<div class="pv-act"><button class="pv-btn ghost" data-pv="undo" data-k="' + esc(key) + '">ביטול ההחלטה</button></div>';
      }
    }
    return h + '</div>';
  }
  function crewName(cid) { if (isManual(cid)) { const c = P.cards[cid]; return (c && c.name) || 'ספק'; } const c = P.crew[cid]; return (c && c.name) || 'איש צוות'; }

  /* producer: shared helpers for the home and the production screens */
  const pOk = r => P.myOks[okId(r.crew, r.pid, r.day)] || null;
  const pSt = r => { const o = pOk(r); return o && o.ver === r.ver ? (o.status === 'ok' ? 'ok' : 'fix') : 'wait'; };
  function fSeen() { try { return JSON.parse(localStorage.getItem('filesSeen') || '{}'); } catch (e) { return {}; } }
  function homeFiles() {
    const seen = fSeen(), lim = Date.now() - 30 * 864e5;
    const list = allMyReps().filter(r => r.files && r.files.length && (r.fAt || 0) > lim && !seen[r.crew + '|' + r.pid + '|' + r.day + '|' + (r.fh || '')]).sort((a, b) => (b.fAt || 0) - (a.fAt || 0));
    if (!list.length) return '';
    return '<div class="pv-card" style="border-color:#2F80ED55"><h3 style="margin-bottom:6px">📁 קבצים חדשים מהצוות</h3>' + list.slice(0, 8).map(r => {
      const p = P.pr && P.pr.prods && P.pr.prods[r.pid], d = dayLabel(r.day);
      return '<div class="pv-mu" style="margin-top:8px">' + esc((r.crewName || crewName(r.crew)) + ' · ' + (p ? p.name : '') + ' · ' + d.wd + ' ' + d.greg) + '</div><div class="pv-files">' + r.files.map(f => '<a href="' + esc(/^https?:\/\//.test(f.u) ? f.u : '#') + '" target="_blank" rel="noopener" data-fseen="' + esc(r.crew + '|' + r.pid + '|' + r.day + '|' + (r.fh || '')) + '">📁 ' + esc(f.t || 'קבצים') + filesN(f.n) + '<span>פתיחה ←</span></a>').join('') + '</div>';
    }).join('') + '</div>';
  }
  document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[data-fseen]'); if (!a) return; const m = fSeen(); m[a.dataset.fseen] = Date.now(); try { localStorage.setItem('filesSeen', JSON.stringify(m)); } catch (x) { } setTimeout(soon, 400); }, true);
  function allMyReps() { const out = []; Object.keys(P.crewReps).forEach(cid => Object.values(P.crewReps[cid] || {}).forEach(r => { if (r.owner === P.me) out.push(r); })); return out; }
  function prodStats() {
    const st = {};
    allMyReps().forEach(r => { const x = st[r.pid] = st[r.pid] || { wN: 0, wS: 0, last: 0, n: 0 }; x.n++; x.last = Math.max(x.last, r.sentAt || 0); if (pSt(r) === 'wait' && !r._locked) { x.wN++; x.wS += r.total || 0; } });
    Object.values(P.crew).forEach(c => (c.list || []).forEach(l => { if (l.owner === P.me) { const x = st[l.pid] = st[l.pid] || { wN: 0, wS: 0, last: 0, n: 0 }; x.crew = (x.crew || 0) + 1; x.last = Math.max(x.last, l.at || 0); } }));
    return st;
  }
  const ago = t => { if (!t) return ''; const d = Math.floor((Date.now() - t) / 864e5); return d <= 0 ? 'פעילות היום' : d === 1 ? 'פעילות אתמול' : 'פעילות לפני ' + d + ' ימים'; };

  function prodView() {
    if (P.supEdit && P.supMode === 'manual' && P.supDraft) return supEditor();
    const all = Object.entries((P.pr && P.pr.prods) || {}).filter(([, p]) => p);
    let h = '';
    if (!all.length || P.creating) {
      if (!all.length) h += '<div class="pv-hero"><span class="pv-tag" style="background:rgba(255,255,255,.2);color:#fff">מפיק</span><h2>כל ימי הצוות במקום אחד, לאישור בלחיצה</h2><p>פותחים הפקה, שולחים לצוות את הקוד, ומקבלים מכל אחד את סיכום היום: שעות, נוספות, נסיעות וסכום לפי אקט. מאשרים, או מחזירים לתיקון עם הערה.</p></div>';
      h += '<div class="pv-card"><h3>הפקה חדשה</h3>' +
        (P.pr && P.pr.name ? '' : '<label>השם שלך (יופיע לצוות)<input id="pvMe" value="' + esc(P.profName || '') + '" autocomplete="name"></label>') +
        '<label>שם ההפקה<input id="pvPName" placeholder="למשל: סדרה ״הבית״ עונה 2"></label>' +
        '<label>חברת ההפקה (לא חובה)<input id="pvPCo" placeholder="למשל: הפקות הגליל"></label>' +
        '<div class="pv-act"><button class="pv-btn pri" data-pv="create"' + (P.busy ? ' disabled' : '') + '>פתיחת ההפקה וקבלת קוד</button>' + (all.length ? '<button class="pv-btn ghost" data-pv="createCancel">ביטול</button>' : '') + '</div><div class="pv-err">' + esc(P.msg) + '</div></div>';
      return h;
    }
    return P.sel && all.some(([id]) => id === P.sel) ? prodDetail() : prodHome(all);
  }

  function prodQ(id, p) {
    const crew = Object.values(P.crew).filter(c => (c.list || []).some(x => x.owner === P.me && x.pid === id)).map(c => c.name || '');
    return [p.name, p.company || '', p.code || ''].concat(crew).join(' ').toLowerCase();
  }
  function prodHome(all) {
    const st = prodStats();
    const active = all.filter(([, p]) => !p.archived), closed = all.filter(([, p]) => p.archived);
    const score = ([id, p]) => { const x = st[id] || {}; return [x.wN ? 1 : 0, x.last || p.at || 0]; };
    active.sort((a, b) => { const A = score(a), B = score(b); return B[0] - A[0] || B[1] - A[1]; });
    closed.sort((a, b) => ((st[b[0]] || {}).last || b[1].at || 0) - ((st[a[0]] || {}).last || a[1].at || 0));
    const totW = active.reduce((n, [id]) => n + ((st[id] || {}).wN || 0), 0), totS = active.reduce((n, [id]) => n + ((st[id] || {}).wS || 0), 0);
    const nSup = Object.keys(P.crew).length;
    let h = '<div class="pv-seg dl-main" role="group" aria-label="אזור"><button data-sd="home" data-v="prods" aria-pressed="' + (P.home !== 'sups') + '">הפקות</button><button data-sd="home" data-v="sups" aria-pressed="' + (P.home === 'sups') + '">ספקים' + (nSup ? ' (' + nSup + ')' : '') + '</button></div>';
    if (P.home === 'sups') return h + supDir();
    h += '<div class="pv-row" style="margin-bottom:10px"><h2>ההפקות שלי</h2><button class="pv-btn pri" data-pv="new">+ הפקה חדשה</button></div>';
    if (all.length > 1) h += '<input id="pvSearch" type="search" placeholder="🔍 חיפוש הפקה, חברה או איש צוות" autocomplete="off" style="margin-bottom:12px" value="' + esc(P.q || '') + '">';
    h += homeTodo() + homeDocAlerts() + homeFiles();
    if (!safeLogo(P.pr && P.pr.logo)) h += '<div class="pv-card sp-cta pv-row"><div><h3>הלוגו שלכם באפליקציה</h3><div class="pv-mu">הלוגו יופיע אצלכם למעלה, ואצל כל ספק שמצטרף להפקה שלכם.</div></div><label class="pv-btn pri" style="margin:0;flex:none">העלאת לוגו<input type="file" accept="image/*" data-logo="all" hidden></label></div>';
    // inbox across all productions
    h += '<div class="pv-hero" style="padding:16px 18px"><div class="pv-row"><div><p>ממתין לאישור בכל ההפקות</p><h2>' + (totW ? money(totS) : 'הכל מטופל ✓') + '</h2></div>' + (totW ? '<b style="font-size:28px;font-family:var(--font-display,Rubik,sans-serif)">' + totW + '<span style="font-size:14px;font-weight:600"> ימים</span></b>' : '') + '</div></div>';
    if (totW) {
      active.forEach(([id, p]) => {
        const reps = allMyReps().filter(r => r.pid === id && pSt(r) === 'wait' && !r._locked).sort((a, b) => a.day.localeCompare(b.day));
        if (!reps.length) return;
        const open = P.inboxOpen[id] !== false;
        h += '<div class="pv-card pv-ibox" data-q="' + esc(prodQ(id, p)) + '"><div class="pv-row"><button class="pv-btn ghost" style="padding:4px 0;color:var(--ink);text-align:start" data-pv="inboxToggle" data-id="' + esc(id) + '" aria-expanded="' + open + '"><b>' + esc(p.name) + '</b> <span class="pv-mu">· ' + reps.length + ' ימים · ' + money(reps.reduce((n, r) => n + (r.total || 0), 0)) + ' ' + (open ? '▾' : '◂') + '</span></button>' +
          '<button class="pv-btn ok" data-pv="approveAll" data-p="' + esc(id) + '">אישור הכל</button></div>';
        if (open) reps.forEach(r => { h += repCard(r, 'wait', pOk(r), true); });
        h += '<button class="pv-btn ghost" data-pv="sel" data-id="' + esc(id) + '">לכל ההפקה ←</button></div>';
      });
    }
    // list of productions
    h += '<div class="pv-row" style="margin:18px 2px 8px"><h3>כל ההפקות</h3><span class="pv-mu">' + active.length + ' פעילות</span></div>';
    const row = ([id, p]) => { const x = st[id] || {};
      return '<button class="pv-prow" data-pv="sel" data-id="' + esc(id) + '" data-q="' + esc(prodQ(id, p)) + '"><div><b>' + esc(p.name) + '</b><div class="pv-mu">' + esc([p.company, (x.crew || 0) + ' בצוות', ago(x.last || p.at)].filter(Boolean).join(' · ')) + '</div></div>' +
        (x.wN ? '<div class="pv-pw"><b>' + money(x.wS) + '</b><span class="pv-pill wait">' + x.wN + ' ממתינים</span></div>' : '<span class="pv-mu">‹</span>') + '</button>'; };
    h += '<div class="pv-plist" id="pvActive">' + (active.length ? active.map(row).join('') : '<div class="pv-empty">אין הפקות פעילות.</div>') + '</div>';
    if (closed.length) {
      h += '<button class="pv-btn ghost" style="width:100%;margin-top:8px" data-pv="showClosed">' + (P.showClosed ? 'הסתרת ההפקות הסגורות ▴' : 'הפקות סגורות (' + closed.length + ') ▾') + '</button>';
      if (P.showClosed) h += '<div class="pv-plist closed" id="pvClosed">' + closed.map(row).join('') + '</div>';
    }
    h += '<div class="pv-empty" id="pvNoHit" hidden>לא נמצאה הפקה בשם הזה.</div>';
    if (safeLogo(P.pr && P.pr.logo)) h += '<div class="pv-card pv-row" style="margin-top:14px"><div class="sp-brand">' + logoImg(P.pr.logo) + '<div><b>הלוגו שלכם</b><div class="pv-mu">מוצג לכל הספקים בהפקות שלכם</div></div></div><div class="pv-act" style="margin:0"><label class="pv-btn" style="margin:0">החלפה<input type="file" accept="image/*" data-logo="all" hidden></label><button class="pv-btn ghost" data-logorm="all">הסרה</button></div></div>';
    return h;
  }

  function prodDetail() {
    if (P.draft && P.draft.pid === P.sel) return planEditor();
    let h = '<button class="pv-btn ghost" style="padding-inline:0;margin-bottom:4px" data-pv="home">→ כל ההפקות</button>';
    const p = P.pr.prods[P.sel];
    const reps = [];
    Object.keys(P.crewReps).forEach(cid => Object.values(P.crewReps[cid] || {}).forEach(r => { if (r.pid === P.sel && r.owner === P.me) reps.push(r); }));
    const okOf = r => P.myOks[okId(r.crew, r.pid, r.day)] || null;
    const stOf = r => { const o = okOf(r); return o && o.ver === r.ver ? (o.status === 'ok' ? 'ok' : 'fix') : 'wait'; };
    let wN = 0, wS = 0, oS = 0, oN = 0; const crewSet = new Set();
    reps.forEach(r => { crewSet.add(r.crew); const s = stOf(r); if (s === 'wait') { wN++; wS += r.total; } else if (s === 'ok') { oN++; oS += r.total; } });
    const joined = Object.values(P.crew).filter(c => (c.list || []).some(x => x.owner === P.me && x.pid === P.sel)).length;
    const share = joinMsg('הצטרפו להפקה "' + p.name + '" באפליקציית על הסט.', 'קוד ההפקה', p.code);
    if (p.archived) h += '<div class="pv-card pv-row"><div><b>ההפקה סגורה</b><div class="pv-mu">הצוות לא יכול להצטרף או לשלוח ימים חדשים.</div></div><button class="pv-btn" data-pv="reopen">פתיחה מחדש</button></div>';
    const pl = logoOf(P.me, P.sel);
    h += '<div class="pv-hero"><div class="pv-row"><div><h2>' + esc(p.name) + '</h2><p>' + esc(p.company || '') + '</p></div>' + (pl ? logoImg(pl, 'big') : '') + '</div>' + (p.archived ? '</div>' : '') + (p.archived ? '' :
      '<div class="pv-code"><span>קוד לצוות</span><b>' + esc(p.code) + '</b>' + rotBtn(P.sel) + '<button class="pv-w" data-pv="copy" data-t="' + esc(p.code) + '" data-m="הקוד הועתק">העתקת הקוד</button><button class="pv-w" data-pv="copy" data-t="' + esc(share) + '" data-m="ההודעה הועתקה">העתקת הודעה</button><a href="https://wa.me/?text=' + encodeURIComponent(share) + '" target="_blank" rel="noopener">וואטסאפ</a></div></div>');
    h += '<div class="sp-plogo">' + (safeLogo(p.logo) ? '<span class="pv-mu">לוגו מיוחד להפקה הזו</span><label class="pv-btn ghost" style="margin:0">החלפה<input type="file" accept="image/*" data-logo="' + esc(P.sel) + '" hidden></label><button class="pv-btn ghost" data-logorm="' + esc(P.sel) + '">חזרה ללוגו הכללי</button>'
      : '<label class="pv-btn ghost" style="margin:0">' + (pl ? 'לוגו אחר להפקה הזו' : '+ לוגו להפקה') + '<input type="file" accept="image/*" data-logo="' + esc(P.sel) + '" hidden></label>') + '</div>';
    h += mainSeg();
    if (P.side !== 'crew') return h + sideView();
    h += '<div class="pv-tiles"><div class="pv-tile wait"><small>ממתין לאישור</small><b>' + money(wS) + '</b><i>' + wN + ' ימים</i></div><div class="pv-tile ok"><small>אושר</small><b>' + money(oS) + '</b><i>' + oN + ' ימים</i></div><div class="pv-tile"><small>אנשי צוות</small><b>' + joined + '</b><i>הצטרפו</i></div></div>';
    const F = P.filter;
    h += '<div class="pv-seg" role="group" aria-label="סינון"><button data-pv="filter" data-v="plan" aria-pressed="' + (F === 'plan') + '">תכנון</button><button data-pv="filter" data-v="wait" aria-pressed="' + (F === 'wait') + '">ממתינים' + (wN ? ' (' + wN + ')' : '') + '</button><button data-pv="filter" data-v="all" aria-pressed="' + (F === 'all') + '">ימים</button><button data-pv="filter" data-v="crew" aria-pressed="' + (F === 'crew') + '">צוות</button><button data-pv="filter" data-v="cost" aria-pressed="' + (F === 'cost') + '">עלות</button></div>';
    if (F === 'plan') return h + planList();
    if (F === 'cost') return h + budgetCard(P.sel) + costView(reps, stOf);
    if (F === 'crew') {
      const by = {};
      reps.forEach(r => { const b = by[r.crew] = by[r.crew] || { n: 0, mins: 0, ok: 0, wait: 0, name: r.crewName || crewName(r.crew), role: r.role }; b.n++; b.mins += r.mins || 0; if (stOf(r) === 'ok') b.ok += r.total; else b.wait += r.total; });
      Object.values(P.crew).forEach(c => { if ((c.list || []).some(x => x.owner === P.me && x.pid === P.sel) && !by[c.id]) by[c.id] = { n: 0, mins: 0, ok: 0, wait: 0, name: c.name || 'איש צוות', role: '' }; });
      const rows = Object.values(by).sort((a, b) => (b.ok + b.wait) - (a.ok + a.wait));
      if (!rows.length) return h + '<div class="pv-card pv-empty">עוד אף אחד לא הצטרף. שלחו לצוות את הקוד. כל מי שמצטרף שולח לכם אוטומטית את כרטיס הספק שלו.</div>';
      h += '<div class="pv-card"><div class="pv-crew"><span class="pv-mu" style="text-align:start">איש צוות</span><span class="pv-mu">אושר</span><span class="pv-mu">ממתין</span>' +
        rows.map(b => '<div><b>' + esc(b.name) + '</b><div class="pv-mu">' + esc([b.role, b.n + ' ימים', b.mins ? fmtH(b.mins) : ''].filter(Boolean).join(' · ')) + '</div></div><span>' + money(b.ok) + '</span><span>' + money(b.wait) + '</span>').join('') + '</div></div>';
      h += '<button class="pv-btn" style="width:100%" data-pv="copySum">העתקת סיכום ההפקה</button>';
      return h + cardsSection(P.sel);
    }
    const shown = reps.filter(r => F === 'all' || stOf(r) === 'wait').sort((a, b) => F === 'wait' ? a.day.localeCompare(b.day) : b.day.localeCompare(a.day));
    if (!shown.length) h += '<div class="pv-card pv-empty">' + (F === 'wait' ? (reps.length ? 'אין ימים שממתינים לאישור. הכל מטופל.' : (p.archived ? 'לא נשלחו ימים להפקה הזו.' : joined ? 'עוד לא נשלחו ימים. הם יופיעו כאן ברגע שאיש צוות ישלח.' : 'עוד אף אחד לא הצטרף. שלחו לצוות את הקוד שלמעלה.')) : 'עוד לא נשלחו ימים.') + '</div>';
    let lastDay = '';
    shown.forEach(r => {
      if (r.day !== lastDay) { const d = dayLabel(r.day); h += '<div class="pv-mu" style="font-weight:700;margin:12px 4px 6px">' + esc(d.wd + ' ' + d.greg + (d.heb ? ' · ' + d.heb : '')) + '</div>'; lastDay = r.day; }
      h += repCard(r, stOf(r), okOf(r), true);
    });
    if (F === 'wait' && wN > 1) h += '<button class="pv-btn ok" style="width:100%;margin-top:6px" data-pv="approveAll" data-p="' + esc(P.sel) + '">אישור כל ' + wN + ' הימים שממתינים</button>';
    if (!p.archived) h += '<div style="margin-top:14px"><button class="pv-btn ghost" data-pv="archive">סגירת ההפקה (סיום צילומים)</button></div>';
    return h;
  }
  const CATS = [
    ['base', 'ימי עבודה', '#8C96A8'], ['ot', 'שעות נוספות', ACC], ['night', 'תוספת לילה', '#5B53D6'], ['meal', 'ארוחות ומנוחה', '#E9A23B'],
    ['travel', 'נסיעות', '#169C9C'], ['equip', 'ציוד', '#6B7A90'], ['other', 'אחר', '#A0A7B4'], ['cancel', 'דמי ביטול', '#CF2F57']];
  const CAT = Object.fromEntries(CATS.map(c => [c[0], c]));
  function catOf(l) {
    if (l[2] && CAT[l[2]]) return l[2]; const t = String(l[0]);
    if (/ביטול/.test(t)) return 'cancel'; if (/יום עבודה/.test(t)) return 'base'; if (/לילה/.test(t)) return 'night';
    if (/ארוח|מנוחה/.test(t)) return 'meal'; if (/נסיע|ק״מ|אגרה|חניה/.test(t)) return 'travel'; if (/ציוד/.test(t)) return 'equip';
    if (/שעה|נוספות|מעבר ל/.test(t)) return 'ot'; return 'other';
  }
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  function costView(reps, stOf) {
    const use = reps.filter(r => !r._locked && stOf(r) !== 'fix');
    const fixN = reps.filter(r => !r._locked && stOf(r) === 'fix').length;
    const waitS = use.filter(r => stOf(r) === 'wait').reduce((n, r) => n + (r.total || 0), 0);
    if (!use.length) return '<div class="pv-card pv-empty">עוד אין ימים לחשב מהם עלות. ברגע שהצוות ישלח ימים, תראו כאן כמה ההפקה עולה ולאן הכסף הולך.</div>';
    const by = {}, days = {};
    let total = 0;
    use.forEach(r => {
      total += r.total || 0;
      const d = days[r.day] = days[r.day] || { total: 0, extra: 0, crew: {}, n: 0 }; d.total += r.total || 0; d.n++;
      const dc = d.crew[r.crew] = d.crew[r.crew] || { name: r.crewName || crewName(r.crew), role: r.role, total: 0, extra: 0, end: r.end, start: r.start };
      dc.total += r.total || 0;
      (r.lines || []).forEach(l => { const c = catOf(l); const x = by[c] = by[c] || { sum: 0, items: [] }; x.sum += l[1]; x.items.push({ r, l });
        if (c !== 'base' && c !== 'cancel') { d.extra += l[1]; dc.extra += l[1]; } });
    });
    const extra = total - ((by.base || {}).sum || 0) - ((by.cancel || {}).sum || 0);
    let h = '<div class="pv-card"><div class="pv-mu">עלות הצוות בהפקה</div><div class="pv-big">' + money(total) + '</div>' +
      '<div class="pv-mu">' + use.length + ' ימי עבודה של אנשי צוות · ' + Object.keys(days).length + ' ימי צילום' + (waitS ? ' · מתוכם ' + money(waitS) + ' עוד ממתינים לאישור' : '') + '</div>' +
      '<div class="pv-xtra"><b>' + money(extra) + '</b> תוספות מעבר לימי העבודה · <b>' + pct(extra, total) + '%</b> מהעלות</div>';
    // stacked bar
    h += '<div class="pv-stack" aria-hidden="true">' + CATS.filter(c => by[c[0]] && by[c[0]].sum > 0).map(c => '<i style="width:' + (by[c[0]].sum / total * 100).toFixed(2) + '%;background:' + c[2] + '"></i>').join('') + '</div>';
    h += '<div class="pv-cats">' + CATS.filter(c => by[c[0]] && by[c[0]].sum).map(c => {
      const x = by[c[0]], open = P.costCat === c[0];
      let r = '<button class="pv-cat" data-pv="costCat" data-c="' + c[0] + '" aria-expanded="' + open + '"><span class="dot" style="background:' + c[2] + '"></span><span class="nm">' + c[1] + '</span><span class="pc">' + pct(x.sum, total) + '%</span><b>' + money(x.sum) + '</b></button>';
      if (open) {
        const grp = {}; x.items.forEach(({ r: rr, l }) => { const g = grp[rr.day + '|' + rr.crew] = grp[rr.day + '|' + rr.crew] || { r: rr, sum: 0, parts: [] }; g.sum += l[1]; g.parts.push(l[0]); });
        r += '<div class="pv-catd">' + Object.values(grp).sort((a, b) => b.sum - a.sum).map(g => { const d = dayLabel(g.r.day);
          return '<div><span><b>' + esc(g.r.crewName || crewName(g.r.crew)) + '</b> · ' + esc(d.wd + ' ' + d.greg) + '<br><small>' + esc(c[0] === 'base' ? (g.r.role || '') : g.parts.join(', ')) + (g.r.end ? ' · סיום ' + esc(g.r.end) : '') + '</small></span><b>' + money(g.sum) + '</b></div>'; }).join('') + '</div>';
      }
      return r;
    }).join('') + '</div></div>';
    if (fixN) h += '<div class="pv-mu" style="margin:-4px 4px 10px">' + fixN + ' ימים שהחזרת לתיקון לא נכללים בחישוב עד שיישלחו מחדש.</div>';
    // per shoot day
    const dl = Object.entries(days).sort((a, b) => a[0].localeCompare(b[0]));
    const max = Math.max(...dl.map(([, d]) => d.total)) || 1;
    const avgX = extra / (dl.length || 1);
    h += '<div class="pv-card"><h3 style="margin-bottom:4px">עלות לכל יום צילום</h3><div class="pv-mu" style="margin-bottom:8px">הכתום הוא התוספות. יום שהתוספות בו גבוהות במיוחד מסומן.</div>';
    dl.forEach(([k, d]) => {
      const lb = dayLabel(k), open = P.costDay === k, hot = dl.length > 1 && d.extra > avgX * 1.4 && pct(d.extra, d.total) >= 15;
      h += '<button class="pv-day" data-pv="costDay" data-d="' + esc(k) + '" aria-expanded="' + open + '"><div class="pv-row"><span><b>' + esc(lb.wd + ' ' + lb.greg) + '</b> <span class="pv-mu">' + esc(lb.heb) + ' · ' + d.n + ' בצוות</span>' + (hot ? ' <span class="pv-pill fix">תוספות גבוהות</span>' : '') + '</span><b>' + money(d.total) + '</b></div>' +
        '<div class="pv-dbar"><i style="width:' + ((d.total - d.extra) / max * 100).toFixed(2) + '%"></i><i class="x" style="width:' + (d.extra / max * 100).toFixed(2) + '%"></i></div>' +
        (d.extra ? '<div class="pv-mu">תוספות ' + money(d.extra) + ' (' + pct(d.extra, d.total) + '%)</div>' : '') + '</button>';
      if (open) h += '<div class="pv-catd" style="margin:0 0 10px">' + Object.values(d.crew).sort((a, b) => b.total - a.total).map(c => '<div><span><b>' + esc(c.name) + '</b>' + (c.role ? ' · ' + esc(c.role) : '') + '<br><small>' + esc(c.start && c.end ? c.start + '–' + c.end : '') + (c.extra ? ' · תוספות ' + money(c.extra) : '') + '</small></span><b>' + money(c.total) + '</b></div>').join('') + '</div>';
    });
    h += '</div><div class="pv-mu" style="margin:0 4px">הסכומים לפני מע״מ, לפי מה שאנשי הצוות שלחו ואושר או ממתין לאישור.</div>';
    return h;
  }
  function findRep(key) {
    const [crew, pid, day] = key.split('|');
    const m = P.crewReps[crew] || {}; return Object.values(m).find(r => r.pid === pid && r.day === day) || null;
  }

  document.addEventListener('click', async e => {
    const H = host(); if (!H) return;
    const b = e.target.closest && e.target.closest('[data-pv]'); if (!b || !H.contains(b)) return;
    const a = b.dataset.pv; P.msg = '';
    const run = async (fn, okMsg) => { if (P.busy) return; P.busy = true; render(); try { await fn(); if (okMsg) mainToast(okMsg); } catch (err) { P.msg = err && err.message && /[א-ת]/.test(err.message) ? err.message : 'לא הצלחנו לשמור. בדקו חיבור ונסו שוב.'; } P.busy = false; render(); };
    switch (a) {
      case 'tab': P.tab = b.dataset.v; P.fixFor = null; P.creating = false; render(); break;
      case 'open': P.open[b.dataset.id] = !P.open[b.dataset.id]; render(); break;
      case 'join': {
        const name = $('pvName').value.trim(), code = $('pvCode').value;
        if (!name) { P.msg = 'כתבו את השם שהמפיק יראה'; render(); break; }
        await run(async () => { const hit = await joinByCode(code, name); mainToast('הבקשה נשלחה ל' + hit.p.name + '. ממתין לאישור המפיק'); }); break;
      }
      case 'leave': await run(() => leaveProd(b.dataset.o, b.dataset.p), 'יצאת מההפקה'); break;
      case 'new': P.creating = true; render(); break;
      case 'createCancel': P.creating = false; render(); break;
      case 'create': {
        const name = $('pvPName').value.trim(), co = $('pvPCo').value.trim(), me = $('pvMe') ? $('pvMe').value.trim() : '';
        if (!name) { P.msg = 'כתבו שם להפקה'; render(); break; }
        if ($('pvMe') && !me) { P.msg = 'כתבו את השם שלך'; render(); break; }
        const pid = 'p' + Date.now().toString(36);
        await run(async () => { await savePr(n => { if (me) n.name = me; n.prods[pid] = { name, company: co, code: newCode(), at: Date.now() }; }); P.sel = pid; P.creating = false; P.filter = 'wait'; }, 'ההפקה נפתחה');
        break;
      }
      case 'sel': P.sel = b.dataset.id; P.fixFor = null; P.filter = 'wait'; P.side = 'sum'; P.editTask = null; render(); window.scrollTo(0, 0); break;
      case 'home': P.sel = null; P.fixFor = null; render(); window.scrollTo(0, 0); break;
      case 'inboxToggle': P.inboxOpen[b.dataset.id] = P.inboxOpen[b.dataset.id] === false; render(); break;
      case 'showClosed': P.showClosed = !P.showClosed; render(); break;
      case 'reopen': { const id = P.sel; await run(() => savePr(n => { if (n.prods[id]) n.prods[id].archived = false; }), 'ההפקה נפתחה מחדש'); break; }
      case 'filter': P.filter = b.dataset.v; render(); break;
      case 'costCat': P.costCat = P.costCat === b.dataset.c ? null : b.dataset.c; render(); break;
      case 'costDay': P.costDay = P.costDay === b.dataset.d ? null : b.dataset.d; render(); break;
      case 'approve': { const r = findRep(b.dataset.k); if (r) await run(() => decide(r, 'ok', ''), 'אושר ✓'); break; }
      case 'approveAll': {
        const okOf = r => P.myOks[okId(r.crew, r.pid, r.day)];
        const list = []; Object.values(P.crewReps).forEach(m => Object.values(m).forEach(r => { const o = okOf(r); if (r.pid === (b.dataset.p || P.sel) && !r._locked && !(o && o.ver === r.ver)) list.push(r); }));
        await run(async () => { for (const r of list) await decide(r, 'ok', ''); }, 'אושרו ' + list.length + ' ימים'); break;
      }
      case 'fix': P.fixFor = b.dataset.k; render(); setTimeout(() => { const t = $('pvFixNote'); if (t) t.focus(); }, 30); break;
      case 'fixCancel': P.fixFor = null; render(); break;
      case 'fixSend': {
        const note = ($('pvFixNote') || {}).value || ''; if (!note.trim()) { const t = $('pvFixNote'); if (t) t.placeholder = 'כתבו בקצרה מה לתקן'; t && t.focus(); break; }
        const r = findRep(b.dataset.k); P.fixFor = null; if (r) await run(() => decide(r, 'fix', note.trim()), 'הוחזר לתיקון'); break;
      }
      case 'undo': { const r = findRep(b.dataset.k); if (r) await run(() => undecide(r)); break; }
      case 'archive': {
        if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'לחצו שוב לסגירה. הצוות לא יוכל להצטרף או לשלוח'; break; }
        const id = P.sel; await run(() => savePr(n => { if (n.prods[id]) n.prods[id].archived = true; }), 'ההפקה נסגרה ועברה להפקות הסגורות'); P.sel = null; render(); break;
      }
      case 'copy': try { await navigator.clipboard.writeText(b.dataset.t); mainToast(b.dataset.m || 'הועתק'); } catch (x) { mainToast('ההעתקה לא הצליחה'); } break;
      case 'copySum': {
        const p = P.pr.prods[P.sel]; const lines = ['סיכום הפקה: ' + p.name];
        const by = {}; Object.values(P.crewReps).forEach(m => Object.values(m).forEach(r => { if (r.pid !== P.sel) return; const o = P.myOks[okId(r.crew, r.pid, r.day)]; const ok = o && o.ver === r.ver && o.status === 'ok'; const x = by[r.crew] = by[r.crew] || { name: r.crewName || crewName(r.crew), ok: 0, wait: 0, n: 0 }; x.n++; if (ok) x.ok += r.total; else x.wait += r.total; }));
        Object.values(by).forEach(x => lines.push(x.name + ': ' + x.n + ' ימים · אושר ' + money(x.ok) + (x.wait ? ' · ממתין ' + money(x.wait) : '')));
        try { await navigator.clipboard.writeText(lines.join('\n')); mainToast('הסיכום הועתק'); } catch (x) { mainToast('ההעתקה לא הצליחה'); }
        break;
      }
    }
  });
  function applySearch() {
    const q = (P.q || '').trim().toLowerCase();
    if ($('pvSearch')) {
      let hits = 0;
      document.querySelectorAll('#prodHost .pv-prow, #prodHost .pv-ibox').forEach(r => { const on = !q || (r.dataset.q || '').includes(q); r.hidden = !on; if (on && r.classList.contains('pv-prow')) hits++; });
      const nh = $('pvNoHit'); if (nh) nh.hidden = !q || hits > 0;
    }
    const qc = (P.qc || '').trim().toLowerCase();
    if ($('pvSearchC')) {
      let hits = 0;
      document.querySelectorAll('#prodHost .pv-cprod').forEach(r => { const on = !qc || (r.dataset.q || '').includes(qc); r.hidden = !on; if (on) hits++; });
      const nh = $('pvNoHitC'); if (nh) nh.hidden = !qc || hits > 0;
    }
  }
  document.addEventListener('input', e => {
    const t = e.target; if (!t) return;
    if (t.id === 'pvSearchC') { P.qc = t.value; applySearch(); return; }
    if (t.id !== 'pvSearch') return;
    P.q = t.value;
    if (P.q.trim() && !P.showClosed && !$('pvClosed') && document.querySelector('[data-pv="showClosed"]')) {
      P.showClosed = true; t.blur(); render(); const n = $('pvSearch'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
    }
    applySearch();
  });
  function mainToast(t) { const el = $('toastText'), box = $('toast'); if (!el || !box) return; el.textContent = t; box.hidden = false; clearTimeout(mainToast.t); mainToast.t = setTimeout(() => box.hidden = true, 2600); }

  /* ---------- shoot-day planning (producer) + call sheets (crew) ----------
     plan:  data/users/{me}/lists/plan/{pid__day}  — private to the producer, plain
     sheet: cs/{me}/r/{pid__day}  — the call sheet, no money, sealed to the production's crew + the producer */
  const PCATS = [
    ['cast', 'שחקנים וניצבים'], ['loc', 'לוקיישן'], ['art', 'ארט'], ['mua', 'איפור ותלבושות'], ['equip', 'השכרת ציוד'],
    ['food', 'אוכל וכיבוד'], ['travel', 'נסיעות והסעות'], ['lodge', 'לינה'], ['ins', 'ביטוח ורישיונות צילום'], ['misc', 'שונות']];
  const PCAT = Object.fromEntries(PCATS);
  const MODES = [['deal', 'תעריף יומי (שעות נוספות לפי אקט)'], ['flat', 'סכום סגור'], ['none', 'ללא עלות']];
  const PTYPES = [['docu', 'דוקו'], ['drama', 'דרמה וקולנוע'], ['ad', 'פרסומת / פרומו']];
  P.plans = {}; P.csMine = {}; P.csIn = {}; P.plan = null; P.draft = null; P.dirty = false; P.planMsg = '';
  const planPath = () => 'data/users/' + P.me + '/lists/plan';
  const csAad = (owner, d) => ['cs', owner, d.pid, d.day, d.ver].join('|');
  const nid = () => Math.random().toString(36).slice(2, 9);
  const toMin = t => { if (!/^\d{1,2}:\d{2}$/.test(t || '')) return null; const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const hhmm = m => { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  const planHours = d => { const a = toMin(d.call), b = toMin(d.wrap); if (a == null || b == null) return 0; let x = b - a; if (x <= 0) x += 1440; return Math.round(x / 15) / 4; };
  const num = v => { const n = Number(String(v == null ? '' : v).replace(/[,₪\s]/g, '')); return isFinite(n) ? n : 0; };
  const roleLabel = id => (window.ACT && ACT.ROLE[id]) ? ACT.ROLE[id].label : '';
  const crewOfProd = pid => Object.entries(P.crew).filter(([, c]) => (c.list || []).some(x => x.owner === P.me && x.pid === pid)).map(([id, c]) => ({ id, name: c.name || 'איש צוות', pub: c.pub }));

  function startPlanSubs() {
    sub('plans', () => P.db.collection(planPath()).onSnapshot(s => { const o = {}; docs(s).forEach(d => o[d.id] = d); P.plans = o; P.plansLive = !(s.metadata && s.metadata.fromCache); soon(); syncCsSoon(); }, () => { }));
    sub('csmine', () => P.db.collection('cs/' + P.me + '/r').onSnapshot(s => { const o = {}; docs(s).forEach(d => o[d.id] = d); P.csMine = o; syncCsSoon(); }, () => { }));
  }
  function watchCsOf(o) {
    let sq = 0;
    sub('cs:' + o, () => P.db.collection('cs/' + o + '/r').onSnapshot(async s => {
      const n = ++sq; const got = await openDocs(docs(s), d => csAad(o, d)); if (n !== sq) return;
      Object.keys(P.csIn).forEach(k => { if (k.startsWith(o + '|')) delete P.csIn[k]; });
      Object.entries(got).forEach(([id, d]) => { if (!d._locked) P.csIn[o + '|' + id] = Object.assign(d, { _o: o }); });
      soon();
    }, () => { }));
  }

  /* cost of one planned crew row */
  function rowCost(r, d) {
    const mode = r.mode === 'act' || !r.mode ? 'deal' : r.mode;
    if (mode === 'none') return { amt: 0 };
    if (mode === 'flat') return { amt: Math.round(num(r.rate)) };
    const rate = num(r.rate);
    if (!rate) return { amt: 0, warn: 'כתבו תעריף' };
    const hrs = num(r.hours) || planHours(d);
    const start = d.call && toMin(d.call) != null ? d.call : '08:00';
    if (!hrs) return { amt: Math.round(rate), rate };
    const end = hhmm(toMin(start) + Math.round(hrs * 60));
    let c = null; const ein = { dayRate: rate, ptype: d.ptype || 'docu', start, end, date: d.day, travel: 0 };
    try { c = window.__jApi ? window.__jApi.calcPay(ein) : estimatePay(ein); } catch (e) { }
    if (!c) return { amt: Math.round(rate), rate };
    const ot = (c.tiers || []).reduce((n, t) => n + (t.amt || 0), 0) + (c.night || 0);
    return { amt: Math.round(c.total), rate, extra: Math.round(ot), hrs };
  }
  function repsOfDay(pid, day) { const out = []; Object.values(P.crewReps).forEach(m => Object.values(m || {}).forEach(r => { if (r.owner === P.me && r.pid === pid && r.day === day && !r._locked) out.push(r); })); return out; }
  const repOk = r => { const o = P.myOks[okId(r.crew, r.pid, r.day)]; return !(o && o.ver === r.ver && o.status === 'fix'); };
  function planTotals(d) {
    const reps = repsOfDay(d.pid, d.day).filter(repOk);
    let plan = 0, act = 0, fore = 0; const used = new Set(); const rows = [];
    (d.crew || []).forEach(r => {
      const c = rowCost(r, d); plan += c.amt;
      const rep = r.uid ? reps.find(x => x.crew === r.uid) : null; if (rep) used.add(rep);
      const a = rep ? rep.total : null; if (a != null) act += a; fore += a != null ? a : c.amt;
      rows.push({ r, c, rep });
    });
    const extraReps = reps.filter(x => !used.has(x)); extraReps.forEach(x => { act += x.total; fore += x.total; });
    const cats = {};
    (d.items || []).forEach(it => {
      const p = Math.round(num(it.qty || 1) * num(it.price)); const a = it.act === '' || it.act == null ? null : Math.round(num(it.act));
      plan += p; if (a != null) act += a; fore += a != null ? a : p;
      const x = cats[it.cat] = cats[it.cat] || { plan: 0, fore: 0 }; x.plan += p; x.fore += a != null ? a : p;
    });
    const crewPlan = rows.reduce((n, x) => n + x.c.amt, 0), crewFore = rows.reduce((n, x) => n + (x.rep ? x.rep.total : x.c.amt), 0) + extraReps.reduce((n, x) => n + x.total, 0);
    return { plan, act, fore, rows, extraReps, cats, crewPlan, crewFore };
  }

  /* ---- list of shoot days inside a production ---- */
  function plansOf(pid) { return Object.values(P.plans).filter(d => d.pid === pid).sort((a, b) => a.day.localeCompare(b.day)); }
  function planList() {
    const list = plansOf(P.sel);
    let h = '<button class="pv-btn pri" style="width:100%;margin-bottom:12px" data-pl="new">+ יום צילום חדש</button>';
    if (!list.length) return h + '<div class="pv-card pv-empty">עוד אין ימי צילום מתוכננים. בונים יום מאפס: צוות, לוקיישן, ארט, אוכל, נסיעות, לינה וכל השאר, ושולחים לצוות דף יום.</div>';
    let P0 = 0, F0 = 0;
    const rows = list.map(d => {
      const t = planTotals(d), lb = dayLabel(d.day); P0 += t.plan; F0 += t.fore;
      const diff = t.fore - t.plan;
      return '<button class="pv-prow" data-pl="open" data-id="' + esc(d.id) + '"><div><b>' + esc(lb.wd + ' ' + lb.greg) + (d.title ? ' · ' + esc(d.title) : '') + '</b><div class="pv-mu">' +
        esc([lb.heb, d.call ? 'קריאה ' + d.call : '', d.loc && d.loc.name].filter(Boolean).join(' · ')) + '</div>' +
        (d.pub ? '<span class="pv-pill ok" style="margin-top:4px">דף יום נשלח לצוות</span>' : '') + '</div>' +
        '<div class="pv-pw"><b>' + money(t.plan) + '</b>' + (diff ? '<span class="pv-pill ' + (diff > 0 ? 'fix' : 'ok') + '">' + (diff > 0 ? '+' : '−') + money(Math.abs(diff)) + '</span>' : '<span class="pv-mu">מתוכנן</span>') + '</div></button>';
    }).join('');
    h += '<div class="pv-card pv-row"><div><div class="pv-mu">תקציב מתוכנן · ' + list.length + ' ימים</div><div class="pv-big" style="font-size:30px">' + money(P0) + '</div></div>' +
      '<div style="text-align:left"><div class="pv-mu">צפי לפי בפועל</div><b style="font-size:20px;white-space:nowrap;color:' + (F0 > P0 ? '#CF2F57' : F0 < P0 ? '#0E8A5C' : 'inherit') + '">' + money(F0) + '</b></div></div>';
    return h + '<div class="pv-plist">' + rows + '</div>';
  }
  function budgetCard(pid) {
    const list = plansOf(pid); if (!list.length) return '';
    let p = 0, f = 0; list.forEach(d => { const t = planTotals(d); p += t.plan; f += t.fore; });
    const diff = f - p;
    return '<div class="pv-card"><div class="pv-row"><div><div class="pv-mu">תקציב מתוכנן ל־' + list.length + ' ימי צילום</div><b style="font-size:22px">' + money(p) + '</b></div><div style="text-align:left"><div class="pv-mu">צפי בפועל</div><b style="font-size:22px;white-space:nowrap">' + money(f) + '</b></div></div>' +
      (diff ? '<div class="pv-xtra" style="margin-top:6px">' + (diff > 0 ? '<b>חריגה של ' + money(diff) + '</b> מהתקציב' : 'חיסכון של <b style="color:#0E8A5C">' + money(-diff) + '</b> מול התקציב') + '</div>' : '') + '</div>';
  }

  /* ---- the day editor ---- */
  function blankPlan(pid, day) {
    const last = plansOf(pid).slice(-1)[0];
    return { pid, day, title: '', ptype: (last && last.ptype) || 'docu', call: (last && last.call) || '07:00', wrap: (last && last.wrap) || '18:00',
      loc: { name: '', addr: '', note: '' }, sched: [], crew: [], items: [], notes: '', contact: (last && last.contact) || '', pub: false };
  }
  function openPlan(id) { const d = P.plans[id]; P.plan = id; P.draft = JSON.parse(JSON.stringify(d)); delete P.draft.id; P.dirty = false; P.planMsg = ''; P.planOpen = P.planOpen || { crew: true }; }
  function todayKey() { const n = new Date(); return n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0'); }
  const opt = (v, l, sel) => '<option value="' + esc(v) + '"' + (v === sel ? ' selected' : '') + '>' + esc(l) + '</option>';
  /* role picker: departments first, roles only inside the department tapped */
  P.rp = null;
  function deptList() { return window.ACT && ACT.DEPTS ? ACT.DEPTS : []; }
  function rolePicker(kind, key, val, label) {
    const id = kind + ':' + key, open = P.rp && P.rp.id === id, r = window.ACT && ACT.ROLE[val];
    let h = '<div class="rp"><span class="rp-l">' + esc(label) + '</span><button type="button" class="rp-btn' + (r ? '' : ' empty') + '" data-rp="toggle" data-id="' + esc(id) + '" aria-expanded="' + !!open + '"><span>' + esc(r ? r.label : 'בחרו תפקיד') + (r && r.dept ? '<small>' + esc(r.dept) + '</small>' : '') + '</span><i aria-hidden="true">' + (open ? '▴' : '▾') + '</i></button>';
    if (open) {
      const D = deptList();
      h += '<div class="rp-pan" role="listbox">' + D.map(([dept, list], di) => {
        const dOpen = P.rp.dept === di, has = list.some(x => x[0] === val);
        return '<button type="button" class="rp-d' + (has ? ' has' : '') + '" data-rp="dept" data-d="' + di + '" aria-expanded="' + dOpen + '"><span>' + esc(dept) + '</span><small>' + (has && !dOpen ? esc(r.label) : list.length + ' תפקידים') + '</small><i aria-hidden="true">' + (dOpen ? '▾' : '‹') + '</i></button>' +
          (dOpen ? '<div class="rp-roles">' + list.map(x => '<button type="button" class="rp-r" data-rp="pick" data-v="' + esc(x[0]) + '" aria-pressed="' + (x[0] === val) + '">' + esc(x[1]) + '</button>').join('') + '</div>' : '');
      }).join('') + (window.ACT && ACT.ROLE.other ? '<button type="button" class="rp-d" data-rp="pick" data-v="other"><span>' + esc(ACT.ROLE.other.label) + '</span></button>' : '') +
        (val ? '<button type="button" class="rp-clear" data-rp="pick" data-v="">ללא תפקיד</button>' : '') + '</div>';
    }
    return h + '</div>';
  }
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-rp]'); if (!b || !host() || !host().contains(b)) return;
    e.preventDefault(); const a = b.dataset.rp; { const ae = document.activeElement; if (ae && ae.blur && ae !== b) ae.blur(); }
    if (a === 'toggle') {
      const id = b.dataset.id;
      if (P.rp && P.rp.id === id) P.rp = null;
      else { const [kind, key] = [id.slice(0, 1), id.slice(2)]; const obj = kind === 'f' ? P.draft : P.supDraft; let cur = ''; try { cur = key.split('.').reduce((o, k) => o[/^\d+$/.test(k) ? +k : k], obj) || ''; } catch (x) { }
        P.rp = { id, dept: deptList().findIndex(([, l]) => l.some(x => x[0] === cur)) }; }
      render(); return;
    }
    if (!P.rp) return;
    if (a === 'dept') { const d = +b.dataset.d; P.rp.dept = P.rp.dept === d ? -1 : d; render(); return; }
    if (a === 'pick') {
      const kind = P.rp.id.slice(0, 1), key = P.rp.id.slice(2);
      if (kind === 'f' && P.draft) { setPath(P.draft, key, b.dataset.v); P.dirty = true; }
      if (kind === 's' && P.supDraft) setPath(P.supDraft, key, b.dataset.v);
      P.rp = null; render();
    }
  });
  // the setup wizard of the journal: replace its long role list with the same picker
  function enhanceWizard() {
    const sel = document.getElementById('wzRole'); if (!sel || sel.dataset.rpDone || !window.ACT) return; sel.dataset.rpDone = '1'; sel.style.display = 'none';
    const box = document.createElement('div'); box.className = 'rp wz-rp'; sel.after(box); let dept = -1, open = false;
    const draw = () => { const v = sel.value, r = ACT.ROLE[v];
      box.innerHTML = '<button type="button" class="rp-btn' + (r ? '' : ' empty') + '" data-w="toggle" aria-expanded="' + open + '"><span>' + esc(r ? r.label : 'בחרו תפקיד') + (r ? '<small>' + esc(r.dept) + '</small>' : '') + '</span><i aria-hidden="true">' + (open ? '▴' : '▾') + '</i></button>' +
        (open ? '<div class="rp-pan">' + deptList().map(([d, list], di) => '<button type="button" class="rp-d" data-w="dept" data-d="' + di + '" aria-expanded="' + (dept === di) + '"><span>' + esc(d) + '</span><small>' + list.length + ' תפקידים</small><i aria-hidden="true">' + (dept === di ? '▾' : '‹') + '</i></button>' +
          (dept === di ? '<div class="rp-roles">' + list.map(x => '<button type="button" class="rp-r" data-w="pick" data-v="' + esc(x[0]) + '" aria-pressed="' + (x[0] === v) + '">' + esc(x[1]) + '</button>').join('') + '</div>' : '')).join('') + '</div>' : ''); };
    box.addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (!b) return; e.preventDefault();
      if (b.dataset.w === 'toggle') { open = !open; if (open) dept = deptList().findIndex(([, l]) => l.some(x => x[0] === sel.value)); }
      else if (b.dataset.w === 'dept') { const d = +b.dataset.d; dept = dept === d ? -1 : d; }
      else { sel.value = b.dataset.v; sel.dispatchEvent(new Event('change', { bubbles: true })); open = false; }
      draw(); });
    draw();
  }
  new MutationObserver(() => enhanceWizard()).observe(document.documentElement, { childList: true, subtree: true });

  function roleOptions(sel) {
    if (!window.ACT) return opt('', '—', sel);
    const by = {}; Object.values(ACT.ROLE).forEach(r => { (by[r.dept || 'אחר'] = by[r.dept || 'אחר'] || []).push(r); });
    return opt('', 'בחרו תפקיד…', sel) + Object.entries(by).map(([dpt, rs]) => '<optgroup label="' + esc(dpt) + '">' + rs.map(r => opt(r.id, r.label, sel)).join('') + '</optgroup>').join('');
  }
  function cardHint(r, i) {
    if (!r.uid) return '<div class="pv-act" style="margin:0 0 6px"><button class="pv-btn" data-pl="mkSup" data-i="' + i + '">+ פרטי ספק' + (r.name ? ' ל' + esc(r.name) : '') + '</button></div>';
    const c = r.uid && P.cards[r.uid]; if (!c || c._locked) return '';
    const bits = [];
    if (num(c.rate) && !(r.mode === 'deal' && num(r.rate) === num(c.rate))) bits.push('<button class="pv-chip" data-pl="useRate" data-i="' + i + '">תעריף מהכרטיס ' + money(c.rate) + '</button>');
    if (!r.role && c.role) bits.push('<button class="pv-chip" data-pl="useRole" data-i="' + i + '">תפקיד: ' + esc(roleLabel(c.role)) + '</button>');
    (c.packs || []).forEach((p, j) => { if (p.name && num(p.price)) bits.push('<button class="pv-chip" data-pl="addPack" data-i="' + i + '" data-j="' + j + '">+ ' + esc(p.name) + ' ' + money(p.price) + '</button>'); });
    return bits.length ? '<div class="pv-mu" style="margin:2px 0 4px">מכרטיס הספק:</div><div class="pv-chips" style="flex-wrap:wrap">' + bits.join('') + '</div>' : '';
  }
  function planEditor() {
    const d = P.draft, p = P.pr.prods[d.pid] || { name: '' }, t = planTotals(d), lb = dayLabel(d.day || todayKey());
    const crew = crewOfProd(d.pid), others = Object.keys(P.crew).filter(id => !crew.some(x => x.id === id)), mans = manualIds(), fld = (path, val, extra) => ' data-f="' + path + '" value="' + esc(val == null ? '' : val) + '"' + (extra || '');
    const sec = (k, title, sum, body) => { const open = !!P.planOpen[k]; return '<div class="pv-card pl-sec"><button class="pl-h" data-pl="sec" data-k="' + k + '" aria-expanded="' + open + '"><b>' + title + '</b><span>' + (sum || '') + ' ' + (open ? '▾' : '◂') + '</span></button>' + (open ? '<div class="pl-b">' + body + '</div>' : '') + '</div>'; };
    let h = '<button class="pv-btn ghost" style="padding-inline:0" data-pl="close">→ ' + esc(p.name) + '</button>';
    h += '<div class="pv-hero" style="padding:16px 18px"><div class="pv-row"><div><p>' + esc(lb.wd + ' ' + lb.greg + (lb.heb ? ' · ' + lb.heb : '')) + '</p><h2>' + esc(d.title || 'יום צילום') + '</h2></div></div>' +
      '<div class="pl-tot"><div><small>מתוכנן</small><b data-calc="plan">' + money(t.plan) + '</b></div><div><small>בפועל עד עכשיו</small><b data-calc="act">' + money(t.act) + '</b></div><div><small>צפי</small><b data-calc="fore">' + money(t.fore) + '</b></div></div></div>';
    // basics
    h += '<div class="pv-card"><div class="pl-g2"><label>תאריך<input type="date"' + fld('day', d.day) + '></label><label>סוג הפקה (לחישוב אקט)<select data-f="ptype">' + PTYPES.map(x => opt(x[0], x[1], d.ptype)).join('') + '</select></label></div>' +
      '<label>שם היום (לא חובה)<input' + fld('title', d.title, ' placeholder="למשל: יום 3 · סצנות הבית"') + '></label>' +
      '<div class="pl-g2"><label>שעת קריאה<input type="time"' + fld('call', d.call) + '></label><label>סיום משוער<input type="time"' + fld('wrap', d.wrap) + '></label></div>' +
      '<div class="pv-mu" data-calc="hrs">' + (planHours(d) ? 'יום של ' + planHours(d) + ' שעות. לפי זה מחושבות השעות הנוספות של הצוות.' : '') + '</div></div>';
    // crew
    const crewBody = (d.crew || []).map((r, i) => {
      const row = t.rows[i], c = row.c, mode = r.mode === 'act' || !r.mode ? 'deal' : r.mode;
      return '<div class="pl-row"><div class="pl-g2"><label>מי<select data-f="crew.' + i + '.uid">' + opt('', 'לא מהאפליקציה', r.uid || '') + (crew.length ? '<optgroup label="בהפקה">' + crew.map(x => opt(x.id, (P.cards[x.id] && P.cards[x.id].name) || x.name, r.uid || '')).join('') + '</optgroup>' : '') +
        (others.length ? '<optgroup label="מרשימת הספקים">' + others.map(id => opt(id, (P.cards[id] && P.cards[id].name) || crewName(id), r.uid || '')).join('') + '</optgroup>' : '') +
        (mans.length ? '<optgroup label="ספקים שהוזנו ידנית">' + mans.map(id => opt(id, crewName(id), r.uid || '')).join('') + '</optgroup>' : '') + '</select></label>' +
        (r.uid ? '<div></div>' : '<label>שם<input' + fld('crew.' + i + '.name', r.name, ' placeholder="שם"') + '></label>') + '</div>' +
        rolePicker('f', 'crew.' + i + '.role', r.role || '', 'תפקיד') + '<label>תמחור<select data-f="crew.' + i + '.mode">' + MODES.map(x => opt(x[0], x[1], mode)).join('') + '</select></label>' +
        '<div class="pl-g2">' + (mode === 'deal' || mode === 'flat' ? '<label>' + (mode === 'deal' ? 'תעריף יומי ₪' : 'סכום ₪') + '<input inputmode="decimal"' + fld('crew.' + i + '.rate', r.rate) + '></label>' : '<div></div>') +
        (mode === 'deal' ? '<label>שעות (אם שונה מהיום)<input inputmode="decimal"' + fld('crew.' + i + '.hours', r.hours, ' placeholder="' + (planHours(d) || '') + '"') + '></label>' : '<div></div>') + '</div>' +
        '<div class="pl-foot"><span><b data-calc="crow' + i + '">' + money(c.amt) + '</b>' + (c.extra ? ' <span class="pv-mu">כולל ' + money(c.extra) + ' נוספות ולילה</span>' : '') + (c.warn ? ' <span class="pv-err">' + esc(c.warn) + '</span>' : '') +
        (row.rep ? '<br><span class="pv-mu">בפועל: ' + money(row.rep.total) + ' (' + (STATE_TXT[repState(row.rep, P.myOks[okId(row.rep.crew, row.rep.pid, row.rep.day)])] || '') + ')</span>' : '') + '</span>' +
        '<button class="pv-btn ghost" data-pl="del" data-l="crew" data-i="' + i + '" aria-label="הסרה">✕</button></div>' + cardHint(r, i) + '</div>';
    }).join('') + (t.extraReps.length ? '<div class="pv-note">נשלחו גם ימים מאנשי צוות שלא בתכנון: ' + t.extraReps.map(x => esc(x.crewName || crewName(x.crew)) + ' ' + money(x.total)).join(', ') + '</div>' : '') +
      '<button class="pv-btn" style="width:100%" data-pl="add" data-l="crew">+ איש צוות</button>' + (crew.length ? '' : '<div class="pv-mu" style="margin-top:6px">אנשי צוות שיצטרפו להפקה עם הקוד יופיעו לבחירה, והעלות בפועל שלהם תיכנס לבד.</div>');
    h += sec('crew', 'צוות', (d.crew || []).length ? (d.crew.length + ' · <span data-calc="crewPlan">' + money(t.crewPlan) + '</span>') : '', crewBody);
    // cost categories
    PCATS.forEach(([k, name]) => {
      const rows = (d.items || []).map((it, i) => [it, i]).filter(([it]) => it.cat === k);
      const body = rows.map(([it, i]) => '<div class="pl-row"><label>מה<input' + fld('items.' + i + '.name', it.name, ' placeholder="תיאור, ספק"') + '></label>' +
        '<div class="pl-g3"><label>כמות<input inputmode="decimal"' + fld('items.' + i + '.qty', it.qty, ' placeholder="1"') + '></label><label>מחיר ₪<input inputmode="decimal"' + fld('items.' + i + '.price', it.price) + '></label><label>בפועל ₪<input inputmode="decimal"' + fld('items.' + i + '.act', it.act, ' placeholder="—"') + '></label></div>' +
        '<div class="pl-foot"><b data-calc="irow' + i + '">' + money(num(it.qty || 1) * num(it.price)) + '</b><button class="pv-btn ghost" data-pl="del" data-l="items" data-i="' + i + '" aria-label="הסרה">✕</button></div></div>').join('') +
        '<button class="pv-btn" style="width:100%" data-pl="add" data-l="items" data-c="' + k + '">+ שורה ב' + name + '</button>';
      const c = t.cats[k];
      h += sec('c_' + k, name, c ? '<span data-calc="cat_' + k + '">' + money(c.plan) + '</span>' : '', body);
    });
    // call sheet
    const csBody = '<label>שם הלוקיישן<input' + fld('loc.name', d.loc.name, ' placeholder="למשל: בית משפחת כהן"') + '></label>' +
      '<label>כתובת<input' + fld('loc.addr', d.loc.addr, ' placeholder="רחוב, מספר, עיר"') + '></label>' +
      '<label>הגעה וחניה<input' + fld('loc.note', d.loc.note, ' placeholder="למשל: חניה בכחול-לבן ברחוב הסמוך"') + '></label>' +
      '<div class="pv-mu" style="margin:6px 0">לו״ז היום</div>' +
      (d.sched || []).map((s, i) => '<div class="pl-sch"><input type="time"' + fld('sched.' + i + '.t', s.t) + ' aria-label="שעה"><input' + fld('sched.' + i + '.txt', s.txt, ' placeholder="למשל: ארוחת צהריים"') + ' aria-label="מה"><button class="pv-btn ghost" data-pl="del" data-l="sched" data-i="' + i + '" aria-label="הסרה">✕</button></div>').join('') +
      '<button class="pv-btn" style="width:100%;margin-bottom:10px" data-pl="add" data-l="sched">+ שורה בלו״ז</button>' +
      '<label>הערות לצוות<textarea data-f="notes" placeholder="מה להביא, לבוש, הנחיות">' + esc(d.notes) + '</textarea></label>' +
      '<label>טלפון לבירורים<input inputmode="tel"' + fld('contact', d.contact) + '></label>' +
      '<label class="pl-chk"><input type="checkbox" data-f="pub"' + (d.pub ? ' checked' : '') + '> לשלוח לצוות את דף היום</label>' +
      '<div class="pv-mu">🔒 דף היום נשלח מוצפן לכל מי שהצטרף להפקה, בלי שום סכום. הצוות רואה אותו בלשונית הפקות וביום ביומן.</div>';
    h += sec('cs', 'דף יום לצוות', d.pub ? '<span class="pv-pill ok">נשלח</span>' : '', csBody);
    h += '<div class="pv-mu" style="margin:4px 4px 10px">כל הסכומים לפני מע״מ. בתעריף יומי מחושבות לבד שעות נוספות ולילה לפי חוקי אקט ושעות היום.</div>';
    h += '<div class="pl-bar"><button class="pv-btn pri" data-pl="save"' + (P.busy ? ' disabled' : '') + '>' + (P.dirty ? 'שמירה' : 'נשמר ✓') + '</button>' +
      (P.plan ? '<button class="pv-btn" data-pl="dupAsk">שכפול</button><button class="pv-btn ghost fix" data-pl="delPlan">מחיקה</button>' : '') + '</div>';
    if (P.dupAsk) h += '<div class="pv-card"><label>לאיזה תאריך לשכפל?<input type="date" id="plDup" value="' + esc(d.day) + '"></label><div class="pv-act"><button class="pv-btn pri" data-pl="dup">שכפול</button><button class="pv-btn ghost" data-pl="dupCancel">ביטול</button></div><div class="pv-mu">מועתקים הצוות, העלויות והלו״ז. הסכומים בפועל מתאפסים.</div></div>';
    h += '<div class="pv-err">' + esc(P.planMsg) + '</div>';
    return h;
  }
  function recalc() {
    const H = host(), d = P.draft; if (!H || !d) return; const t = planTotals(d);
    const set = (k, v) => { const el = H.querySelector('[data-calc="' + k + '"]'); if (el) el.textContent = v; };
    set('plan', money(t.plan)); set('act', money(t.act)); set('fore', money(t.fore)); set('crewPlan', money(t.crewPlan));
    set('hrs', planHours(d) ? 'יום של ' + planHours(d) + ' שעות. לפי זה מחושבות השעות הנוספות של הצוות.' : '');
    t.rows.forEach((x, i) => set('crow' + i, money(x.c.amt)));
    (d.items || []).forEach((it, i) => set('irow' + i, money(num(it.qty || 1) * num(it.price))));
    Object.entries(t.cats).forEach(([k, c]) => set('cat_' + k, money(c.plan)));
    const sv = H.querySelector('[data-pl="save"]'); if (sv) sv.textContent = P.dirty ? 'שמירה' : 'נשמר ✓';
  }
  function setPath(o, path, v) { const ks = path.split('.'); let x = o; for (let i = 0; i < ks.length - 1; i++) { const k = /^\d+$/.test(ks[i]) ? +ks[i] : ks[i]; x = x[k] = x[k] || {}; } x[ks[ks.length - 1]] = v; }
  document.addEventListener('input', onField); document.addEventListener('change', onField);
  function onField(e) {
    const el = e.target; if (!el || !el.dataset || !el.dataset.f || !P.draft || !host() || !host().contains(el)) return;
    const f = el.dataset.f, v = el.type === 'checkbox' ? el.checked : el.value;
    setPath(P.draft, f, v); P.dirty = true; P.planMsg = '';
    const mu = /^crew\.(\d+)\.uid$/.exec(f); if (mu && v && P.cards[v] && !P.cards[v]._locked) { const r = P.draft.crew[+mu[1]]; if (!r.role && P.cards[v].role) r.role = P.cards[v].role; }
    // fields that change the layout re-render on change (not while typing)
    if (e.type === 'change' && (/^crew\.\d+\.(uid|mode)$/.test(f) || f === 'day' || f === 'title' || f === 'pub')) { const ae = document.activeElement; if (ae && ae.blur) ae.blur(); el.blur(); render(); return; }
    recalc();
  }

  function sheetOf(d) {
    const p = P.pr.prods[d.pid] || {};
    return { prod: p.name || '', company: p.company || '', title: d.title || '', call: d.call || '', wrap: d.wrap || '', loc: d.loc || {}, sched: (d.sched || []).filter(s => s.t || s.txt).sort((a, b) => String(a.t).localeCompare(String(b.t))),
      notes: d.notes || '', contact: d.contact || '', producer: (P.pr && P.pr.name) || '',
      crew: (d.crew || []).map(r => ({ name: r.uid ? (isManual(r.uid) ? crewName(r.uid) : ((P.crew[r.uid] || {}).name || '')) : (r.name || ''), role: roleLabel(r.role) })).filter(x => x.name || x.role) };
  }
  async function writeSheet(id, d) {
    const recips = crewOfProd(d.pid).filter(x => x.pub).map(x => ({ u: x.id, pub: x.pub })).concat([{ u: P.me, pub: K.pub }]);
    const meta = { owner: P.me, pid: d.pid, day: d.day, ver: rid(), at: Date.now() };
    meta.enc = await seal(sheetOf(d), recips, csAad(P.me, meta));
    await P.db.doc('cs/' + P.me + '/r/' + id).set(meta);
  }
  async function savePlan() {
    const d = P.draft; if (!/^\d{4}-\d{2}-\d{2}$/.test(d.day || '')) throw new Error('בחרו תאריך ליום הצילום');
    const id = safe(d.pid) + '__' + d.day;
    if (id !== P.plan && P.plans[id]) throw new Error('כבר יש יום צילום מתוכנן בתאריך הזה בהפקה הזו');
    const clean = JSON.parse(JSON.stringify(d)); clean.at = Date.now();
    await P.db.doc(planPath() + '/' + id).set(clean);
    if (P.plan && P.plan !== id) { await P.db.doc(planPath() + '/' + P.plan).delete(); if (P.csMine[P.plan]) await P.db.doc('cs/' + P.me + '/r/' + P.plan).delete(); }
    if (clean.pub) await writeSheet(id, clean); else if (P.csMine[id]) await P.db.doc('cs/' + P.me + '/r/' + id).delete();
    P.plan = id; P.dirty = false;
  }
  // a crew member who joined after the sheet went out gets it too
  let csT = 0, csBusy = false;
  function syncCsSoon() { clearTimeout(csT); csT = setTimeout(syncCs, 1500); }
  async function syncCs() {
    if (csBusy || P.ready !== true || !P.plansLive) return; csBusy = true;
    try {
      for (const d of Object.values(P.plans)) {
        if (!d.pub) continue; const cs = P.csMine[d.id];
        const want = crewOfProd(d.pid).filter(x => x.pub).map(x => x.id);
        const have = new Set(((cs && cs.enc && cs.enc.k) || []).map(x => x.u));
        if (!cs || want.some(u => !have.has(u)) || [...have].some(u => u !== P.me && !want.includes(u))) await writeSheet(d.id, d);
      }
    } catch (e) { }
    csBusy = false;
  }

  /* ---- crew side: the sheets they received ---- */
  function sheetsFor(owner, pid) { return Object.values(P.csIn).filter(s => s._o === owner && s.pid === pid).sort((a, b) => a.day.localeCompare(b.day)); }
  function sheetCard(s, compact) {
    const lb = dayLabel(s.day), key = 'S' + s._o + s.pid + s.day, open = !compact && !!P.open[key];
    const addr = s.loc && s.loc.addr ? s.loc.addr : '';
    const sl = logoOf(s._o, s.pid);
    let h = '<div class="pv-rep pl-cs"><button class="top" data-pv="open" data-id="' + esc(key) + '" aria-expanded="' + open + '"><div class="sp-brand">' + (sl ? logoImg(sl) : '') + '<div><div class="who">' + (sl ? '' : '📋 ') + esc(lb.wd + ' ' + lb.greg) + (s.title ? ' · ' + esc(s.title) : '') + '</div><div class="pv-mu">' +
      esc([s.call ? 'קריאה ' + s.call : '', s.loc && s.loc.name].filter(Boolean).join(' · ')) + '</div></div></div><span class="pv-mu">' + (open ? '▾' : '◂') + '</span></button>';
    if (open) {
      if (addr) h += '<div class="pv-lines"><div><span>' + esc(addr) + (s.loc.note ? '<br><small class="pv-mu">' + esc(s.loc.note) + '</small>' : '') + '</span><a class="pv-btn" style="min-height:36px;padding:6px 12px;text-decoration:none" href="https://waze.com/ul?q=' + encodeURIComponent(addr) + '&navigate=yes" target="_blank" rel="noopener">Waze</a></div></div>';
      h += '<div class="pv-lines">' + [['קריאה', s.call], ['סיום משוער', s.wrap]].filter(x => x[1]).map(x => '<div><span>' + x[0] + '</span><b>' + esc(x[1]) + '</b></div>').join('') +
        (s.sched || []).map(x => '<div><span>' + esc(x.txt || '') + '</span><b>' + esc(x.t || '') + '</b></div>').join('') + '</div>';
      if (s.crew && s.crew.length) h += '<div class="pv-lines">' + s.crew.map(c => '<div><span>' + esc(c.name) + '</span><span class="pv-mu">' + esc(c.role) + '</span></div>').join('') + '</div>';
      if (s.notes) h += '<div class="pv-note">' + esc(s.notes) + '</div>';
      if (s.contact) h += '<div class="pv-mu" style="margin-top:6px">לבירורים: ' + esc(s.contact) + (s.producer ? ' (' + esc(s.producer) + ')' : '') + '</div>';
    }
    return h + '</div>';
  }
  function sheetForDay(k) { return Object.values(P.csIn).find(s => s.day === k) || null; }

  /* ---- actions ---- */
  document.addEventListener('click', async e => {
    const H = host(); if (!H) return; const b = e.target.closest && e.target.closest('[data-pl]'); if (!b || !H.contains(b)) return;
    const a = b.dataset.pl, d = P.draft; P.planMsg = '';
    const go = async fn => { if (P.busy) return; P.busy = true; render(); try { await fn(); } catch (err) { P.planMsg = err && err.message && /[א-ת]/.test(err.message) ? err.message : 'לא הצלחנו לשמור. בדקו חיבור ונסו שוב.'; } P.busy = false; render(); };
    switch (a) {
      case 'new': { let day = todayKey(); const taken = new Set(plansOf(P.sel).map(x => x.day)); while (taken.has(day)) { const t = new Date(day + 'T12:00:00'); t.setDate(t.getDate() + 1); day = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); }
        P.plan = null; P.draft = blankPlan(P.sel, day); P.dirty = true; P.planOpen = { crew: true }; render(); window.scrollTo(0, 0); break; }
      case 'open': openPlan(b.dataset.id); render(); window.scrollTo(0, 0); break;
      case 'close':
        if (P.dirty && !b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'יש שינויים שלא נשמרו. לחצו שוב ליציאה בלי לשמור'; break; }
        P.plan = null; P.draft = null; P.dirty = false; P.dupAsk = false; render(); window.scrollTo(0, 0); break;
      case 'sec': P.planOpen[b.dataset.k] = !P.planOpen[b.dataset.k]; render(); break;
      case 'add':
        if (b.dataset.l === 'crew') d.crew.push({ k: nid(), uid: '', name: '', role: '', mode: 'deal', rate: '', hours: '' });
        else if (b.dataset.l === 'items') d.items.push({ k: nid(), cat: b.dataset.c, name: '', qty: '', price: '', act: '' });
        else d.sched.push({ t: '', txt: '' });
        P.dirty = true; render();
        setTimeout(() => { const all = H.querySelectorAll('[data-f^="' + b.dataset.l + '."]'); const f = b.dataset.l === 'items' ? H.querySelector('[data-f="items.' + (d.items.length - 1) + '.name"]') : all[all.length - (b.dataset.l === 'sched' ? 2 : 1)]; if (f) f.focus(); }, 30); break;
      case 'del': d[b.dataset.l].splice(+b.dataset.i, 1); P.dirty = true; render(); break;
      case 'useRate': { const r = d.crew[+b.dataset.i], c = P.cards[r.uid]; r.mode = 'deal'; r.rate = String(num(c.rate)); if (!r.role && c.role) r.role = c.role; P.dirty = true; render(); break; }
      case 'mkSup': { const r = d.crew[+b.dataset.i], id = nid(); r.uid = 'm:' + id; P.dirty = true; openManualEditor(id, { name: r.name || '', role: r.role || '', rate: r.rate || '' }); break; }
      case 'useRole': { const r = d.crew[+b.dataset.i]; r.role = P.cards[r.uid].role; P.dirty = true; render(); break; }
      case 'addPack': { const r = d.crew[+b.dataset.i], c = P.cards[r.uid], pk = c.packs[+b.dataset.j]; d.items.push({ k: nid(), cat: 'equip', name: (c.name || crewName(r.uid)) + ' · ' + pk.name, qty: '1', price: String(num(pk.price)), act: '' }); P.planOpen.c_equip = true; P.dirty = true; render(); mainToast('נוסף להשכרת ציוד'); break; }
      case 'save': await go(savePlan); if (!P.planMsg) mainToast(P.draft.pub ? 'נשמר, ודף היום נשלח לצוות' : 'יום הצילום נשמר'); break;
      case 'dupAsk': P.dupAsk = true; render(); break;
      case 'dupCancel': P.dupAsk = false; render(); break;
      case 'dup': { const day = ($('plDup') || {}).value; if (!day) break; const c = JSON.parse(JSON.stringify(d)); c.day = day; c.pub = false; (c.items || []).forEach(i => i.act = ''); P.plan = null; P.draft = c; P.dirty = true; P.dupAsk = false; render(); window.scrollTo(0, 0); mainToast('שוכפל. בדקו ושמרו'); break; }
      case 'delPlan':
        if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'לחצו שוב למחיקה'; break; }
        await go(async () => { const id = P.plan; await P.db.doc(planPath() + '/' + id).delete(); if (P.csMine[id]) await P.db.doc('cs/' + P.me + '/r/' + id).delete(); P.plan = null; P.draft = null; P.dirty = false; });
        mainToast('יום הצילום נמחק'); break;
    }
  });

  /* ---------- supplier card (כרטיס ספק) ----------
     private:  data/users/{me}/lists/sup/card           — the crew member's own copy
     shared:   sup/{me}/r/card, sup/{me}/r/f_{type}      — sealed to the crew member + every producer whose production they joined */
  const BANKS = [['10', 'לאומי'], ['12', 'הפועלים'], ['11', 'דיסקונט'], ['20', 'מזרחי טפחות'], ['31', 'הבינלאומי'], ['17', 'מרכנתיל'], ['14', 'אוצר החייל'], ['52', 'פועלי אגודת ישראל'], ['54', 'ירושלים'], ['46', 'מסד'], ['13', 'אגוד'], ['4', 'יהב'], ['9', 'הדואר'], ['18', 'וואן זירו'], ['0', 'אחר']];
  const BANK = Object.fromEntries(BANKS);
  const BTYPES = [['murshe', 'עוסק מורשה'], ['patur', 'עוסק פטור'], ['company', 'חברה'], ['employee', 'שכיר']];
  const BTYPE = Object.fromEntries(BTYPES);
  const DOCS = [['bank', 'אישור ניהול חשבון בנק', false], ['books', 'אישור ניהול ספרים', true], ['tax', 'אישור ניכוי מס במקור', true], ['osek', 'תעודת עוסק', false]];
  const REQ = [['name', 'שם'], ['phone', 'טלפון'], ['email', 'אימייל'], ['btype', 'סוג עוסק'], ['bid', 'ח״פ או ת״ז'], ['bank', 'בנק'], ['branch', 'סניף'], ['acct', 'מספר חשבון']];
  const MAXF = 520 * 1024;
  P.sup = undefined; P.supShared = {}; P.cards = {}; P.supEdit = false; P.supDraft = null; P.supFiles = {}; P.supMsg = '';
  const supPriv = () => 'data/users/' + P.me + '/lists/sup/card';
  const supAad = (u, id, ver) => ['sup', u, id, ver].join('|');
  const missingOf = c => REQ.filter(([k]) => !String((c && c[k]) || '').trim()).map(x => x[1]);
  function expState(exp) {
    if (!exp) return null; const t = new Date(exp + 'T12:00:00'), n = new Date(todayKey() + 'T12:00:00');
    const d = Math.round((t - n) / 864e5); return { d, s: d < 0 ? 'fix' : d <= 30 ? 'wait' : 'ok', txt: d < 0 ? 'פג תוקף' : d === 0 ? 'פג היום' : d <= 30 ? 'פג בעוד ' + d + ' ימים' : 'בתוקף עד ' + exp.split('-').reverse().join('.') };
  }
  function docAlerts(c) { const out = []; if (!c) return out; DOCS.forEach(([t, name, hasExp]) => { const m = c.docs && c.docs[t]; if (m && hasExp) { const e = expState(m.exp); if (e && e.s !== 'ok') out.push({ t, name, e }); } }); return out; }

  function startSupSubs() {
    sub('supmine', () => P.db.doc(supPriv()).onSnapshot(s => { if (s.metadata && s.metadata.fromCache && !s.exists) return; P.sup = s.exists ? Object.assign({}, s.data()) : null; soon(); syncSupSoon(); }, () => { }));
    sub('supshared', () => P.db.collection('sup/' + P.me + '/r').onSnapshot(s => { const o = {}; docs(s).forEach(d => o[d.id] = d); P.supShared = o; P.supSharedLive = !(s.metadata && s.metadata.fromCache); syncSupSoon(); }, () => { }));
  }
  function watchCard(cid) {
    let sq = 0;
    sub('card:' + cid, () => P.db.doc('sup/' + cid + '/r/card').onSnapshot(async s => {
      const n = ++sq; if (!s.exists) { P.cards[cid] = null; soon(); return; }
      const d = s.data(); const c = await unseal(d.enc, supAad(cid, 'card', d.ver)); if (n !== sq) return;
      P.cards[cid] = c ? Object.assign(c, { _at: d.at }) : { _locked: true }; noteBank(cid); soon();
    }, () => { }));
  }
  function supRecips() {
    const owners = [...new Set(((P.join && P.join.list) || []).map(x => x.owner))].filter(o => o !== P.me);
    const r = [{ u: P.me, pub: K.pub }]; let ready = true;
    owners.forEach(o => { const pr = P.prOf[o]; if (pr === undefined) ready = false; else if (pr && pr.pub) r.push({ u: o, pub: pr.pub }); });
    return { r, ready };
  }
  async function writeShared(id, obj, recips) {
    const meta = { ver: rid(), at: Date.now() }; meta.enc = await seal(obj, recips, supAad(P.me, id, meta.ver));
    await P.db.doc('sup/' + P.me + '/r/' + id).set(meta);
  }
  let supT = 0, supBusy = false;
  function syncSupSoon() { clearTimeout(supT); supT = setTimeout(syncSup, 1500); }
  async function syncSup() {
    if (supBusy || P.ready !== true || !P.sup || !P.joinLive || !P.supSharedLive) return;
    const { r, ready } = supRecips(); if (!ready) return; supBusy = true;
    const want = r.map(x => x.u).sort().join(',');
    try {
      for (const [id, d] of Object.entries(P.supShared)) {
        const have = ((d.enc && d.enc.k) || []).map(x => x.u).sort().join(',');
        if (have === want) continue;
        const obj = id === 'card' ? P.sup.card : await unseal(d.enc, supAad(P.me, id, d.ver));
        if (obj) await writeShared(id, obj, r);
      }
      if (!P.supShared.card && P.sup.card) await writeShared('card', P.sup.card, r);
    } catch (e) { }
    supBusy = false;
  }
  async function saveSup() {
    const c = JSON.parse(JSON.stringify(P.supDraft)); c.at = Date.now();
    const { r } = supRecips();
    for (const [t, f] of Object.entries(P.supFiles)) {
      if (f === null) { if (P.supShared['f_' + t]) await P.db.doc('sup/' + P.me + '/r/f_' + t).delete(); continue; }
      await writeShared('f_' + t, f, r);
    }
    await P.db.doc(supPriv()).set({ card: c, at: c.at });
    await writeShared('card', c, r);
    P.sup = { card: c, at: c.at }; P.supFiles = {};
  }
  function b64Blob(b, mime) { return new Blob([unb64(b)], { type: mime || 'application/octet-stream' }); }
  async function shrinkImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
      const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)); const cv = document.createElement('canvas');
      cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
      const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
      let q = 0.78, blob; do { blob = await new Promise(ok => cv.toBlob(ok, 'image/jpeg', q)); q -= 0.12; } while (blob && blob.size > MAXF && q > 0.3);
      return blob;
    } finally { URL.revokeObjectURL(url); }
  }
  async function readDoc(file) {
    let blob = file, mime = file.type || '';
    if (/^image\//.test(mime)) { blob = await shrinkImage(file); mime = 'image/jpeg'; }
    if (!blob || blob.size > MAXF) throw new Error(mime === 'application/pdf' ? 'קובץ ה־PDF גדול מדי. צלמו את המסמך כתמונה והעלו אותה.' : 'הקובץ גדול מדי.');
    const name = mime === 'image/jpeg' && !/\.jpe?g$/i.test(file.name) ? file.name.replace(/\.[^.]+$/, '') + '.jpg' : file.name;
    return { name, mime, size: blob.size, data: b64(await blob.arrayBuffer()) };
  }
  async function openFile(owner, t) {
    if (isManual(owner)) { const s = await P.db.doc('data/users/' + P.me + '/lists/msupf/' + owner.slice(2) + '__' + t).get(); if (!s.exists) throw new Error('המסמך לא נמצא'); return s.data(); }
    const s = await P.db.doc('sup/' + owner + '/r/f_' + t).get(); if (!s.exists) throw new Error('המסמך לא נמצא');
    const d = s.data(); const f = await unseal(d.enc, supAad(owner, 'f_' + t, d.ver)); if (!f) throw new Error('המסמך לא נפתח במכשיר הזה');
    return f;
  }

  /* ---- crew: the card in "אני בצוות" ---- */
  function supSummary() {
    if (P.sup === undefined) return '';
    const c = P.sup && P.sup.card;
    if (!c) return '<div class="pv-card sp-cta"><h3>כרטיס ספק</h3><p class="pv-mu" style="margin:4px 0 10px">ממלאים פעם אחת: פרטי עסק, בנק, תעריף, ציוד ומסמכים. כל מפיק שתצטרפו להפקה שלו יקבל אותו מוצפן, בלי טפסים ובלי לשלוח שוב.</p><button class="pv-btn pri" style="width:100%" data-sp="edit">מילוי כרטיס ספק</button></div>';
    const miss = missingOf(c), al = docAlerts(c), n = supRecips().r.length - 1;
    return '<div class="pv-card"><div class="pv-row"><div><h3>כרטיס הספק שלי</h3><div class="pv-mu">' + esc([c.name, BTYPE[c.btype], roleLabel(c.role)].filter(Boolean).join(' · ')) + '</div></div><button class="pv-btn" data-sp="edit">עריכה</button></div>' +
      '<div class="pv-mu" style="margin-top:6px">🔒 ' + (n ? 'משותף מוצפן עם ' + n + (n === 1 ? ' מפיק' : ' מפיקים') : 'יישלח אוטומטית למפיק כשתצטרפו להפקה') + '</div>' +
      (miss.length ? '<div class="pv-note fix">חסר: ' + esc(miss.join(', ')) + '</div>' : '') +
      al.map(a => '<div class="pv-note' + (a.e.s === 'fix' ? ' fix' : '') + '">' + esc(a.name) + ': ' + esc(a.e.txt) + '. כדאי להעלות אישור חדש.</div>').join('') +
      (P.sendOpen ? '' : '<button class="pv-btn" style="width:100%;margin-top:10px" data-rq="send">📤 שליחת הכרטיס למפיק</button>') + '</div>';
  }
  function supEditor() {
    const c = P.supDraft, f = (k, ph, ex) => ' data-s="' + k + '" value="' + esc(c[k] == null ? '' : c[k]) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + (ex || '');
    const man = P.supMode === 'manual';
    let h = '<button class="pv-btn ghost" style="padding-inline:0" data-sp="close">→ חזרה</button><h2>' + (man ? 'ספק שהוזן ידנית' : 'כרטיס ספק') + '</h2>' + (man ? '<p class="pv-mu" style="margin-bottom:10px">פרטי ספק שלא באפליקציה. נשמר רק אצלך. אפשר למלא בעצמך, או לבקש ממנו את הפרטים:</p>' + askBox(c) : '') + '<p class="pv-mu" style="margin-bottom:12px' + (man ? ';display:none' : '') + '">ממלאים פעם אחת. המפיקים של ההפקות שהצטרפתם אליהן ואישרו אתכם מקבלים אותו מוצפן. משתמשים אחרים לא יכולים לפתוח.</p>';
    h += '<div class="pv-card"><h3 style="margin-bottom:8px">פרטים</h3><label>שם מלא או שם העסק *<input' + f('name', '', ' autocomplete="name"') + '></label>' +
      '<div class="pl-g2"><label>טלפון *<input inputmode="tel"' + f('phone', '', ' autocomplete="tel"') + '></label><label>אימייל *<input type="email"' + f('email', '', ' autocomplete="email"') + '></label></div>' +
      '<label>אזור מגורים<input' + f('area', 'למשל: בית שמש') + '></label></div>';
    h += '<div class="pv-card"><h3 style="margin-bottom:8px">עסק ובנק</h3><div class="sp-radios">' + BTYPES.map(([k, l]) => '<label><input type="radio" name="spB" data-s="btype" value="' + k + '"' + (c.btype === k ? ' checked' : '') + '> ' + l + '</label>').join('') + '</div>' +
      '<label>ח״פ או ת״ז *<input inputmode="numeric"' + f('bid') + '></label>' +
      '<label>בנק *<select data-s="bank">' + opt('', 'בחרו בנק…', c.bank || '') + BANKS.map(([k, l]) => opt(k, l + (k !== '0' ? ' (' + k + ')' : ''), c.bank || '')).join('') + '</select></label>' +
      '<div class="pl-g2"><label>מספר סניף *<input inputmode="numeric"' + f('branch') + '></label><label>מספר חשבון *<input inputmode="numeric"' + f('acct') + '></label></div></div>';
    h += '<div class="pv-card"><h3 style="margin-bottom:8px">תפקיד ותעריף</h3>' + rolePicker('s', 'role', c.role || '', 'תפקיד ראשי') + '<label>תעריף יומי רגיל ₪ (לפני מע״מ)<input inputmode="decimal"' + f('rate') + '></label>' +
      '<div class="pl-g2"><label>תפקיד נוסף<input' + f('role2', 'למשל: צלם וגם צבע') + '></label><label>תעריף לתפקיד הנוסף ₪<input inputmode="decimal"' + f('rate2') + '></label></div></div>';
    h += '<div class="pv-card"><h3 style="margin-bottom:8px">ציוד</h3><label>ציוד שבבעלותך<textarea data-s="gear" placeholder="למשל: Sound Devices 833, 4 אלחוטיים Sennheiser">' + esc(c.gear || '') + '</textarea></label>' +
      '<div class="pv-mu" style="margin-bottom:6px">חבילות ציוד קבועות ומחיר לכל חבילה. המפיק יוכל להוסיף חבילה ליום צילום בלחיצה.</div>' +
      (c.packs || []).map((pk, i) => '<div class="pl-sch" style="grid-template-columns:minmax(0,1fr) 110px 44px"><input data-s="packs.' + i + '.name" value="' + esc(pk.name || '') + '" placeholder="למשל: חבילה קטנה" aria-label="שם החבילה"><input inputmode="decimal" data-s="packs.' + i + '.price" value="' + esc(pk.price || '') + '" placeholder="₪" aria-label="מחיר"><button class="pv-btn ghost" data-sp="delPack" data-i="' + i + '" aria-label="הסרה">✕</button></div>').join('') +
      '<button class="pv-btn" style="width:100%" data-sp="addPack">+ חבילת ציוד</button></div>';
    h += '<div class="pv-card"><h3 style="margin-bottom:8px">מסמכים</h3>' + DOCS.map(([t, name, hasExp]) => {
      const m = c.docs && c.docs[t], nf = P.supFiles[t], e = m && hasExp ? expState(m.exp) : null;
      return '<div class="sp-doc"><div class="pv-row"><div><b>' + name + '</b><div class="pv-mu">' + (nf === null ? 'יוסר בשמירה' : m ? esc(m.name) + (nf ? ' · חדש' : '') : 'לא הועלה') + '</div></div>' +
        '<label class="pv-btn sp-up">' + (m ? 'החלפה' : 'העלאה') + '<input type="file" accept="image/*,application/pdf" data-sf="' + t + '" hidden></label></div>' +
        (hasExp && m ? '<label style="margin-top:8px">בתוקף עד<input type="date" data-s="docs.' + t + '.exp" value="' + esc(m.exp || '') + '"></label>' + (e ? '<span class="pv-pill ' + e.s + '">' + esc(e.txt) + '</span>' : '') : '') +
        (m && nf !== null ? '<button class="pv-btn ghost" style="padding-inline:0" data-sp="rmDoc" data-t="' + t + '">הסרה</button>' : '') + '</div>';
    }).join('') + '<div class="pv-mu">תמונה או PDF. תמונות מוקטנות לבד. 🔒 המסמכים מוצפנים כמו כל השאר.</div></div>';
    h += '<div class="pv-card"><label>הערות<textarea data-s="notes" placeholder="למשל: תעריף משתנה לפי סוג הפרויקט">' + esc(c.notes || '') + '</textarea></label></div>';
    const miss = missingOf(c);
    h += '<div class="pl-bar"><button class="pv-btn pri" data-sp="save"' + (P.busy ? ' disabled' : '') + '>' + (P.supMode === 'manual' ? 'שמירת הספק' : 'שמירה ושיתוף מוצפן') + '</button></div>' +
      (miss.length ? '<div class="pv-mu" style="margin:0 4px 8px">עוד חסר: ' + esc(miss.join(', ')) + '. אפשר לשמור גם כך ולהשלים אחר כך.</div>' : '') + '<div class="pv-err">' + esc(P.supMsg) + '</div>';
    return h;
  }
  function onSupField(e) {
    const el = e.target; if (!el || !el.dataset || !P.supDraft || !host() || !host().contains(el)) return;
    if (el.dataset.sf && e.type === 'change') {
      const file = el.files && el.files[0]; if (!file) return; const t = el.dataset.sf;
      readDoc(file).then(f => { P.supFiles[t] = f; P.supDraft.docs = P.supDraft.docs || {}; const old = P.supDraft.docs[t] || {}; P.supDraft.docs[t] = { name: f.name, mime: f.mime, size: f.size, exp: old.exp || '', at: Date.now() }; P.supMsg = ''; const ae = document.activeElement; if (ae && ae.blur) ae.blur(); render(); })
        .catch(err => { const ae = document.activeElement; if (ae && ae.blur) ae.blur(); P.supMsg = err && /[א-ת]/.test(err.message) ? err.message : 'לא הצלחנו לקרוא את הקובץ'; render(); });
      return;
    }
    if (!el.dataset.s) return;
    if (el.type === 'radio' && !el.checked) return;
    setPath(P.supDraft, el.dataset.s, el.value);
    if (P.supMode === 'manual' && /^(phone|name)$/.test(el.dataset.s)) { const box = host().querySelector('.ms-ask'); if (box) { const t = document.createElement('div'); t.innerHTML = askBox(P.supDraft); box.replaceWith(t.firstChild); } }
    if (e.type === 'change' && (el.type === 'date' || el.type === 'radio')) { const ae = document.activeElement; if (ae && ae.blur) ae.blur(); render(); }
  }
  document.addEventListener('input', onSupField); document.addEventListener('change', onSupField);

  /* ---- producer: cards of the production's crew ---- */
  function cardView(cid, c) {
    const key = 'K' + cid, open = !!P.open[key], miss = c && !c._locked ? missingOf(c) : [], al = c && !c._locked ? docAlerts(c) : [];
    const name = (c && c.name) || crewName(cid);
    const pill = c && c._manual ? (c.fromForm ? '<span class="pv-pill ok">מילא בטופס</span>' : '<span class="pv-pill chg">הוזן ידנית</span>') + (missingOf(c).length ? ' <span class="pv-pill wait">חסרים פרטים</span>' : '') : !c ? '<span class="pv-pill fix">לא מילא כרטיס</span>' : c._locked ? '<span class="pv-pill chg">לא נפתח</span>' : miss.length ? '<span class="pv-pill wait">חסרים פרטים</span>' : al.length ? '<span class="pv-pill ' + (al.some(a => a.e.s === 'fix') ? 'fix' : 'wait') + '">מסמך ' + (al.some(a => a.e.s === 'fix') ? 'פג' : 'עומד לפוג') + '</span>' : '<span class="pv-pill ok">כרטיס מלא</span>';
    let h = '<div class="pv-rep"><button class="top" data-pv="open" data-id="' + esc(key) + '" aria-expanded="' + open + '"><div><div class="who">' + esc(name) + '</div><div class="pv-mu">' + esc(c && !c._locked ? [roleLabel(c.role), c.rate ? money(c.rate) + ' ליום' : '', c.area].filter(Boolean).join(' · ') : '') + '</div></div><div>' + pill + '</div></button>';
    if (open && c && !c._locked) {
      const row = (l, v) => v ? '<div><span>' + l + '</span><b>' + esc(v) + '</b></div>' : '';
      const bankTxt = [c.name, BTYPE[c.btype], c.bid ? 'מס׳ ' + c.bid : '', c.bank ? 'בנק ' + (BANK[c.bank] || '') + ' (' + c.bank + ')' : '', c.branch ? 'סניף ' + c.branch : '', c.acct ? 'חשבון ' + c.acct : ''].filter(Boolean).join(', ');
      h += '<div class="pv-lines">' + row('טלפון', c.phone) + row('אימייל', c.email) + row('סוג עוסק', BTYPE[c.btype]) + row('ח״פ / ת״ז', c.bid) + row('בנק', c.bank ? (BANK[c.bank] || '') + ' (' + c.bank + ')' : '') + row('סניף', c.branch) + row('חשבון', c.acct) + '</div>' +
        bankNote(cid, c) + '<div class="pv-act">' + (bankChanged(cid, c) ? '' : '<button class="pv-btn" data-pv="copy" data-t="' + esc(bankTxt) + '">העתקת פרטי תשלום</button>') + (c.phone ? '<a class="pv-btn" style="text-decoration:none" href="https://wa.me/' + esc(String(c.phone).replace(/\D/g, '').replace(/^0/, '972')) + '" target="_blank" rel="noopener">וואטסאפ</a>' : '') + '</div>' +
        '<div class="pv-lines">' + row('תפקיד', roleLabel(c.role)) + row('תעריף יומי', c.rate ? money(c.rate) : '') + row('תפקיד נוסף', c.role2) + row('תעריף נוסף', c.rate2 ? money(c.rate2) : '') + row('אזור', c.area) +
        (c.packs || []).filter(p => p.name).map(p => row('חבילה: ' + esc(p.name), p.price ? money(p.price) : '')).join('') + '</div>' +
        (c.gear ? '<div class="pv-note"><b>ציוד:</b> ' + esc(c.gear) + '</div>' : '') + (c.notes ? '<div class="pv-note">' + esc(c.notes) + '</div>' : '') +
        '<div class="pv-lines">' + DOCS.map(([t, nm, hasExp]) => { const m = c.docs && c.docs[t]; const e = m && hasExp ? expState(m.exp) : null;
          return '<div><span>' + nm + (e ? ' <span class="pv-pill ' + e.s + '">' + esc(e.txt) + '</span>' : '') + '</span>' + (m ? '<button class="pv-btn" style="min-height:36px;padding:6px 12px" data-sp="dl" data-c="' + esc(cid) + '" data-t="' + t + '">פתיחה</button>' : '<span class="pv-mu">לא הועלה</span>') + '</div>'; }).join('') + '</div>' +
        (P.preview && P.preview.c === cid ? '<div class="sp-prev"><img alt="' + esc(P.preview.name) + '" src="' + P.preview.url + '"><button class="pv-btn ghost" data-sp="closePrev">סגירה</button></div>' : '') +
        (miss.length ? '<div class="pv-note fix">חסר בכרטיס: ' + esc(miss.join(', ')) + '</div>' : '');
    }
    h += isManual(cid) ? (open ? manualButtons(cid, c) : '') : reqButton(cid, c) + (open && P.crew[cid] ? '<div class="pv-mu" style="margin-top:6px">' + esc(P.crew[cid].email) + '</div><button class="pv-btn ghost fix" data-ap="rm" data-c="' + esc(cid) + '">הסרת הגישה להפקות שלי</button>' : '');
    return h + '</div>';
  }
  function supDir() {
    const ids = Object.keys(P.crew).concat(manualIds()), code = P.pr && P.pr.supCode;
    const share = joinMsg('הצטרפו לרשימת הספקים של ' + ((P.pr && P.pr.name) || 'ההפקה') + ' באפליקציית על הסט, ומלאו כרטיס ספק פעם אחת.', 'קוד ספקים', code || '');
    let h = '<div class="pv-hero"><h2>הספקים שלי</h2><p>כל מי שהצטרף לאחת ההפקות שלך, או לרשימת הספקים שלך, עם כרטיס הספק שלו. בלי טפסים ובלי לרדוף אחרי מסמכים.</p>' +
      (code ? '<div class="pv-code"><span>קוד ספקים</span><b>' + esc(code) + '</b>' + rotBtn(SUPL) + '<button class="pv-w" data-pv="copy" data-t="' + esc(code) + '" data-m="הקוד הועתק">העתקת הקוד</button><button class="pv-w" data-pv="copy" data-t="' + esc(share) + '" data-m="ההודעה הועתקה">העתקת הודעה</button><a href="https://wa.me/?text=' + encodeURIComponent(share) + '" target="_blank" rel="noopener">וואטסאפ</a></div>'
        : '<div class="pv-code"><button class="pv-w" data-sd="mkcode">יצירת קוד הזמנה לספקים</button></div>') + '</div>';
    if (code) { const inv = 'היי, אשמח שתמלא/י כרטיס ספק אצל ' + ((P.pr && P.pr.name) || 'ההפקה') + ' באפליקציית על הסט. ממלאים פעם אחת, והכל מוצפן:\n' + invLink(code);
      h += '<div class="pv-card"><h3 style="margin-bottom:4px">קישור למילוי פרטים</h3><div class="pv-mu" style="margin-bottom:8px">לשלוח גם למי שעוד לא באפליקציה. הקישור פותח ישר את כרטיס הספק, ואחרי המילוי הוא מגיע אליך.</div>' +
        '<div class="pv-act"><a class="pv-btn pri" style="text-decoration:none" href="https://wa.me/?text=' + encodeURIComponent(inv) + '" target="_blank" rel="noopener">שליחה בוואטסאפ</a><button class="pv-btn" data-pv="copy" data-t="' + esc(inv) + '">העתקת הקישור</button></div></div>'; }
    h += '<button class="pv-btn" style="width:100%;margin-bottom:12px" data-ms="new">+ הוספת ספק ידנית (למי שלא באפליקציה)</button>';
    if (!ids.length) return h + '<div class="pv-card pv-empty">עוד אין ספקים. שלחו את הקישור למילוי פרטים, או הוסיפו ספק ידנית.</div>';
    const deptOf = id => { const c = P.cards[id]; const r = c && !c._locked && window.ACT && ACT.ROLE[c.role]; return r ? r.dept : ''; };
    const depts = [...new Set(ids.map(deptOf).filter(Boolean))];
    h += '<input id="pvSearchS" type="search" placeholder="🔍 חיפוש לפי שם, תפקיד, אזור או ציוד" autocomplete="off" style="margin-bottom:10px" value="' + esc(P.qs || '') + '">';
    if (depts.length > 1) h += '<div class="pv-chips"><button class="pv-chip" data-sd="dept" data-v="" aria-pressed="' + !P.sdDept + '">הכל</button>' + depts.map(d => '<button class="pv-chip" data-sd="dept" data-v="' + esc(d) + '" aria-pressed="' + (P.sdDept === d) + '">' + esc(d) + '</button>').join('') + '</div>';
    const prodNames = id => ((P.crew[id] && P.crew[id].list) || []).filter(x => x.owner === P.me && x.pid !== SUPL).map(x => (P.pr.prods[x.pid] || {}).name).filter(Boolean);
    const nm = id => String((P.cards[id] && P.cards[id].name) || crewName(id));
    const sorted = ids.filter(id => !P.sdDept || deptOf(id) === P.sdDept).sort((a, b) => nm(a).localeCompare(nm(b), 'he'));
    h += sorted.map(id => { const c = P.cards[id], pn = prodNames(id);
      const q = [crewName(id), c && c.name, c && roleLabel(c.role), deptOf(id), c && c.role2, c && c.area, c && c.gear, (c && c.packs || []).map(x => x.name).join(' '), pn.join(' ')].filter(Boolean).join(' ').toLowerCase();
      return '<div class="sd-item" data-q="' + esc(q) + '">' + cardView(id, c) + '<div class="pv-mu sd-pn">' + (isManual(id) ? ((P.cards[id] || {}).fromForm ? 'מילא בטופס בלי אפליקציה · נשמר רק אצלך' : 'הוזן ידנית · נשמר רק אצלך') : pn.length ? 'עבד/ה איתך: ' + esc(pn.join(', ')) : 'ברשימת הספקים שלך') + '</div></div>'; }).join('');
    return h + '<div class="pv-empty" id="pvNoHitS" hidden>לא נמצא ספק כזה.</div>';
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest && e.target.closest('[data-sd]'); if (!b || !host() || !host().contains(b)) return;
    const a = b.dataset.sd;
    if (a === 'home') { P.home = b.dataset.v; render(); window.scrollTo(0, 0); }
    else if (a === 'dept') { P.sdDept = b.dataset.v || ''; render(); }
    else if (a === 'mkcode') { try { await savePr(n => { if (!n.supCode) n.supCode = newCode(); }); mainToast('נוצר קוד ספקים'); } catch (x) { mainToast('לא הצלחנו לשמור'); } render(); }
  });
  document.addEventListener('input', e => {
    if (!e.target || e.target.id !== 'pvSearchS') return; P.qs = e.target.value; const q = P.qs.trim().toLowerCase(); let n = 0;
    document.querySelectorAll('#prodHost .sd-item').forEach(x => { const on = !q || x.dataset.q.includes(q); x.hidden = !on; if (on) n++; });
    const nh = $('pvNoHitS'); if (nh) nh.hidden = !q || n > 0;
  });

  function cardsSection(pid) {
    const ids = crewOfProd(pid).map(x => x.id);
    const linkCard = '<div class="pv-card pv-row" style="margin-top:12px"><div><b>ספק שלא באפליקציה?</b><div class="pv-mu">שלחו לו קישור, והוא ממלא את כרטיס הספק בעצמו</div></div>' + linkBtn('', '', '📲 שליחה בוואטסאפ', 'pri') + '</div>';
    if (!ids.length) return linkCard;
    const full = ids.filter(id => P.cards[id] && !P.cards[id]._locked && !missingOf(P.cards[id]).length).length;
    return '<div class="pv-row" style="margin:16px 2px 8px"><h3>כרטיסי ספק</h3><span class="pv-mu">' + full + ' מתוך ' + ids.length + ' מלאים</span></div>' + ids.map(id => cardView(id, P.cards[id])).join('') + linkCard;
  }
  // data/users/{me}/lists/bankseen/{crew} = {seen, ok, at}: the bank details I last saw, and the ones I checked by phone
  P.bankSeen = {}; P.bankLive = false;
  const bankRef = cid => P.db.doc('data/users/' + P.me + '/lists/bankseen/' + cid);
  function startBankSubs() {
    if (!FB) return;
    sub('bankseen', () => P.db.collection('data/users/' + P.me + '/lists/bankseen').onSnapshot(s => { const o = {}; docs(s).forEach(d => o[d.id] = d); P.bankSeen = o; P.bankLive = !(s.metadata && s.metadata.fromCache); Object.keys(P.cards).forEach(noteBank); soon(); }, () => { }));
  }
  const hasBank = c => !!(c && !c._locked && c.bank && c.branch && c.acct);
  const bankId = c => [c.bank, c.branch, c.acct].map(v => String(v).trim().replace(/[\s-]/g, '')).join('-');
  function noteBank(cid) {
    const c = P.cards[cid]; if (!FB || !P.bankLive || isManual(cid) || !hasBank(c) || P.bankSeen[cid]) return;
    const d = { seen: bankId(c), ok: '', at: Date.now() }; P.bankSeen[cid] = Object.assign({ id: cid }, d); bankRef(cid).set(d).catch(() => { });
  }
  const bankChanged = (cid, c) => FB && !isManual(cid) && hasBank(c) && !!P.bankSeen[cid] && P.bankSeen[cid].seen !== bankId(c);
  function bankNote(cid, c) {
    if (!FB || isManual(cid) || !hasBank(c) || !P.bankSeen[cid]) return '';
    const r = P.bankSeen[cid], cur = bankId(c), b = '<button class="pv-btn" data-bank="' + esc(cid) + '" data-v="' + esc(cur) + '">אימתתי את הבנק בטלפון</button>';
    if (r.seen !== cur) return '<div class="pv-note fix"><b>פרטי הבנק השתנו.</b> ' + esc('עכשיו: בנק ' + (BANK[c.bank] || '') + ' (' + c.bank + ') · סניף ' + c.branch + ' · חשבון ' + c.acct + '. קודם: ' + r.seen + '.') + ' לפני שמשלמים, מתקשרים לספק במספר שכבר הכרתם, לא במספר שבכרטיס.</div><div class="pv-act">' + b + '</div>';
    if (r.ok === cur) return '<div class="pv-mu">✓ הבנק אומת ב־' + new Date(r.at).toLocaleDateString('he-IL') + '</div>';
    return '<div class="pv-mu">הבנק עוד לא אומת בטלפון</div><div class="pv-act">' + b + '</div>';
  }
  function bankBox() {
    const l = Object.keys(P.crew).filter(cid => bankChanged(cid, P.cards[cid])); if (!l.length) return '';
    return '<div class="pv-card bank-chg"><h3>שינוי בפרטי בנק (' + l.length + ')</h3>' + l.map(cid => '<div class="rq-pr"><b>' + esc(P.cards[cid].name || crewName(cid)) + '</b>' + bankNote(cid, P.cards[cid]) + '</div>').join('') + '</div>';
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest && e.target.closest('[data-bank]'); if (!b || !host() || !host().contains(b)) return;
    const cid = b.dataset.bank, c = P.cards[cid]; if (!hasBank(c) || bankId(c) !== b.dataset.v) { render(); return; }
    b.disabled = true; const d = { seen: b.dataset.v, ok: b.dataset.v, at: Date.now() };
    try { await bankRef(cid).set(d); P.bankSeen[cid] = Object.assign({ id: cid }, d); mainToast('סומן שהבנק אומת'); } catch (x) { mainToast('לא הצלחנו לשמור'); }
    render();
  });
  function homeDocAlerts() {
    const items = []; Object.keys(P.crew).forEach(cid => { const c = P.cards[cid]; if (c && !c._locked) docAlerts(c).forEach(a => items.push({ n: c.name || crewName(cid), a })); });
    if (!items.length) return '';
    return '<div class="pv-card"><h3 style="margin-bottom:6px">מסמכי ספקים לטיפול</h3>' + items.map(x => '<div class="pv-row" style="padding:4px 0"><span>' + esc(x.n) + ' · ' + esc(x.a.name) + '</span><span class="pv-pill ' + x.a.e.s + '">' + esc(x.a.e.txt) + '</span></div>').join('') + '</div>';
  }

  document.addEventListener('click', async e => {
    const H = host(); if (!H) return; const b = e.target.closest && e.target.closest('[data-sp]'); if (!b || !H.contains(b)) return;
    const a = b.dataset.sp; P.supMsg = '';
    switch (a) {
      case 'edit': P.supMode = 'mine'; P.supEdit = true; P.supDraft = JSON.parse(JSON.stringify((P.sup && P.sup.card) || { name: myName(), docs: {}, packs: [] })); P.supDraft.docs = P.supDraft.docs || {}; P.supDraft.packs = P.supDraft.packs || []; P.supFiles = {}; render(); window.scrollTo(0, 0); break;
      case 'close': P.supEdit = false; P.supDraft = null; P.supFiles = {}; P.supMode = 'mine'; render(); window.scrollTo(0, 0); break;
      case 'addPack': P.supDraft.packs.push({ name: '', price: '' }); render(); break;
      case 'delPack': P.supDraft.packs.splice(+b.dataset.i, 1); render(); break;
      case 'rmDoc': { const t = b.dataset.t; delete P.supDraft.docs[t]; P.supFiles[t] = null; render(); break; }
      case 'save': if (P.busy) break; P.busy = true; render();
        if (P.supMode === 'manual') { try { await saveManual(); P.supEdit = false; P.supDraft = null; P.supMode = 'mine'; mainToast('הספק נשמר'); } catch (err) { P.supMsg = 'לא הצלחנו לשמור. בדקו חיבור ונסו שוב.'; } P.busy = false; render(); window.scrollTo(0, 0); break; }
        try { await saveSup(); P.supEdit = false; P.supDraft = null; mainToast('כרטיס הספק נשמר ושותף מוצפן'); if (P.invite && P.inviteFrom && !P.inviteFrom.bad && !((P.join && P.join.list) || []).some(x => x.owner === P.inviteFrom.owner)) await joinInvite(); } catch (err) { P.supMsg = 'לא הצלחנו לשמור. בדקו חיבור ונסו שוב.'; }
        P.busy = false; render(); window.scrollTo(0, 0); break;
      case 'dl': {
        const cid = b.dataset.c, t = b.dataset.t; b.disabled = true; b.textContent = 'פותח…';
        try {
          const f = await openFile(cid, t);
          if (/^image\//.test(f.mime)) { if (P.preview) URL.revokeObjectURL(P.preview.url); P.preview = { c: cid, name: f.name, url: URL.createObjectURL(b64Blob(f.data, f.mime)) }; render(); }
          const dls = await claude.use('downloads');
          if (dls) { try { await dls.save({ filename: f.name, data: b64Blob(f.data, f.mime) }); } catch (x) { } }
          else if (!/^image\//.test(f.mime)) mainToast('ההורדה לא זמינה כאן');
        } catch (err) { mainToast(err && /[א-ת]/.test(err.message) ? err.message : 'לא הצלחנו לפתוח את המסמך'); }
        b.disabled = false; render(); break;
      }
      case 'closePrev': if (P.preview) URL.revokeObjectURL(P.preview.url); P.preview = null; render(); break;
    }
  });

  /* ---------- the client side of a production: deal, payments, profit, tasks ----------
     data/users/{me}/lists/deal/{pid} — private to the producer */
  const VAT = 0.18;
  P.deals = {}; P.dealPend = {}; P.side = 'sum'; P.showDone = false;
  const dealPath = pid => 'data/users/' + P.me + '/lists/deal/' + safe(pid);
  const TASK_TPL = ['שליחת הצעת מחיר ללקוח', 'אישור הלקוח על ההצעה', 'גביית מקדמה', 'ביטוח הפקה', 'רישיון צילום ואישורי לוקיישן', 'סגירת צוות ושליחת קוד ההפקה', 'שליחת דף יום לצוות', 'אישור ימי הצוות', 'מסירת חומרים ללקוח', 'הוצאת חשבונית ללקוח', 'גביית יתרה', 'תשלום לספקים'];
  function dealOf(pid) { return P.deals[pid] || (P.deals[pid] = { client: { name: '', contact: '', phone: '', email: '' }, quote: [], pays: [], tasks: [], notes: '' }); }
  function startDealSubs() {
    sub('deals', () => P.db.collection('data/users/' + P.me + '/lists/deal').onSnapshot(s => {
      docs(s).forEach(d => { const pid = d.pid; if (!pid || P.dealPend[pid]) return; const x = Object.assign({}, d); delete x.id; P.deals[pid] = JSON.parse(JSON.stringify(x)); }); soon();
    }, () => { }));
  }
  const dealT = {};
  function saveDealSoon(pid) {
    P.dealPend[pid] = true; clearTimeout(dealT[pid]);
    dealT[pid] = setTimeout(async () => { const d = JSON.parse(JSON.stringify(dealOf(pid))); d.pid = pid; d.at = Date.now();
      try { await P.db.doc(dealPath(pid)).set(d); } catch (e) { mainToast('לא נשמר. בדקו חיבור'); } P.dealPend[pid] = false; }, 700);
  }
  const quoteTotal = d => (d.quote || []).reduce((n, q) => n + Math.round(num(q.qty || 1) * num(q.price)), 0);
  function prodCost(pid) {
    let fore = 0, act = 0; const planned = new Set();
    plansOf(pid).forEach(d => { const t = planTotals(d); fore += t.fore; act += t.act; planned.add(d.day); });
    allMyReps().forEach(r => { if (r.pid === pid && !r._locked && !planned.has(r.day) && repOk(r)) { fore += r.total || 0; act += r.total || 0; } });
    return { fore, act };
  }
  function money2(d) {
    const rev = quoteTotal(d), paid = (d.pays || []).filter(p => p.paid).reduce((n, p) => n + num(p.amt), 0);
    const today = todayKey(), over = (d.pays || []).filter(p => !p.paid && p.due && p.due < today);
    return { rev, paid, open: Math.max(0, rev - paid), over, overSum: over.reduce((n, p) => n + num(p.amt), 0) };
  }
  function autoTasks(pid) {
    const out = [], today = todayKey(), tom = (() => { const t = new Date(today + 'T12:00:00'); t.setDate(t.getDate() + 1); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); })();
    const wait = allMyReps().filter(r => r.pid === pid && !r._locked && pSt(r) === 'wait').length;
    if (wait) out.push({ txt: wait + ' ימי צוות ממתינים לאישור שלך', go: 'wait', s: 'wait' });
    const ids = crewOfProd(pid), noCard = ids.filter(x => !P.cards[x.id]).length;
    if (noCard) out.push({ txt: noCard + ' אנשי צוות עוד לא מילאו כרטיס ספק', go: 'crew', s: 'wait' });
    ids.forEach(x => { const c = P.cards[x.id]; if (c && !c._locked) docAlerts(c).forEach(a => out.push({ txt: (c.name || x.name) + ': ' + a.name + ' ' + a.e.txt, go: 'crew', s: a.e.s })); });
    plansOf(pid).forEach(d => { if ((d.day === today || d.day === tom) && !d.pub) out.push({ txt: 'דף היום ל־' + dayLabel(d.day).greg + ' עוד לא נשלח לצוות', plan: d.id, s: 'fix' }); });
    const m = money2(dealOf(pid)); m.over.forEach(p => out.push({ txt: 'תשלום מהלקוח באיחור: ' + (p.name || 'תשלום') + ' ' + money(num(p.amt)), side: 'client', s: 'fix' }));
    if (!m.rev) out.push({ txt: 'עוד לא הוזן מחיר ללקוח, אז אי אפשר לחשב רווח', side: 'client', s: 'wait' });
    return out;
  }
  function myTasks(pid, onlyOpen) { return (dealOf(pid).tasks || []).map((t, i) => Object.assign({ i }, t)).filter(t => !onlyOpen || !t.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')); }
  function dueTxt(due) { if (!due) return ''; const t = todayKey(); if (due < t) return { c: 'fix', t: 'באיחור · ' + due.split('-').reverse().slice(0, 2).join('.') }; if (due === t) return { c: 'wait', t: 'היום' }; return { c: 'ok', t: due.split('-').reverse().slice(0, 2).join('.') }; }

  function mainSeg() {
    const S = P.side, pid = P.sel, n = autoTasks(pid).length + myTasks(pid, true).length;
    const b = (v, l) => '<button data-dl="side" data-v="' + v + '" aria-pressed="' + (S === v) + '">' + l + '</button>';
    return '<div class="pv-seg dl-main" role="group" aria-label="אזור">' + b('sum', 'סיכום') + b('client', 'לקוח') + b('crew', 'צוות') + b('tasks', 'משימות' + (n ? ' (' + n + ')' : '')) + '</div>';
  }
  function sideView() { return P.side === 'client' ? clientView() : P.side === 'tasks' ? tasksView() : sumView(); }
  function sumView() {
    const pid = P.sel, d = dealOf(pid), m = money2(d), c = prodCost(pid), prof = m.rev - c.fore, pc = m.rev ? Math.round(prof / m.rev * 100) : 0;
    let h = '<div class="pv-card"><div class="pv-mu">רווח צפוי בהפקה</div><div class="pv-big" style="color:' + (m.rev ? (prof >= 0 ? '#0E8A5C' : '#CF2F57') : 'inherit') + '">' + (m.rev ? (prof < 0 ? '−' : '') + money(Math.abs(prof)) : '—') + '</div>' +
      (m.rev ? '<div class="pv-mu"><bdi dir="ltr">' + pc + '%</bdi> מהמחיר ללקוח</div>' : '<div class="pv-mu">מזינים בלשונית "לקוח" כמה ההפקה עולה ללקוח, והרווח מחושב לבד.</div>');
    const max = Math.max(m.rev, c.fore, 1);
    h += '<div class="dl-bars"><div><span>מחיר ללקוח</span><i style="width:' + (m.rev / max * 100).toFixed(1) + '%;background:#0E8A5C"></i><b>' + money(m.rev) + '</b></div>' +
      '<div><span>עלויות צפויות</span><i style="width:' + (c.fore / max * 100).toFixed(1) + '%;background:' + ACC + '"></i><b>' + money(c.fore) + '</b></div>' +
      '<div><span>עלויות בפועל עד עכשיו</span><i style="width:' + (c.act / max * 100).toFixed(1) + '%;background:#B9C0CC"></i><b>' + money(c.act) + '</b></div></div>';
    h += '<div class="pv-mu" style="margin-top:6px">העלויות: ימי הצילום שתכננת (לפי בפועל כשיש), ועוד ימי צוות שנשלחו בלי תכנון. הכל לפני מע״מ.</div></div>';
    h += '<div class="pv-tiles"><div class="pv-tile ok"><small>גבית מהלקוח</small><b>' + money(m.paid) + '</b><i>מתוך ' + money(m.rev) + '</i></div><div class="pv-tile ' + (m.overSum ? 'wait' : '') + '"><small>יתרה לגבייה</small><b>' + money(m.open) + '</b><i>' + (m.overSum ? money(m.overSum) + ' באיחור' : 'אין איחורים') + '</i></div><div class="pv-tile"><small>ימי צילום</small><b>' + plansOf(pid).length + '</b><i>בתכנון</i></div></div>';
    const auto = autoTasks(pid), mine = myTasks(pid, true).slice(0, 4);
    h += '<div class="pv-card"><div class="pv-row" style="margin-bottom:6px"><h3>מה עכשיו</h3><button class="pv-btn ghost" data-dl="side" data-v="tasks">כל המשימות ←</button></div>';
    if (!auto.length && !mine.length) h += '<div class="pv-mu">אין משימות פתוחות. 👌</div>';
    h += auto.map(t => autoRow(t)).join('') + mine.map(t => taskRow(pid, t, true)).join('') + '</div>';
    return h;
  }
  function autoRow(t) { return '<button class="dl-auto ' + t.s + '" data-dl="go" data-go="' + esc(t.go || '') + '" data-side="' + esc(t.side || '') + '" data-plan="' + esc(t.plan || '') + '"><span>' + esc(t.txt) + '</span><span class="pv-mu">←</span></button>'; }
  function taskRow(pid, t, compact) {
    const du = dueTxt(t.due);
    return '<div class="dl-task' + (t.done ? ' done' : '') + '"><label><input type="checkbox" data-dl="done" data-i="' + t.i + '"' + (t.done ? ' checked' : '') + '><span>' + esc(t.txt || 'משימה') + '</span></label>' +
      (du ? '<span class="pv-pill ' + du.c + '">' + esc(du.t) + '</span>' : '') + (compact ? '' : '<button class="pv-btn ghost" data-dl="editTask" data-i="' + t.i + '" aria-label="עריכה">✎</button>') + '</div>' +
      (!compact && P.editTask === t.i ? '<div class="pl-row"><label>משימה<input data-d="tasks.' + t.i + '.txt" value="' + esc(t.txt || '') + '"></label><div class="pl-g2"><label>עד תאריך<input type="date" data-d="tasks.' + t.i + '.due" value="' + esc(t.due || '') + '"></label><div class="pv-act" style="align-self:end;margin:0 0 8px"><button class="pv-btn ghost fix" data-dl="delTask" data-i="' + t.i + '">מחיקה</button><button class="pv-btn" data-dl="editTask" data-i="-1">סיום</button></div></div></div>' : '');
  }
  function tasksView() {
    const pid = P.sel, auto = autoTasks(pid), open = myTasks(pid, true), done = myTasks(pid).filter(t => t.done);
    let h = '';
    if (auto.length) h += '<div class="pv-card"><h3 style="margin-bottom:6px">מהמערכת</h3>' + auto.map(autoRow).join('') + '<div class="pv-mu" style="margin-top:6px">אלה מתעדכנות לבד ונעלמות כשמטפלים בהן.</div></div>';
    h += '<div class="pv-card"><h3 style="margin-bottom:6px">המשימות שלי</h3>' + (open.length ? open.map(t => taskRow(pid, t)).join('') : '<div class="pv-mu">אין משימות פתוחות.</div>') +
      '<div class="dl-add"><input id="dlNew" placeholder="משימה חדשה, למשל: לשלוח ללקוח קטעים לאישור" aria-label="משימה חדשה"><input type="date" id="dlNewDue" aria-label="עד תאריך"><button class="pv-btn pri" data-dl="addTask">הוספה</button></div>';
    if (!(dealOf(pid).tasks || []).length) h += '<button class="pv-btn" style="width:100%;margin-top:8px" data-dl="tpl">הוספת רשימת משימות מומלצת להפקה</button>';
    if (done.length) h += '<button class="pv-btn ghost" style="width:100%;margin-top:8px" data-dl="showDone">' + (P.showDone ? 'הסתרת מה שבוצע ▴' : 'בוצעו (' + done.length + ') ▾') + '</button>' + (P.showDone ? done.map(t => taskRow(pid, t)).join('') : '');
    return h + '</div>';
  }
  function clientView() {
    const pid = P.sel, d = dealOf(pid), c = d.client || {}, m = money2(d), f = (path, val, ex) => ' data-d="' + path + '" value="' + esc(val == null ? '' : val) + '"' + (ex || '');
    let h = '<div class="pv-card"><h3 style="margin-bottom:8px">הלקוח</h3><label>שם הלקוח או החברה<input' + f('client.name', c.name, ' placeholder="למשל: בנק דיסקונט · מחלקת שיווק"') + '></label>' +
      '<label>איש קשר<input' + f('client.contact', c.contact) + '></label><div class="pl-g2"><label>טלפון<input inputmode="tel"' + f('client.phone', c.phone) + '></label><label>אימייל<input type="email"' + f('client.email', c.email) + '></label></div>' +
      (c.phone ? '<a class="pv-btn" style="text-decoration:none;display:inline-flex" href="https://wa.me/' + esc(String(c.phone).replace(/\D/g, '').replace(/^0/, '972')) + '" target="_blank" rel="noopener">וואטסאפ ללקוח</a>' : '') + '</div>';
    h += '<div class="pv-card"><h3 style="margin-bottom:4px">מה הלקוח משלם</h3><div class="pv-mu" style="margin-bottom:8px">השורות של ההצעה, ותוספות שהלקוח אישר בדרך. לפני מע״מ.</div>' +
      (d.quote || []).map((q, i) => '<div class="pl-row"><label>מה<input' + f('quote.' + i + '.name', q.name, ' placeholder="למשל: יום צילום, עריכה, תוספת לוקיישן"') + '></label><div class="pl-g2"><label>כמות<input inputmode="decimal"' + f('quote.' + i + '.qty', q.qty, ' placeholder="1"') + '></label><label>מחיר ₪<input inputmode="decimal"' + f('quote.' + i + '.price', q.price) + '></label></div>' +
        '<div class="pl-foot"><b data-calc="q' + i + '">' + money(num(q.qty || 1) * num(q.price)) + '</b><button class="pv-btn ghost" data-dl="del" data-l="quote" data-i="' + i + '" aria-label="הסרה">✕</button></div></div>').join('') +
      '<button class="pv-btn" style="width:100%" data-dl="add" data-l="quote">+ שורה</button>' +
      '<div class="pv-lines"><div><span>סה״כ לפני מע״מ</span><b data-calc="qt">' + money(m.rev) + '</b></div><div><span>כולל מע״מ ' + Math.round(VAT * 100) + '%</span><b data-calc="qv">' + money(m.rev * (1 + VAT)) + '</b></div></div></div>';
    const today = todayKey();
    h += '<div class="pv-card"><h3 style="margin-bottom:4px">תשלומים מהלקוח</h3><div class="pv-mu" style="margin-bottom:8px">גבית ' + money(m.paid) + ' מתוך ' + money(m.rev) + ' · יתרה ' + money(m.open) + '</div>' +
      (d.pays || []).map((p, i) => { const late = !p.paid && p.due && p.due < today;
        return '<div class="pl-row' + (late ? ' dl-late' : '') + '"><div class="pl-g2"><label>שם<input' + f('pays.' + i + '.name', p.name, ' placeholder="למשל: מקדמה"') + '></label><label>סכום ₪<input inputmode="decimal"' + f('pays.' + i + '.amt', p.amt) + '></label></div>' +
          '<div class="pl-g2"><label>תאריך יעד<input type="date"' + f('pays.' + i + '.due', p.due) + '></label><label class="pl-chk" style="align-self:end;margin:0 0 10px"><input type="checkbox" data-d="pays.' + i + '.paid"' + (p.paid ? ' checked' : '') + '> התקבל</label></div>' +
          '<div class="pl-foot"><span>' + (p.paid ? '<span class="pv-pill ok">התקבל</span>' : late ? '<span class="pv-pill fix">באיחור</span>' : '<span class="pv-pill wait">פתוח</span>') + '</span><button class="pv-btn ghost" data-dl="del" data-l="pays" data-i="' + i + '" aria-label="הסרה">✕</button></div></div>'; }).join('') +
      '<div class="pv-act"><button class="pv-btn" data-dl="add" data-l="pays">+ תשלום</button>' + (m.rev && !(d.pays || []).length ? '<button class="pv-btn" data-dl="split">חלוקה: 50% מקדמה, 50% במסירה</button>' : '') + '</div></div>';
    h += '<div class="pv-card"><label>הערות על הלקוח וההסכם<textarea data-d="notes" placeholder="למשל: הלקוח אישר עד יום צילום אחד נוסף">' + esc(d.notes || '') + '</textarea></label></div>';
    return h;
  }
  function onDealField(e) {
    const el = e.target; if (!el || !el.dataset || !el.dataset.d || !host() || !host().contains(el) || !P.sel) return;
    const d = dealOf(P.sel); setPath(d, el.dataset.d, el.type === 'checkbox' ? el.checked : el.value); saveDealSoon(P.sel);
    if (el.type === 'checkbox' || (e.type === 'change' && el.type === 'date')) { const ae = document.activeElement; if (ae && ae.blur) ae.blur(); render(); return; }
    const H = host(), set = (k, v) => { const x = H.querySelector('[data-calc="' + k + '"]'); if (x) x.textContent = v; };
    (d.quote || []).forEach((q, i) => set('q' + i, money(num(q.qty || 1) * num(q.price)))); const r = quoteTotal(d); set('qt', money(r)); set('qv', money(r * (1 + VAT)));
  }
  document.addEventListener('input', onDealField); document.addEventListener('change', onDealField);
  document.addEventListener('click', e => {
    const H = host(); if (!H) return; const b = e.target.closest && e.target.closest('[data-dl]'); if (!b || !H.contains(b)) return;
    if (b.dataset.dl === 'done') return; // handled by the change event of the checkbox
    const pid = P.sel, d = pid ? dealOf(pid) : null, a = b.dataset.dl;
    switch (a) {
      case 'side': P.side = b.dataset.v; P.editTask = null; render(); break;
      case 'go': if (b.dataset.plan) { openPlan(b.dataset.plan); } else if (b.dataset.side) P.side = b.dataset.side; else { P.side = 'crew'; P.filter = b.dataset.go || 'wait'; } render(); window.scrollTo(0, 0); break;
      case 'add': d[b.dataset.l] = d[b.dataset.l] || []; d[b.dataset.l].push(b.dataset.l === 'quote' ? { name: '', qty: '', price: '' } : { name: '', amt: '', due: '', paid: false }); saveDealSoon(pid); render(); break;
      case 'del': d[b.dataset.l].splice(+b.dataset.i, 1); saveDealSoon(pid); render(); break;
      case 'split': { const r = quoteTotal(d), a1 = Math.round(r / 2); d.pays = [{ name: 'מקדמה', amt: String(a1), due: todayKey(), paid: false }, { name: 'יתרה במסירה', amt: String(r - a1), due: '', paid: false }]; saveDealSoon(pid); render(); break; }
      case 'addTask': { const t = ($('dlNew') || {}).value || ''; if (!t.trim()) { const x = $('dlNew'); if (x) x.focus(); break; } d.tasks = d.tasks || []; d.tasks.push({ txt: t.trim(), due: ($('dlNewDue') || {}).value || '', done: false, at: Date.now() }); saveDealSoon(pid); const ae = document.activeElement; if (ae && ae.blur) ae.blur(); render(); break; }
      case 'tpl': d.tasks = (d.tasks || []).concat(TASK_TPL.map(t => ({ txt: t, due: '', done: false, at: Date.now() }))); saveDealSoon(pid); render(); break;
      case 'editTask': P.editTask = +b.dataset.i === P.editTask || +b.dataset.i < 0 ? null : +b.dataset.i; { const ae = document.activeElement; if (ae && ae.blur) ae.blur(); } render(); break;
      case 'delTask': d.tasks.splice(+b.dataset.i, 1); P.editTask = null; saveDealSoon(pid); render(); break;
      case 'showDone': P.showDone = !P.showDone; render(); break;
    }
  });
  document.addEventListener('change', e => {
    const el = e.target; if (!el || !el.dataset || el.dataset.dl !== 'done' || !host() || !host().contains(el)) return;
    const d = dealOf(P.sel || el.closest('[data-pid]')?.dataset.pid); const t = d.tasks[+el.dataset.i]; if (!t) return; t.done = el.checked; t.doneAt = el.checked ? Date.now() : 0; saveDealSoon(P.sel); render();
  });
  function homeTodo() {
    const today = todayKey(), items = [];
    Object.entries((P.pr && P.pr.prods) || {}).forEach(([pid, p]) => { if (!p || p.archived) return; const d = P.deals[pid]; if (!d) return;
      (d.tasks || []).forEach(t => { if (!t.done && t.due && t.due <= today) items.push({ pid, p, txt: t.txt, due: t.due }); });
      (d.pays || []).forEach(x => { if (!x.paid && x.due && x.due < today) items.push({ pid, p, txt: 'תשלום מהלקוח באיחור: ' + (x.name || '') + ' ' + money(num(x.amt)), due: x.due }); }); });
    if (!items.length) return '';
    items.sort((a, b) => a.due.localeCompare(b.due));
    return '<div class="pv-card"><h3 style="margin-bottom:6px">להיום ובאיחור</h3>' + items.slice(0, 8).map(x => { const du = dueTxt(x.due); return '<button class="dl-auto ' + du.c + '" data-pv="sel" data-id="' + esc(x.pid) + '"><span><b>' + esc(x.p.name) + '</b> · ' + esc(x.txt) + '</span><span class="pv-pill ' + du.c + '">' + esc(du.t) + '</span></button>'; }).join('') + '</div>';
  }

  /* ---------- invite link, sending the card, and requests for details ----------
     req/{producer}/r/{crew} — "please fill / update your supplier card" (no personal data in it) */
  const APP_URL = '';
  P.reqs = {}; P.reqIn = {}; P.invite = null; P.inviteFrom = null; P.sendOpen = false; P.allPr = null; P.prQ = '';
  const joinLink = code => (FB || FBC) ? new URL(FB ? '../' : './', location.href).href.split('#')[0] + '#join=' + code : '';
  const joinMsg = (head, label, code) => head + (joinLink(code) ? '\nלהצטרפות בלחיצה אחת:\n' + joinLink(code) : '') + '\n\n' + label + ':\n' + code;
  const invLink = code => (FB || FBC) ? new URL(FB ? '../s/' : 's/', location.href).href + '#' + code : APP_URL + '#sup-' + code;
  (function readInvite() { if (FB || FBC) return; const m = /^#sup-([A-Z0-9]{6})$/i.exec(location.hash || ''); if (!m) return; P.invite = m[1].toUpperCase();
    try { localStorage.setItem('space', 'crew'); } catch (e) { } P.space = 'crew'; document.documentElement.classList.add('invite', 'in-prod'); })();
  async function loadInvite() {
    if (!P.invite) return;
    try { const s = await P.db.doc('code/' + P.invite).get(); if (s.exists) P.inviteFrom = { owner: s.data().owner, name: s.data().oname || 'המפיק', logo: '' }; } catch (e) { }
    if (!P.inviteFrom) P.inviteFrom = { bad: true };
    render();
  }
  function startReqSubs() {
    sub('reqmine', () => P.db.collection('req/' + P.me + '/r').onSnapshot(s => { const o = {}; docs(s).forEach(d => o[d.id] = d); P.reqs = o; soon(); }, () => { }));
  }
  function watchReqOf(o) { sub('req:' + o, () => P.db.doc('req/' + o + '/r/' + P.me).onSnapshot(s => { P.reqIn[o] = s.exists ? s.data() : null; soon(); }, () => { })); }
  const cardAt = () => (P.sup && P.sup.at) || 0;
  function openReqs() { return Object.entries(P.reqIn).filter(([, r]) => r && r.at > cardAt()).map(([o, r]) => ({ o, r, pr: P.prOf[o] })); }

  function inviteBanner() {
    if (!P.invite) return '';
    const f = P.inviteFrom; if (!f) return '<div class="pv-card pv-empty">טוען הזמנה…</div>';
    if (f.bad) return '<div class="pv-card"><b>קישור ההזמנה לא תקין או שפג.</b><div class="pv-mu">בקשו מהמפיק קישור חדש.</div><button class="pv-btn ghost" data-rq="dropInv">סגירה</button></div>';
    const joined = ((P.join && P.join.list) || []).some(x => x.owner === f.owner);
    return '<div class="pv-hero rq-inv"><div class="sp-brand">' + (f.logo ? logoImg(f.logo, 'big') : '') + '<div><h2>' + esc(f.name) + '</h2><p>' + (joined ? 'הכרטיס שלך כבר אצלו ✓' : 'מבקש שתמלאו כרטיס ספק') + '</p></div></div>' +
      (joined ? '<button class="pv-w" data-rq="dropInv">סגירה</button>' : '<p style="margin-top:8px">ממלאים פעם אחת: פרטי עסק, בנק, תעריף, ציוד ומסמכים. הכל עובר מוצפן אל ' + esc(f.name) + '.</p><button class="pv-w" data-rq="fillInv">' + (P.sup && P.sup.card ? 'שליחת הכרטיס שלי' : 'מילוי כרטיס ספק') + '</button>') + '</div>';
  }
  function reqBanners() {
    return openReqs().map(({ o, r, pr }) => '<div class="pv-card rq-ask"><div class="sp-brand">' + (pr && safeLogo(pr.logo) ? logoImg(pr.logo) : '') + '<div><b>' + esc((pr && pr.name) || 'מפיק') + ' מבקש ' + (P.sup && P.sup.card ? 'לעדכן את כרטיס הספק' : 'את כרטיס הספק שלך') + '</b>' +
      ((r.missing || []).length ? '<div class="pv-mu">חסר: ' + esc(r.missing.join(', ')) + '</div>' : '') + '</div></div><button class="pv-btn pri" style="width:100%;margin-top:10px" data-sp="edit">' + (P.sup && P.sup.card ? 'עדכון הכרטיס' : 'מילוי כרטיס ספק') + '</button></div>').join('');
  }
  function sendPanel() {
    if (!P.sendOpen) return '';
    return '<div class="pv-card"><div class="pv-row"><h3>שליחת הכרטיס למפיק</h3><button class="pv-btn ghost" data-rq="sendClose">✕</button></div>' +
      '<p style="margin-top:6px">בקשו מהמפיק את קוד הספקים שלו, והכניסו אותו בשדה ההצטרפות למטה. לפני השליחה תראו את השם ואת חשבון הגוגל שלו.</p>' +
      '<div class="pv-mu" style="margin-top:8px">🔒 הכרטיס עובר מוצפן, רק אחרי שהמפיק מאשר אתכם.</div></div>';
  }
  async function sendReq(cid) {
    const c = P.cards[cid]; const missing = !c ? [] : (c._locked ? [] : missingOf(c).concat(docAlerts(c).map(a => a.name + ' (' + a.e.txt + ')')));
    await P.db.doc('req/' + P.me + '/r/' + cid).set({ at: Date.now(), missing });
  }
  function reqButton(cid, c) {
    const need = !c || (!c._locked && (missingOf(c).length || docAlerts(c).length));
    if (!need) return '';
    const r = P.reqs[cid], pending = r && (!c || (c._at || 0) < r.at);
    const phone = c && !c._locked && c.phone;
    return '<div class="pv-act rq-btns">' + (pending ? '<span class="pv-pill wait">בקשה נשלחה ' + esc(new Date(r.at).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })) + '</span>' : '') +
      '<button class="pv-btn" data-rq="ask" data-c="' + esc(cid) + '">' + (pending ? 'שליחה שוב' : (c ? 'בקשת השלמת פרטים' : 'בקשת כרטיס ספק')) + '</button>' +
      (phone ? '<a class="pv-btn" style="text-decoration:none" href="https://wa.me/' + esc(String(phone).replace(/\D/g, '').replace(/^0/, '972')) + '?text=' + encodeURIComponent('היי, אפשר לעדכן את כרטיס הספק שלך באפליקציית על הסט? ' + APP_URL) + '" target="_blank" rel="noopener">תזכורת בוואטסאפ</a>' : '') + '</div>';
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest && e.target.closest('[data-rq]'); if (!b || !host() || !host().contains(b)) return;
    const a = b.dataset.rq;
    if (a === 'ask') { b.disabled = true; try { await sendReq(b.dataset.c); mainToast('הבקשה נשלחה. היא תופיע לאיש הצוות באפליקציה'); } catch (x) { mainToast('לא הצלחנו לשלוח'); } render(); }
    else if (a === 'dropInv') { P.invite = null; P.inviteFrom = null; document.documentElement.classList.remove('invite'); try { if (location.hash) location.hash = ''; } catch (x) { } render(); }
    else if (a === 'fillInv') {
      if (P.sup && P.sup.card && !missingOf(P.sup.card).length) { await joinInvite(); }
      else { P.supEdit = true; P.supDraft = JSON.parse(JSON.stringify((P.sup && P.sup.card) || { name: myName(), docs: {}, packs: [] })); P.supDraft.docs = P.supDraft.docs || {}; P.supDraft.packs = P.supDraft.packs || []; P.supFiles = {}; render(); window.scrollTo(0, 0); }
    }
    else if (a === 'send') { P.sendOpen = true; render(); }
    else if (a === 'sendClose') { P.sendOpen = false; render(); }
  });
  document.addEventListener('input', e => { if (e.target && e.target.id === 'rqPrQ') { P.prQ = e.target.value; const pos = e.target.selectionStart; render(); const n = $('rqPrQ'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (x) { } } } });
  async function joinInvite() {
    if (!P.invite || !P.inviteFrom || P.inviteFrom.bad) return;
    try { await joinByCode(P.invite, (P.sup && P.sup.card && P.sup.card.name) || myName()); mainToast('הבקשה נשלחה ל' + P.inviteFrom.name + '. ממתין לאישור'); }
    catch (x) { mainToast(x && /[א-ת]/.test(x.message) ? x.message : 'לא הצלחנו לשלוח'); }
    render();
  }

  /* ---------- suppliers the producer keeps by hand (not in the app) ----------
     data/users/{me}/lists/msup/{id}, files in data/users/{me}/lists/msupf/{id}__{type} — private to the producer */
  P.msup = {}; P.supMode = 'mine'; P.supEditId = null;
  const isManual = id => String(id || '').startsWith('m:');
  function startManualSubs() {
    sub('msup', () => P.db.collection('data/users/' + P.me + '/lists/msup').onSnapshot(s => {
      Object.keys(P.cards).forEach(k => { if (isManual(k)) delete P.cards[k]; });
      const o = {}; docs(s).forEach(d => { o[d.id] = d; if (d.card) P.cards['m:' + d.id] = Object.assign({}, d.card, { _at: d.at, _manual: true }); });
      P.msup = o; soon();
    }, () => { }));
  }
  const manualIds = () => Object.keys(P.msup).map(id => 'm:' + id);
  async function ensureSupCode() { if (P.pr && P.pr.supCode) return P.pr.supCode; let c = ''; await savePr(n => { if (!n.supCode) n.supCode = newCode(); c = n.supCode; }); return c || (P.pr && P.pr.supCode); }
  function inviteText(code, name) { return 'היי' + (name ? ' ' + name : '') + ', אשמח שתמלא/י כרטיס ספק אצל ' + ((P.pr && P.pr.name) || 'ההפקה') + ' באפליקציית על הסט. ממלאים פעם אחת, והכל מוצפן:\n' + invLink(code); }
  function openManualEditor(id, seed) {
    P.supMode = 'manual'; P.supEditId = id; P.supEdit = true; P.supFiles = {}; P.supMsg = '';
    const cur = P.msup[id] && P.msup[id].card;
    P.supDraft = JSON.parse(JSON.stringify(cur || Object.assign({ name: '', docs: {}, packs: [] }, seed || {})));
    P.supDraft.docs = P.supDraft.docs || {}; P.supDraft.packs = P.supDraft.packs || [];
    render(); window.scrollTo(0, 0);
  }
  async function saveManual() {
    const id = P.supEditId, base = 'data/users/' + P.me + '/lists/';
    for (const [t, f] of Object.entries(P.supFiles)) {
      if (f === null) { try { await P.db.doc(base + 'msupf/' + id + '__' + t).delete(); } catch (e) { } continue; }
      await P.db.doc(base + 'msupf/' + id + '__' + t).set(f);
    }
    const c = JSON.parse(JSON.stringify(P.supDraft)); const at = Date.now();
    await P.db.doc(base + 'msup/' + id).set({ card: c, at });
    P.msup[id] = { id, card: c, at }; P.cards['m:' + id] = Object.assign({}, c, { _at: at, _manual: true });
    P.supFiles = {};
  }
  function linkBtn(ph, name, label, cls) {
    const code = P.pr && P.pr.supCode;
    if (!code) return '<button class="pv-btn ' + (cls || '') + '" data-ms="mk">' + esc(label) + '</button>';
    return '<a class="pv-btn ' + (cls || '') + '" style="text-decoration:none" href="https://wa.me/' + esc(ph || '') + '?text=' + encodeURIComponent(inviteText(code, name)) + '" target="_blank" rel="noopener">' + esc(label) + '</a>';
  }
  // asking an outside supplier for details: a ready WhatsApp message (works with no app), or the app link
  function askText(c) {
    const nm = c && c.name ? ' ' + String(c.name).split(' ')[0] : '';
    return 'היי' + nm + ', כדי שנוכל לשבץ ולשלם בזמן, אשמח לפרטים הבאים:\n' +
      '1. שם מלא או שם העסק\n2. טלפון ואימייל\n3. סוג עוסק (מורשה / פטור / חברה)\n4. ח״פ או ת״ז\n5. בנק, סניף ומספר חשבון\n6. תפקיד ותעריף יומי (לפני מע״מ)\n7. ציוד שברשותך וחבילות ציוד עם מחיר\n' +
      'ובתמונה או PDF: אישור ניהול חשבון בנק, אישור ניהול ספרים, אישור ניכוי מס במקור.\nתודה! ' + ((P.pr && P.pr.name) || '');
  }
  function askBox(c) {
    const ph = c && c.phone ? String(c.phone).replace(/\D/g, '').replace(/^0/, '972') : '';
    return '<div class="pv-card ms-ask"><div class="pv-act" style="margin:0">' +
      '<a class="pv-btn pri" style="text-decoration:none" href="https://wa.me/' + esc(ph) + '?text=' + encodeURIComponent(askText(c)) + '" target="_blank" rel="noopener">💬 בקשת הפרטים בוואטסאפ</a>' +
      linkBtn(ph, c && c.name ? String(c.name).split(' ')[0] : '', FB ? '📲 קישור לטופס (בלי אפליקציה)' : '📲 קישור למילוי באפליקציה') + '</div>' +
      '<div class="pv-mu" style="margin-top:8px">' + (FB ? '📲 הספק ממלא טופס בדפדפן, בלי אפליקציה ובלי התחברות, והכרטיס נכנס לכאן לבד. 💬 או שהוא עונה בוואטסאפ ואת הפרטים מעתיקים.' : '💬 עובד לכל אחד: הוא עונה בוואטסאפ, ואת הפרטים מעתיקים לכאן. 📲 הקישור מתאים רק למי שיש לו חשבון Claude והרשאה לדף') + (ph ? '' : '. כתבו טלפון למעלה, והוואטסאפ ייפתח ישר אליו') + '.</div></div>';
  }
  function manualButtons(cid, c) {
    const id = cid.slice(2), ph = c && c.phone ? String(c.phone).replace(/\D/g, '').replace(/^0/, '972') : '';
    return '<div class="pv-act rq-btns"><button class="pv-btn" data-ms="edit" data-id="' + esc(id) + '">עריכת פרטים</button>' +
      '<a class="pv-btn" style="text-decoration:none" href="https://wa.me/' + esc(ph) + '?text=' + encodeURIComponent(askText(c)) + '" target="_blank" rel="noopener">💬 בקשת פרטים בוואטסאפ</a>' +
      '<button class="pv-btn ghost fix" data-ms="del" data-id="' + esc(id) + '">מחיקה</button></div>';
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest && e.target.closest('[data-ms]'); if (!b || !host() || !host().contains(b)) return;
    const a = b.dataset.ms;
    if (a === 'new') openManualEditor(nid());
    else if (a === 'edit') openManualEditor(b.dataset.id);
    else if (a === 'del') {
      if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'לחצו שוב למחיקה'; return; }
      const id = b.dataset.id; try { await P.db.doc('data/users/' + P.me + '/lists/msup/' + id).delete(); for (const [t] of DOCS) { try { await P.db.doc('data/users/' + P.me + '/lists/msupf/' + id + '__' + t).delete(); } catch (x) { } } } catch (x) { }
      delete P.msup[id]; delete P.cards['m:' + id]; mainToast('הספק נמחק'); render();
    }
    else if (a === 'mk') { b.disabled = true; try { await ensureSupCode(); mainToast('הקישור מוכן. לחצו שוב לשליחה'); } catch (x) { mainToast('לא הצלחנו ליצור קישור'); } render(); }
  });

  /* ---------- Firebase producer page: public card for the supplier form, and its inbox ----------
     pub/{supCode}                      — what the public form shows: name, logo, and the producer's public key
     inbox/{producer}/r/{id}, /f/{id}__t — what a supplier sent from the form, sealed to the producer only */
  async function syncPub() {
    if (!FB || P.ready !== true || !P.pr || !P.pr.supCode) return;
    const want = { owner: P.me, name: P.pr.name || '', logo: safeLogo(P.pr.logo) || '', pub: K.pub, code: P.pr.supCode, email: myMail() };
    const key = JSON.stringify(want); if (P.pubKey === key) return;
    try { await P.db.doc('pub/' + P.pr.supCode).set(want); P.pubKey = key; } catch (e) { }
  }
  const inAad = (owner, id, ver) => ['in', owner, id, ver].join('|');
  P.inq = []; let inSq = 0, inBusy = false;
  function startInbox() {
    if (!FB) return;
    sub('inbox', () => P.db.collection('inbox/' + P.me + '/r').onSnapshot(s => { readInbox(docs(s)); }, () => { }));
  }
  const IN_TXT = ['name', 'phone', 'email', 'area', 'btype', 'bid', 'bank', 'branch', 'acct', 'role', 'rate', 'role2', 'rate2', 'gear', 'notes'];
  const IN_MIME = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
  const short = (v, n) => typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, n) : '';
  // only the fields the form really has, as plain text
  function cleanCard(c) {
    const o = { docs: {}, packs: [] }; if (!c || typeof c !== 'object') return null;
    IN_TXT.forEach(k => o[k] = short(c[k], k === 'gear' || k === 'notes' ? 3000 : 200));
    (Array.isArray(c.packs) ? c.packs : []).slice(0, 30).forEach(p => { if (p) o.packs.push({ name: short(p.name, 200), price: short(p.price, 20) }); });
    DOCS.forEach(([t]) => { const m = c.docs && c.docs[t]; if (m) o.docs[t] = { name: short(m.name, 200), mime: short(m.mime, 60), size: Number(m.size) || 0, exp: /^\d{4}-\d\d-\d\d$/.test(m.exp || '') ? m.exp : '', at: Number(m.at) || 0 }; });
    return o;
  }
  async function readInbox(list) {
    const n = ++inSq, out = [];
    for (const d of list.slice(0, 200)) { const card = cleanCard(await unseal(d.enc, inAad(P.me, d.id, d.ver))); out.push({ id: d.id, ver: d.ver, at: Number(d.at) || 0, card, ok: (P.inq.find(x => x.id === d.id) || {}).ok }); }
    if (n !== inSq) return; P.inq = out; soon();
  }
  const digits = v => String(v || '').replace(/\D/g, '').replace(/^0+/, '');
  function sameSupplier(c) { return Object.values(P.cards).filter(x => x && !x._locked && ((digits(c.bid) && digits(x.bid) === digits(c.bid)) || (digits(c.phone) && digits(x.phone).replace(/^972/, '') === digits(c.phone).replace(/^972/, '')) || (c.name.trim() && String(x.name || '').trim() === c.name.trim()))); }
  const bankOf = c => [c.bank, c.branch, c.acct].map(digits).join('-');
  function inboxBox() {
    if (!P.inq.length) return '';
    return '<div class="pv-card rq-ask"><h3>כרטיסי ספק שמחכים לאישור (' + P.inq.length + ')</h3><div class="pv-mu">כל מי שיש לו קישור לטופס יכול למלא אותו. לפני שמאשרים, מתקשרים לספק במספר שאתם כבר מכירים, לא במספר שבטופס, ומוודאים את פרטי הבנק.</div>' + P.inq.map(x => {
      const c = x.card, del = '<button class="pv-btn fix" data-in="no" data-id="' + esc(x.id) + '">מחיקה</button>';
      if (!c) return '<div class="rq-pr"><b>כרטיס שלא נפתח</b><div class="pv-act">' + del + '</div></div>';
      const old = sameSupplier(c), diff = old.some(o => bankOf(o) !== bankOf(c));
      return '<div class="rq-pr"><b>' + esc(c.name || 'בלי שם') + '</b><div class="pv-mu">' + esc([roleLabel(c.role), c.phone, c.email, c.bid ? 'ח״פ / ת״ז ' + c.bid : ''].filter(Boolean).join(' · ')) + '</div>' +
        '<div class="pv-note">' + esc('בנק ' + (BANK[c.bank] || '') + ' (' + c.bank + ') · סניף ' + c.branch + ' · חשבון ' + c.acct) + '</div>' +
        (diff ? '<div class="pv-note fix"><b>שימו לב:</b> כבר יש אצלך ספק עם אותו שם, טלפון או מספר זהות, וחשבון הבנק שלו שונה. אל תאשרו לפני שדיברתם איתו.</div>' : '') +
        '<div class="pv-act"><button class="pv-btn" data-in="ver" data-id="' + esc(x.id) + '" aria-pressed="' + !!x.ok + '">' + (x.ok ? '✓ ' : '') + 'אימתתי את הבנק בטלפון</button><button class="pv-btn ok" data-in="yes" data-id="' + esc(x.id) + '"' + (x.ok ? '' : ' disabled') + '>הוספה לספקים</button>' + del + '</div></div>'; }).join('') + '</div>';
  }
  async function dropInbox(id) {
    for (const [t] of DOCS) { try { await P.db.doc('inbox/' + P.me + '/f/' + id + '__' + t).delete(); } catch (x) { } }
    await P.db.doc('inbox/' + P.me + '/r/' + id).delete(); P.inq = P.inq.filter(x => x.id !== id);
  }
  async function acceptInbox(x) {
    const base = 'data/users/' + P.me + '/lists/', id = 'f' + nid(), card = JSON.parse(JSON.stringify(x.card));
    for (const t of Object.keys(card.docs)) {
      const fs = await P.db.doc('inbox/' + P.me + '/f/' + x.id + '__' + t).get();
      const f = fs.exists ? await unseal(fs.data().enc, inAad(P.me, x.id + '__' + t, x.ver)) : null;
      if (f && IN_MIME.includes(f.mime) && typeof f.data === 'string') await P.db.doc(base + 'msupf/' + id + '__' + t).set({ name: short(f.name, 200), mime: f.mime, size: Number(f.size) || 0, data: f.data });
      else delete card.docs[t];
    }
    card.fromForm = true;
    await P.db.doc(base + 'msup/' + id).set({ card, at: Date.now(), form: true, bankOk: Date.now() });
    await dropInbox(x.id);
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest && e.target.closest('[data-in]'); if (!b || !host() || !host().contains(b)) return;
    const x = P.inq.find(q => q.id === b.dataset.id), a = b.dataset.in; if (!x || inBusy) return;
    if (a === 'ver') { x.ok = !x.ok; render(); return; }
    if (a === 'no' && !b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'לחצו שוב למחיקה'; return; }
    if (a === 'yes' && !x.ok) return;
    inBusy = true; b.disabled = true;
    try { if (a === 'yes') { await acceptInbox(x); mainToast('הספק נוסף'); } else if (a === 'no') { await dropInbox(x.id); mainToast('הכרטיס נמחק'); } } catch (err) { mainToast('לא הצלחנו לשמור. נסו שוב'); }
    inBusy = false; render();
  });
  // overtime estimate for planning, when the journal's calculator is not on the page
  function estimatePay(e) {
    if (!window.ACT) return null;
    const ptype = ACT.typeOf(e.ptype), T = ACT.TYPES[ptype], DM = T.dayMin, rate = Number(e.dayRate) || 0; if (!rate) return null;
    const toM = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
    const s0 = toM(e.start); let mins = toM(e.end) - s0; if (mins <= 0) mins += 1440;
    const hourly = rate / (DM / 60), otMin = Math.max(0, mins - DM), q = T.round === 'up' ? Math.ceil(otMin / 15) : Math.round(otMin / 15);
    const tiers = []; for (let j = 0; j < q; j++) { const m = ACT.multAt(ptype, DM + j * 15, { n: 1 }); tiers.push({ amt: hourly / 4 * m }); }
    let night = 0;
    if (ptype === 'ad') { if (s0 + mins > 1440 || s0 < 300) night = rate * 0.2; }
    else { const isN = t => { const a = (s0 + t) % 1440; return a >= 1200 || a < 360; }; let nm = 0; for (let t = 0; t < mins; t++) if (isN(t)) nm++; night = hourly * 0.2 * (ptype === 'drama' ? Math.ceil(nm / 60) : Math.round(nm / 15) / 4); }
    const ot = tiers.reduce((n, t) => n + t.amt, 0);
    return { total: Math.round(rate + ot + night), tiers, night };
  }

  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-kr]'); if (!b) return; P.ready = false; render(); init(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { applySpace(); init(); }); else { applySpace(); init(); }
})();

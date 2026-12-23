// חיבור "על הסט" לדף המסירה: תיבה בתוך יום הצילום ופריט בתפריט.
// מוצג רק למי שכבר הגדיר את דף המסירה, כך שאצל חברים שלא משתמשים בו שום דבר לא משתנה.
(function () {
  'use strict';
  var cache = null, at = 0, overlay = null, current = null;
  function ls(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function on() { return !!(ls('mesira.settings') || ls('mesira.on')); }
  function user() {
    return new Promise(function (ok) {
      try { var off = firebase.auth().onAuthStateChanged(function (u) { if (u) { setTimeout(function () { off(); }, 0); ok(u); } }); } catch (e) { ok(null); }
    });
  }
  function time(t) { return t && t.toDate ? t.toDate() : t ? new Date(t) : null; }
  async function load(force) {
    if (cache && !force && Date.now() - at < 30000) return cache;
    var u = await user(); if (!u) return null;
    var fs = firebase.firestore(), mine = fs.doc('data/users/' + u.uid + '/mesira');
    var r = await Promise.all([fs.collection('mesira').where('owner', '==', u.uid).get(), mine.get()]);
    var me = r[1].exists ? r[1].data() : {}, links = me.links || {}, priv = me.priv || {};
    var list = r[0].docs.map(function (d) {
      var x = d.data(), j = {}; try { j = JSON.parse(priv[d.id] || x.data); } catch (e) {}
      var o = j.o || {};
      return { sid: d.id, project: o.t || '', client: o.c || '', files: j.files || 0, created: time(x.created), day: d.id in links ? links[d.id] : (j.ref || '') };
    }).sort(function (a, b) { return b.created - a.created; });
    if (list.length || me.settings) { try { localStorage.setItem('mesira.on', '1'); } catch (e) {} }
    cache = { list: list, mine: mine, fs: fs, done: me.done || {}, keep: me.keep || {} }; at = Date.now(); return cache;
  }
  function when(d) { return d.toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  async function status(c, it) {
    var v = (await c.fs.collection('mesira/' + it.sid + '/visits').get()).docs.map(function (d) { var x = d.data(); x.first = time(x.first); x.last = time(x.last); return x; });
    if (!v.length) return { t: 'עוד לא נפתח' };
    v.sort(function (a, b) { return b.last - a.last; });
    var full = v.find(function (x) { return x.state === 'done'; });
    if (full) { markDone(c, it); return { t: 'ירד במלואו ונבדק ✓ · ' + when(full.last), ok: true }; }
    var live = v.find(function (x) { return x.state === 'loading' && Date.now() - x.last < 180000; });
    if (live) return { t: 'יורד עכשיו: ' + live.n + ' מתוך ' + live.total };
    var best = v.slice().sort(function (a, b) { return b.n - a.n; })[0];
    if (best.n) return { t: 'ירדו ' + best.n + ' מתוך ' + best.total + ' · ' + (best.state === 'paused' ? 'הלקוח השהה' : 'נעצר') + ' ב-' + when(best.last) };
    if (v.some(function (x) { return (x.clicks || []).length; })) return { t: 'נפתח · התחיל להוריד קבצים בנפרד' };
    return { t: 'נפתח ב-' + when(new Date(Math.min.apply(null, v.map(function (x) { return +x.first; })))) + ', עוד לא ירד' };
  }
  // V ירוק ביומן: ימים שכל המסירות שלהם ירדו במלואן. מה שכבר סומן נשמר בחשבון ולא נבדק שוב.
  var gotDays = {}; try { gotDays = JSON.parse(ls('mesira.got')) || {}; } catch (e) {}
  function got(date) { return !!gotDays[date]; }
  function markDone(c, it) {
    if (c.done[it.sid]) return; c.done[it.sid] = 1; var o = {}; o[it.sid] = 1;
    c.mine.set({ done: o }, { merge: true }).catch(function (e) { console.warn('mesira', e); }); mark(c);
  }
  function mark(c) {
    var all = {}, out = {};
    c.list.forEach(function (x) { if (x.day) { var d = x.day.slice(0, 10); all[d] = (d in all ? all[d] : true) && !!c.done[x.sid]; } });
    Object.keys(c.keep).forEach(function (k) { var d = k.slice(0, 10); if (!(d in all)) all[d] = true; });   // מסירה שירדה ונמחקה
    Object.keys(all).sort().forEach(function (d) { if (all[d]) out[d] = 1; });
    var a = JSON.stringify(out); if (a === JSON.stringify(gotDays)) return;
    gotDays = out; try { localStorage.setItem('mesira.got', a); } catch (e) {}
    dispatchEvent(new Event('mesira-got'));
  }
  var checking = false;
  async function check() {
    if (checking || document.visibilityState !== 'visible') return; checking = true;
    try {
      var c = await load(true);
      if (c) { mark(c); await Promise.all(c.list.filter(function (x) { return x.day && !c.done[x.sid]; }).slice(0, 30).map(function (x) { return status(c, x).catch(function () {}); })); }
    } catch (e) { console.warn('mesira', e); }
    checking = false;
  }
  function el(tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; }

  // פותח את דף המסירה מעל האפליקציה, כך שהיום הפתוח נשאר כמו שהוא
  function open(params, g) {
    if (overlay) return;
    var q = new URLSearchParams(); Object.keys(params || {}).forEach(function (k) { if (params[k]) q.set(k, params[k]); });
    overlay = el('div', 'position:fixed;inset:0;z-index:9000;background:#F6F7FB;display:flex;flex-direction:column;direction:rtl;padding-top:env(safe-area-inset-top)');
    overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-label', 'מסירת קבצים');
    var back = el('button', 'align-self:flex-start;margin:8px 12px;min-height:44px;padding:0 16px;border:1px solid #E2E5EC;border-radius:12px;background:#fff;color:#23262E;font:600 16px Rubik,Assistant,sans-serif;cursor:pointer', g ? '→ חזרה ליום הצילום' : '→ חזרה ל"על הסט"');
    back.type = 'button';
    var fr = el('iframe', 'flex:1;width:100%;border:0'); fr.title = 'מסירת קבצים'; fr.allow = 'clipboard-write; web-share; screen-wake-lock';
    fr.src = 'mesira/' + (q.toString() ? '#new?' + q : '');
    var pop = null;
    function remove() { if (!overlay) return; overlay.remove(); overlay = null; if (pop) removeEventListener('popstate', pop); if (current) current(true); check(); }
    if (g) { g.guard(remove); back.onclick = function () { remove(); g.unguard(); }; }
    else { history.pushState({ msr: 1 }, ''); pop = remove; addEventListener('popstate', pop); back.onclick = function () { history.back(); }; }
    overlay.append(back, fr); document.body.append(overlay); back.focus();
  }

  // התיבה בתוך יום הצילום. key = מזהה העבודה ביומן, form = הפרטים שכתובים כרגע
  function day(key, box, form, g) {
    box.hidden = true; box.replaceChildren(); var turn = {}; box._t = turn;
    async function draw(force) {
      if (box._t !== turn) return;
      if (!on()) { try { await load(); } catch (e) {} if (!on() || box._t !== turn) return; }
      box.hidden = false;
      var c = null; if (!box.firstChild) paint(null);
      try { c = await load(force); } catch (e) { console.warn('mesira', e); }
      if (box._t === turn) paint(c);
    }
    function paint(c) {
      var list = c ? c.list.filter(function (x) { return x.day === key; }) : [], free = c ? c.list.filter(function (x) { return !x.day; }) : [];
      var card = el('div', 'display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid var(--line);border-radius:14px;background:var(--surface)');
      card.append(el('b', 'font-size:14px', 'מסירת קבצים'));
      list.forEach(function (it) {
        var r = el('div', 'display:flex;flex-direction:column;gap:2px;font-size:14px'), st = el('span', 'color:var(--muted)', 'בודק…');
        var top = el('div', 'display:flex;justify-content:space-between;gap:8px;align-items:center');
        var un = el('button', 'border:0;background:none;color:var(--muted);font-size:13px;text-decoration:underline;min-height:36px;cursor:pointer;flex:none', 'ניתוק מהיום'); un.type = 'button';
        un.onclick = function () { link(c, it, ''); };
        top.append(el('span', 'font-weight:600;overflow-wrap:anywhere', it.project + ' · ' + (it.files === 1 ? 'קובץ אחד' : it.files + ' קבצים')), un); r.append(top, st); card.append(r);
        status(c, it).then(function (s) { st.textContent = s.t; if (s.ok) st.style.cssText = 'color:#187547;font-weight:600'; }).catch(function () { st.textContent = 'המצב לא נטען'; });
      });
      var row = el('div', 'display:flex;gap:8px;flex-wrap:wrap');
      var b = el('button', 'flex:1;min-height:44px', list.length ? 'ניהול או מסירה נוספת' : 'מסירה חדשה ללקוח'); b.type = 'button'; b.className = 'btn' + (list.length ? '' : ' primary');
      b.onclick = function () {
        if (!g.saved()) { msg.textContent = 'קודם שומרים את יום הצילום, ואז יוצרים מסירה.'; return; }
        var f = form(); open({ client: f.client, project: f.project || f.client, ref: key }, g);
      };
      row.append(b); card.append(row);
      if (free.length && g.saved()) {
        var s = el('select', 'width:100%'); s.setAttribute('aria-label', 'קישור מסירה קיימת ליום הזה'); s.append(new Option('לקשר ליום הזה מסירה קיימת…', ''));
        free.slice(0, 40).forEach(function (x) { s.append(new Option(x.project + (x.client ? ' · ' + x.client : '') + ' · ' + x.created.toLocaleDateString('he-IL'), x.sid)); });
        s.onchange = function () { var it = free.find(function (x) { return x.sid === s.value; }); if (it) link(c, it, key); };
        card.append(s);
      }
      var msg = el('span', 'font-size:13px;color:var(--danger)'); msg.setAttribute('role', 'status'); card.append(msg); box.replaceChildren(card);
    }
    function link(c, it, k) {
      it.day = k; mark(c); var o = {}; o[it.sid] = k;
      c.mine.set({ links: o }, { merge: true }).catch(function (e) { console.warn('mesira', e); at = 0; draw(true); }); paint(c);
    }
    current = draw; draw();
  }
  window.Mesira = { on: on, open: open, day: day, got: got };
  setTimeout(check, 1500);
  document.addEventListener('visibilitychange', function () { if (on() && Date.now() - at > 60000) check(); });
  setInterval(function () { if (on()) check(); }, 300000);
})();

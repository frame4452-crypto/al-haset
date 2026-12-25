// "על הסט" — each user's own Google Calendar.
// Uses Google Identity Services (a short-lived access token for calendar.events only)
// and the Calendar REST API straight from the phone. Nothing goes through a server of ours.
// The journal already talks to a calendar "connector" (callTool('Google Calendar', ...));
// this file plays that connector, so the journal's sync logic stays as it is.
(function () {
  'use strict';
  // OAuth client of the Firebase project (Google Cloud → Credentials → "Web client")
  var CLIENT_ID = '310857119045-au354t964hk30qmv5nooe39hq7g9vkb6.apps.googleusercontent.com';
  var SCOPE = 'https://www.googleapis.com/auth/calendar.events';
  var API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
  var TZ = 'Asia/Jerusalem';
  var LS = 'gcalOn';

  var tok = null, exp = 0, client = null, waiting = [], lastAsk = 0;
  var on = false; try { on = localStorage.getItem(LS) === '1'; } catch (e) {}

  function ready() { return !!(CLIENT_ID && window.google && google.accounts && google.accounts.oauth2); }
  function email() { try { var u = firebase.auth().currentUser; return (u && u.email) || ''; } catch (e) { return ''; } }
  function fresh() { return tok && Date.now() < exp - 120000; }
  function finish(t, err) { var w = waiting; waiting = []; w.forEach(function (f) { f(t, err); }); }

  function getClient() {
    if (client || !ready()) return client;
    client = google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID, scope: SCOPE, login_hint: email(),
      callback: function (r) {
        if (r && r.access_token && google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) {
          tok = r.access_token; exp = Date.now() + (Number(r.expires_in) || 3600) * 1000;
          on = true; try { localStorage.setItem(LS, '1'); } catch (e) {}
          finish(tok); fire();
        } else finish(null, (r && r.error) || 'denied');
      },
      error_callback: function (e) { finish(null, (e && e.type) || 'popup'); }
    });
    return client;
  }
  // must run inside a tap (the browser allows the Google window only then)
  function ask(consent) {
    var c = getClient(); if (!c) return false;
    lastAsk = Date.now();
    try { c.requestAccessToken({ prompt: consent ? 'consent' : '', login_hint: email() }); return true; } catch (e) { return false; }
  }
  function token() {
    if (fresh()) return Promise.resolve(tok);
    if (!on) return Promise.resolve(null);
    // a save was just tapped and the token was asked for then: wait for it
    if (Date.now() - lastAsk < 60000) return new Promise(function (res) { waiting.push(function (t) { res(t); }); setTimeout(function () { res(fresh() ? tok : null); }, 60000); });
    return Promise.resolve(null);
  }
  function fire() { try { window.dispatchEvent(new Event('gcal-change')); } catch (e) {} }

  // "2026-12-27T07:00:00" in Israel time → RFC3339 with the right offset
  function rfc(local) {
    var p = local.split(/[-T:]/).map(Number), guess = Date.UTC(p[0], p[1] - 1, p[2], p[3] || 0, p[4] || 0, p[5] || 0);
    var f = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    var o = {}; f.formatToParts(new Date(guess)).forEach(function (x) { o[x.type] = x.value; });
    var asTz = Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour % 24, +o.minute, +o.second), off = Math.round((asTz - guess) / 60000);
    var s = off >= 0 ? '+' : '-', a = Math.abs(off);
    return local.slice(0, 19) + s + String(Math.floor(a / 60)).padStart(2, '0') + ':' + String(a % 60).padStart(2, '0');
  }
  function when(t, allDay) { return allDay ? { date: t.slice(0, 10) } : { dateTime: t.slice(0, 19), timeZone: TZ }; }
  // every event this app makes carries a private mark, so the app only ever finds, changes or removes its own events
  // (never events another app or the user put in the calendar)
  function tagOf(desc) { var m = /\n#(\d{4}-\d\d-\d\d(?:~\d{1,2})?)\s*$/.exec(desc || ''); return m ? m[1] : ''; }
  function body(a) {
    var b = { summary: a.summary, description: a.description, location: a.location || '', start: when(a.startTime, a.allDay), end: when(a.endTime, a.allDay),
      extendedProperties: { private: { alhaset: '1', k: tagOf(a.description) } } };
    if (a.useDefaultReminders) b.reminders = { useDefault: true };
    return b;
  }
  async function call(method, url, data) {
    var t = await token(); if (!t) { var e = new Error('no token'); e.code = 'no_token'; throw e; }
    var r = await fetch(url, { method: method, headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: data ? JSON.stringify(data) : undefined });
    if (r.status === 401) { tok = null; exp = 0; }
    if (r.status === 204 || r.status === 410) return {};
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok) { var er = new Error((j.error && j.error.message) || ('HTTP ' + r.status)); er.status = r.status; throw er; }
    return j;
  }
  var adapter = {
    callTool: async function (server, tool, a) {
      if (server !== 'Google Calendar') { var x = new Error('no connector'); x.code = 'no_mcp'; throw x; }
      a = a || {};
      if (tool === 'list_events') {
        var q = new URLSearchParams({ timeMin: rfc(a.startTime), timeMax: rfc(a.endTime), singleEvents: 'true', maxResults: String(a.pageSize || 50) });
        q.append('privateExtendedProperty', 'alhaset=1');
        var l = await call('GET', API + '?' + q.toString());
        return { events: (l.items || []).map(function (v) { return { id: v.id, description: v.description || '', summary: v.summary || '' }; }) };
      }
      if (tool === 'create_event') return await call('POST', API, body(a));
      if (tool === 'update_event') return await call('PATCH', API + '/' + encodeURIComponent(a.eventId), body(a));
      if (tool === 'delete_event') return await call('DELETE', API + '/' + encodeURIComponent(a.eventId));
      throw new Error('unknown tool ' + tool);
    },
    listTools: function () { return Promise.resolve({}); }
  };

  window.alHasetCal = {
    configured: function () { return !!CLIENT_ID; },
    on: function () { return on; },
    connected: function () { return on && fresh(); },
    email: email,
    connect: function () { if (!ready()) return false; return ask(true); },
    // called on the tap of "save" / "delete": renews the token if needed, in that same tap
    prime: function () { if (on && !fresh() && ready() && Date.now() - lastAsk > 5000) ask(false); },
    disconnect: function () {
      try { if (tok && window.google) google.accounts.oauth2.revoke(tok, function () {}); } catch (e) {}
      tok = null; exp = 0; on = false; try { localStorage.removeItem(LS); } catch (e) {} fire();
    },
    adapter: function () { return on ? adapter : null; }
  };
  // the journal asks claude.use('mcp') for its calendar connector
  var prev = window.claude && window.claude.use;
  if (prev) window.claude.use = function (name) {
    if (name === 'mcp') return Promise.resolve(window.alHasetCal.adapter());
    return prev.apply(this, arguments);
  };
})();

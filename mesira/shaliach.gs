/** @OnlyCurrentDoc */
// השליח: רושם בגיליון הזה בלבד אילו מסירות ירדו, בשביל "ניהול חכם".
var STATES = ['לא נפתח', 'נפתח', 'ירד חלקית', 'ירד במלואו'];

function doPost(e) {
  var out = { ok: false }, lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    var d = JSON.parse(e.postData.contents), props = PropertiesService.getScriptProperties();
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0], owner = false;
    if (d.t) {
      if (!/^[\w-]{20,60}$/.test(d.t)) throw new Error('token');
      if (!props.getProperty('t')) props.setProperty('t', d.t);
      owner = props.getProperty('t') === d.t;
      if (!owner) { out.err = 'token'; return reply(out); }
    }
    var n = sheet.getLastRow(), rows = n > 1 ? sheet.getRange(2, 1, n - 1, 5).getDisplayValues() : [], now = new Date().toISOString();
    (owner ? (d.rows || []).slice(0, 200) : [{ s: d.s, st: d.st }]).forEach(function (x) {
      if (!/^[\w-]{12,40}$/.test(x.s || '')) return;
      var i = rows.findIndex(function (r) { return r[0] === x.s; });
      if (owner && !x.k) { if (i >= 0) rows.splice(i, 1); return; }
      if (i < 0) {
        if (!owner || !/^\d{4}-\d\d-\d\d(~\d{1,2})?$/.test(x.k)) return;
        rows.push([x.s, x.k, '', STATES[0], now]); i = rows.length - 1;
      }
      var r = rows[i], st = Number(x.st);
      if (owner && /^\d{4}-\d\d-\d\d(~\d{1,2})?$/.test(x.k)) { r[1] = x.k; r[2] = String(x.n || '').replace(/^[=+\-@\s]+/, '').slice(0, 80); }
      if (st >= 0 && st <= 3 && st > STATES.indexOf(r[3])) { r[3] = STATES[Math.floor(st)]; r[4] = now; }
    });
    rows = rows.slice(-1000);
    if (n > 1) sheet.getRange(2, 1, n - 1, 5).clearContent();
    if (rows.length) sheet.getRange(2, 1, rows.length, 5).setNumberFormat('@').setValues(rows);
    out.ok = true;
  } catch (x) { out.err = String(x && x.message || x); }
  finally { try { lock.releaseLock(); } catch (y) {} }
  return reply(out);
}

function reply(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function doGet() { return ContentService.createTextOutput('השליח פועל'); }

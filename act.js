// "על הסט" — ACT (אקט) rules: recommended daily rates per role, and the work-day rules per production type.
// Rates: ACT recommended wage table valid from 1.1.2025 (one-day productions for camera: from 1.3.2025).
// Day rules: act.org.il pages for drama & film, documentary, commercials & promos.
window.ACT = (function () {
  // [id, role, daily rate, one-day production rate (camera only)]
  const DEPTS = [
    ['צילום', [
      ['cam1', 'צלם ראשי / צלם יחיד', 2139, 2354],
      ['cam2', 'צלם נוסף', 1750, 1926],
      ['focus', 'פוקוס פולר / מנהל מחלקת מצלמה', 1459],
      ['focusc', 'מועמד לפוקוס פולר', 1264],
      ['clap', 'קלאפר לואודר', 1118],
      ['dit', 'טכנאי דיגיטלי DIT', 729]]],
    ['תאורה', [
      ['gaf', 'תאורן ראשי (גאפר)', 1459],
      ['gafc', 'מועמד לתאורן ראשי', 1264],
      ['lbb', 'בסט בוי תאורה', 1166],
      ['l2', 'עוזר תאורה שני', 1021],
      ['ltr', 'מתלמד תאורה', 680]]],
    ['סאונד', [
      ['snd', 'מקליט ראשי', 1409],
      ['boom', 'בום מן', 1118],
      ['str', 'מתלמד סאונד', 680]]],
    ['גריפ', [
      ['grip', 'גריפ ראשי', 1459],
      ['gripc', 'מועמד לגריפ ראשי', 1264],
      ['gbb', 'בסט בוי גריפ', 1166],
      ['g2', 'עוזר גריפ שני', 1021],
      ['gtr', 'מתלמד גריפ', 680]]],
    ['הפקה', [
      ['scout', 'סקאוטר', 1021],
      ['locm', 'מנהל לוקיישן', 1021],
      ['camp', 'מנהל מחנה', 826],
      ['gimel', 'גימליסט', 826],
      ['pa', 'עוזר הפקה', 701]]],
    ['בימוי וניהול תסריט', [
      ['ad1', 'עוזר במאי ראשון', 1555],
      ['setm', 'מנהל סט', 1459],
      ['ad2', 'עוזר במאי שני', 1118],
      ['ad3', 'עוזר במאי שלישי', 826],
      ['adtr', 'מתלמד עוזר במאי', 680],
      ['scr', 'מנהל תסריט', 1215],
      ['scr0', 'מנהל תסריט מתחיל', 875]]],
    ['ארט', [
      ['pd', 'מעצב אומנותי', 1555],
      ['artd', 'ארט דירקטור', 1459],
      ['prop', 'פרופרטי מאסטר', 1166],
      ['setd', 'סט דקורטור', 1166],
      ['paint', 'צייר תפאורה', 1166],
      ['dress', 'און סט דרסר', 1070],
      ['dp1', 'עוזר דרס/פרופס ראשון', 875],
      ['dp2', 'עוזר דרס/פרופס שני', 729],
      ['artc', 'מתאם ארט', 729],
      ['arttr', 'מתלמד ארט', 680]]],
    ['איפור, שיער והלבשה', [
      ['mu1', 'מאפר ראשי', 1361],
      ['muh', 'מאפר ומעצב שיער', 973],
      ['mua', 'עוזר מאפר', 875],
      ['mutr', 'מתלמד איפור', 680],
      ['cos', 'מעצב תלבושות', 1361],
      ['war1', 'מלביש ראשי', 1094],
      ['wara', 'עוזר מלביש', 778],
      ['wartr', 'מתלמד הלבשה', 680]]]
  ];
  const ROLE = {};
  DEPTS.forEach(([dept, list]) => list.forEach(([id, label, rate, oneDay]) => { ROLE[id] = { id, label, dept, rate, oneDay: oneDay || 0 }; }));
  ROLE.other = { id: 'other', label: 'תפקיד אחר (לא בטבלת אקט)', dept: '', rate: 0, oneDay: 0 };

  const TYPES = {
    drama: { label: 'דרמה וקולנוע', dayMin: 630, round: 'up' },
    docu: { label: 'דוקו', dayMin: 660, round: 'near' },
    ad: { label: 'פרסומת / פרומו', dayMin: 720, round: 'up' }
  };
  const typeOf = t => TYPES[t] ? t : 'docu';

  function minRate(roleId, oneDay, ptype) {
    const r = ROLE[roleId]; if (!r) return 0;
    if (oneDay && ptype !== 'ad' && r.oneDay) return r.oneDay;
    return r.rate;
  }

  // Israel summer time: from the Friday before the last Sunday of March, to the last Sunday of October
  function isSummer(key) {
    if (!key) return false;
    const [y, m, d] = key.split('-').map(Number);
    const lastSun = mo => { const x = new Date(Date.UTC(y, mo + 1, 0)); x.setUTCDate(x.getUTCDate() - x.getUTCDay()); return x; };
    const st = lastSun(2); st.setUTCDate(st.getUTCDate() - 2);
    const en = lastSun(9);
    const t = Date.UTC(y, m - 1, d);
    return t >= st.getTime() && t < en.getTime();
  }

  // multiplier for an overtime minute t (minutes from the start of the day, t >= dayMin)
  function multAt(ptype, t, ctx) {
    ptype = typeOf(ptype); ctx = ctx || {};
    if (ptype === 'docu') { const i = Math.floor((t - 660) / 60); return [1.25, 1.5, 2, 2.5, 3, 3.5][i] || 4; }
    if (ptype === 'ad') { const h = Math.floor(t / 60) + 1; return h <= 14 ? 1.5 : h === 15 ? 2 : h <= 17 ? 2.5 : h === 18 ? 3 : 3.5; }
    // drama: 150% from 10.5 up to 12 hours; hours 13 and 14 by how many times the day ran past 12 hours
    // (in 20 shoot days); every further hour adds 50%
    if (t < 720) return 1.5;
    const n = Math.min(4, Math.max(1, ctx.n || 1));
    const h13 = ctx.exc ? 2 : [2, 2.5, 3, 3.5][n - 1], h14 = [2.5, 3, 3.5, 4][n - 1];
    const k = Math.floor((t - 720) / 60);
    return k === 0 ? h13 : k === 1 ? h14 : h14 + 0.5 * (k - 1);
  }

  function hourLabel(ptype, t0, t1) {
    ptype = typeOf(ptype);
    if (ptype === 'drama' && t0 < 720) return 'מעבר ל־10.5 שעות, עד 12';
    const a = Math.floor(t0 / 60) + 1, b = Math.floor((t1 - 1) / 60) + 1;
    return a === b ? `שעה ${a}` : `שעות ${a}–${b}`;
  }

  return { DEPTS, ROLE, TYPES, typeOf, minRate, isSummer, multAt, hourLabel,
    has: id => !!ROLE[id],
    flat: () => Object.values(ROLE).map(r => [r.id, r.dept ? `${r.label} · ${r.dept}` : r.label]),
    optionsHtml: sel => DEPTS.map(([dept, list]) => `<optgroup label="${dept}">` + list.map(([id, l]) => `<option value="${id}"${id === sel ? ' selected' : ''}>${l}</option>`).join('') + '</optgroup>').join('') + `<option value="other"${sel === 'other' ? ' selected' : ''}>${ROLE.other.label}</option>`
  };
})();

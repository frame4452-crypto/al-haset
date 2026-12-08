import re, sys
P = '/home/claude/al-haset-repo/index.html'
s = open(P, encoding='utf-8').read()

def rep(old, new, count=1):
    global s
    n = s.count(old)
    if n != count:
        sys.exit(f'expected {count} got {n}: {old[:80]!r}')
    s = s.replace(old, new)

def rep_re(pat, new, count=1):
    global s
    s2, n = re.subn(pat, new, s)
    if n != count:
        sys.exit(f'regex expected {count} got {n}: {pat[:80]!r}')
    s = s2

# load the ACT module before the app
rep('<script src="fb-shim.js"></script>', '<script src="fb-shim.js"></script>\n<script src="act.js"></script>')

# ---------- day sheet UI ----------
rep('''    <label for="fRate">תעריף יומי ל-11 שעות (₪)''',
'''    <label for="fType">סוג ההפקה
      <select id="fType"><option value="drama">דרמה וקולנוע (10.5 שעות)</option><option value="docu">דוקו (11 שעות)</option><option value="ad">פרסומת / פרומו (12 שעות)</option></select>
    </label>
    <label class="check" id="wOneDay" for="fOneDay"><input type="checkbox" id="fOneDay"><span>הפקה חד־יומית (לא פרסומת)</span></label>
    <label for="fRate"><span id="fRateLbl">תעריף יומי (₪)</span>''')
rep('''<div class="calcline">שעות נוספות ולילה מחושבים לפי טבלת אקט: נוספות 125% עד 400%, לילה +20%</div>''',
'''<div class="calcline" id="actLine"></div>
    <label class="check" id="wExc" for="fExc" hidden><input type="checkbox" id="fExc"><span>יום חריגה מאושר באקט: שעה 13 ב־200%</span></label>''')

# ---------- calcPay: rules by production type ----------
rep('''function calcPay(e){
  const rate0=Number(e.dayRate)||0; if(!rate0) return null;''',
'''function keyFor(e){ if(e&&e.date) return e.date; for(const k in days) if(days[k]===e) return k; return editingKey||keyOf(todayDate()); }
// how many times (in the last 20 drama shoot days with this client, this day included) the day ran past 12 hours
function ot12Count(k,e){
  if(ACT.typeOf(e.ptype)!=='drama') return 1;
  // counted per production (project name); without a project name, per client
  const pr=(e.project||'').trim(), cl=(e.client||'').trim(), same=d=>pr?(d.project||'').trim()===pr:(d.client||'').trim()===cl;
  const prev=Object.keys(days).filter(x=>x<k&&ACT.typeOf(days[x].ptype)==='drama'&&same(days[x])&&!days[x].cancelled).sort().slice(-19);
  return prev.filter(x=>minutesOf(days[x])>720).length+(minutesOf(e)>720?1:0) || 1;
}
function calcPay(e){
  const rate0=Number(e.dayRate)||0; if(!rate0) return null;
  const ptype=ACT.typeOf(e.ptype), T=ACT.TYPES[ptype], DM=T.dayMin, dk=keyFor(e), actx={n:Number(e.ot12n)||1,exc:!!e.actExc};''')
rep('''  const mins=minutesOf(e), hourly=rate/11;
  const can75=mins>0&&mins<=360, use75=can75&&!!e.is75;''',
'''  const mins=minutesOf(e), hourly=rate/(DM/60);
  const can75=false, use75=false;''')
rep('''  const otMin=Math.max(0,mins-660), q=Math.round(otMin/15);''',
'''  const otMin=Math.max(0,mins-DM), q=T.round==='up'?Math.ceil(otMin/15):Math.round(otMin/15);''')
rep('''  else while(left>0){ const m=i<6?OT_MULTS[i]:4; const take=i<6?Math.min(4,left):left; tiers.push({i,m,q:take,amt:hourly/4*m*take}); left-=take; i++; }''',
'''  else for(let j=0;j<q;j++){ const t=DM+j*15, m=ACT.multAt(ptype,t,actx), last=tiers[tiers.length-1];
    if(last&&last.m===m){ last.q++; last.t1=t+15; } else tiers.push({i:tiers.length,m,q:1,t0:t,t1:t+15}); }
  for(const t of tiers){ t.amt=hourly/4*t.m*t.q; t.label=ptype==='docu'&&t.m<4?`שעה נוספת ${OT_NAMES[[1.25,1.5,2,2.5,3,3.5].indexOf(t.m)]}`:ptype==='docu'?'מהשעה הנוספת השביעית':ACT.hourLabel(ptype,t.t0,t.t1); }''')
# night by type
rep('''  if(mins){
    const [sh,sm]=e.start.split(':').map(Number), s0=sh*60+sm;''',
'''  let nightHrs=0, nightAd=false;
  if(mins&&ptype==='ad'){
    const [sh,sm]=e.start.split(':').map(Number), s0=sh*60+sm;
    if(s0+mins>1440||s0<300){ nightAd=true; night=rate*0.2; }
  } else if(mins&&ptype==='drama'){
    const [sh,sm]=e.start.split(':').map(Number), s0=sh*60+sm, ns=ACT.isSummer(dk)?1320:1200;
    const isN=t=>{ if(s0>=ns) return true; if(s0<300) return s0+t<300; return s0+t>=ns; };
    let nm=0; for(let t=0;t<mins;t++) if(isN(t)) nm++;
    nightHrs=Math.ceil(nm/60); night=hourly*0.2*nightHrs;
  } else if(mins){
    const [sh,sm]=e.start.split(':').map(Number), s0=sh*60+sm;''')
rep('''  return {otWaived,discShek:R(discShek),''', '''  return {ptype,dayH:DM/60,nightHrs,nightAd,roundUp:T.round==='up',otWaived,discShek:R(discShek),''')

# ---------- sheet: display ----------
rep('''h+=`<div class="r"><span>${c.use75?'75% מיום עבודה':'יום עבודה (11 שעות)'}''', '''h+=`<div class="r"><span>${c.use75?'75% מיום עבודה':`יום עבודה (${c.dayH} שעות · ${ACT.TYPES[c.ptype].label})`}''')
rep('''    const name=t.i<0?'שעות נוספות (אחוז קבוע)':t.i<6?`שעה נוספת ${OT_NAMES[t.i]}`:'מהשעה הנוספת השביעית';''', '''    const name=t.label;''')
rep('''  if(c.night) h+=`<div class="r"><span>תוספת לילה 20% <small>· ${hm((c.nightReg+c.nightOt)*15)} שעות לילה''',
'''  if(c.night&&c.nightAd) h+=`<div class="r"><span>עבודה אחרי חצות <small>· 20% מהיומית</small></span><span>${money(c.night)}</span></div>`;
  else if(c.night&&c.ptype==='drama') h+=`<div class="r"><span>תוספת לילה 20% <small>· ${c.nightHrs} שעות (כל שעה שהתחילה)</small></span><span>${money(c.night)}</span></div>`;
  else if(c.night) h+=`<div class="r"><span>תוספת לילה 20% <small>· ${hm((c.nightReg+c.nightOt)*15)} שעות לילה''')
rep('''  if(c.otMin) notes.push(`${hm(c.otMin)} שעות נוספות, מעוגלות לרבע השעה הקרוב: ${hm(c.q*15)}.`);''',
'''  if(c.otMin) notes.push(`${hm(c.otMin)} שעות נוספות, ${c.roundUp?'מעוגלות כלפי מעלה לרבע שעה':'מעוגלות לרבע השעה הקרוב'}: ${hm(c.q*15)}.`);''')
# PDF
rep('''  row(c.use75?'יום עבודה קצר (75%)':'יום עבודה (11 שעות)',''', '''  row(c.use75?'יום עבודה קצר (75%)':`יום עבודה (${c.dayH} שעות)`,''')
rep('''  for(const t of c.tiers){ const name=t.i<0?'שעות נוספות':t.i<6?`שעה נוספת ${OT_NAMES[t.i]}`:'שעות נוספות מהשעה השביעית'; row(name,''', '''  for(const t of c.tiers){ const name=t.label; row(name,''')
rep('''  if(c.night) row('תוספת לילה',`20% · ${hm((c.nightReg+c.nightOt)*15)} שעות`,money(c.night));''',
'''  if(c.night) row(c.nightAd?'עבודה אחרי חצות':'תוספת לילה',c.nightAd?'20% מהיומית':c.ptype==='drama'?`20% · ${c.nightHrs} שעות`:`20% · ${hm((c.nightReg+c.nightOt)*15)} שעות`,money(c.night));''')

# ---------- sheet: fields in / out ----------
rep('''$('w75').hidden=!(mins>0&&mins<=360);''', '''$('w75').hidden=true; updAct(e);''')
rep('''otMode:$('fOtMode').value,otFlat:$('fOtFlat').value};
  const mins=minutesOf(e);''', '''otMode:$('fOtMode').value,otFlat:$('fOtFlat').value,...curAct()};
  const mins=minutesOf(e);''')
rep('''otMode:$('fOtMode').value,otFlat:$('fOtFlat').value}; }''', '''otMode:$('fOtMode').value,otFlat:$('fOtFlat').value,...curAct()}; }''')
rep('''  const c=calcPay(entry); entry.pay=c?c.total:'';''',
'''  Object.assign(entry,curAct()); entry.date=k; entry.ot12n=ot12Count(k,entry);
  const c=calcPay(entry); entry.pay=c?c.total:'';''')
# helpers, placed before updHours
rep('''function updHours(){''', '''function defType(client){
  const le=lastEntryFor(client); if(le&&le.e.ptype) return ACT.typeOf(le.e.ptype);
  let best=null; for(const k in days) if(days[k].ptype&&(!best||k>best)) best=k; return best?ACT.typeOf(days[best].ptype):'drama';
}
function curAct(){ const k=editingKey||keyOf(todayDate()); const o={ptype:$('fType').value,oneDay:$('fOneDay').checked,actExc:$('fExc').checked,date:k,client:$('fClient').value.trim()}; o.ot12n=0; return o; }
function updAct(e){
  const T=ACT.TYPES[ACT.typeOf(e.ptype)];
  $('wOneDay').hidden=e.ptype==='ad';
  $('fRateLbl').textContent=`תעריף יומי ל־${T.dayMin/60} שעות (₪)`;
  const mins=minutesOf(e);
  $('wExc').hidden=!(e.ptype==='drama'&&mins>720);
  const n=e.ptype==='drama'&&mins>720?ot12Count(editingKey||keyOf(todayDate()),{...e,client:$('fClient').value.trim(),project:$('fProject').value.trim()}):0;
  $('actLine').textContent= e.ptype==='drama' ? `לפי אקט: נוספות 150% עד 12 שעות, ומעבר לזה לפי מספר החריגות${n?` (זו חריגה מספר ${Math.min(n,4)}${n>4?'+':''} ב־20 ימי צילום של ההפקה)`:''}${n&&!$('fProject').value.trim()?'. כדי שהספירה תהיה לפי ההפקה, כתבו את שם הפרויקט למעלה':''}. לילה +20% מ־${ACT.isSummer(editingKey)?'22:00':'20:00'}.`
    : e.ptype==='ad' ? 'לפי אקט: שעות 13–14 ב־150%, 15 ב־200%, 16–17 ב־250%, 18 ב־300%, מ־19 ב־350%. אחרי חצות +20% מהיומית.'
    : 'לפי אקט: נוספות 125% עד 400%, לילה +20%.';
  if(!$('rateErr').hidden) showRateErr(rateBad());
}
function updHours(){''')
# ot12n must be live in the sheet too
rep('''const o={ptype:$('fType').value,oneDay:$('fOneDay').checked,actExc:$('fExc').checked,date:k,client:$('fClient').value.trim()}; o.ot12n=0; return o; }''',
'''const o={ptype:$('fType').value,oneDay:$('fOneDay').checked,actExc:$('fExc').checked,date:k}; return o; }''')
rep('''  const c=calcPay(e), box=$('calcBox');''', '''  e.client=$('fClient').value.trim(); e.project=$('fProject').value.trim(); e.ot12n=ot12Count(editingKey||keyOf(todayDate()),e);
  const c=calcPay(e), box=$('calcBox');''')

# open sheet: fill the fields
rep('''  $('fKm').value=e.km??''; $('fToll').value=e.toll??''; $('fPark').value=e.park??'';''',
'''  typeTouched=false; $('fType').value=e.ptype?ACT.typeOf(e.ptype):(days[k]&&days[k].dayRate?'docu':defType(e.client)); $('fOneDay').checked=!!e.oneDay; $('fExc').checked=!!e.actExc;
  $('fKm').value=e.km??''; $('fToll').value=e.toll??''; $('fPark').value=e.park??'';''')
# listeners
rep('''$('f75').addEventListener('change',updHours); $('fTrav').addEventListener('change',updHours);''',
'''$('f75').addEventListener('change',updHours); $('fTrav').addEventListener('change',updHours);
$('fProject').addEventListener('input',updHours);
let typeTouched=false; $('fType').addEventListener('change',()=>{ typeTouched=true; });
for(const id of ['fType','fOneDay','fExc']) $(id).addEventListener('change',()=>{ updHours(); showRateErr(rateBad()); });''')
# when a new day gets a client, take that client's production type
rep('''  const b=lastRateFor($('fClient').value);
  $('rateHint').textContent='';''', '''  if(!typeTouched&&(!days[editingKey]||!days[editingKey].dayRate)){ const t=defType($('fClient').value); if($('fType').value!==t){ $('fType').value=t; updHours(); } }
  const b=lastRateFor($('fClient').value);
  $('rateHint').textContent='';''')

# ---------- minimum daily rate by role (full block; a discount line is still allowed) ----------
rep('''const minRate=()=>Number(window.__minRate)||0;''',
'''const minRate=()=>ACT.minRate(window.__role,$('fOneDay').checked,$('fType').value);''')
rep_re(r"function showRateErr\(on\)\{ const el=\$\('rateErr'\); el\.textContent=on\?\(minRate\(\)\?'[^']*'\+minRate\(\)\.toLocaleString\('he-IL'\)",
"function showRateErr(on){ const el=$('rateErr'); el.textContent=on?(minRate()?'היומית לפי אקט ל'+((ACT.ROLE[window.__role]||{}).label||'תפקיד שלך')+' היא לפחות ₪'+minRate().toLocaleString('he-IL')+'. אפשר לתת הנחה בשורת ההנחה'")
rep('''window.__minRate=MIN_ROLES[S.settings.role]?1500:0;''', '''window.__role=S.settings.role||'';''')

# ---------- roles: the full ACT list ----------
rep('''const ROLES=[['photo','צלם'],['light','תאורן'],['sound','סאונדמן'],['prod','עוזר הפקה'],['makeup','איפור'],['other','אחר']];''',
'''const ROLES=ACT.flat();''')
rep('''||(S.settings.setupDone&&S.settings.role)||''', '''||(S.settings.setupDone&&ACT.has(S.settings.role))||''')
rep('''<div class="seg2" id="wzRole" style="flex-wrap:wrap">'+ROLES.map(r=>'<button type="button" data-r="'+r[0]+'" aria-pressed="false" style="flex:1 1 30%">'+r[1]+'</button>').join('')+'</div></div>''',
'''<select id="wzRole" aria-label="התפקיד שלי"><option value="">בחרו תפקיד…</option>'+ACT.optionsHtml('')+'</select><small style="display:block;margin-top:6px">היומית המינימלית נקבעת לפי טבלת השכר של אקט</small></div>''')
rep('''  w.querySelector('#wzRole').addEventListener('click',e=>{const b=e.target.closest('[data-r]');if(!b)return;role=b.dataset.r;w.querySelectorAll('#wzRole button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))});''',
'''  w.querySelector('#wzRole').addEventListener('change',e=>{role=e.target.value});''')
rep('''w.querySelector('#wzT').nextElementSibling.textContent='מה התפקיד שלך בצילומים? זה קובע את התעריף היומי המינימלי.';''',
'''w.querySelector('#wzT').nextElementSibling.textContent='עדכנו את התפקיד שלכם לפי טבלת אקט. הוא קובע את היומית המינימלית.';''')

# ---------- live meter ----------
rep('''function liveCalc(e,el){
  const rate0=Number(e.dayRate)||0, pct=e.discType==='pct'?Math.min(100,Math.max(0,Number(e.disc)||0)):(rate0?Math.min(rate0,Math.max(0,Number(e.disc)||0))/rate0*100:0), rate=rate0*(1-pct/100), hourly=rate/11, perSec=hourly/3600, npct=0.2;
  const [sh,sm]=e.start.split(':').map(Number), s0=sh*60+sm;
  const isNight=t=>{ if(s0>=1200||s0<240) return true; const a=s0+t; if(s0<360) return a<360||a>=1200; return a>=1200; };
  const multAt=t=>{ const i=Math.floor((t-660)/60); return i<6?OT_MULTS[i]:4; };
  let ot=0, night=0;
  for(let t=0;t*60<el;t++){ const secs=Math.min(60,el-t*60); if(t>=660) ot+=perSec*multAt(t)*secs; if(isNight(t)) night+=perSec*npct*secs; }
  const tNow=Math.floor(el/60), inOt=el>=39600, nightNow=isNight(tNow);
  const perHour=(inOt?hourly*multAt(tNow):0)+(nightNow?hourly*npct:0);
  return {rate,total:rate+ot+night,ot,night,inOt,mult:inOt?multAt(tNow):0,perHour,nightNow,hourly};
}''',
'''function liveCalc(e,el){
  const ptype=ACT.typeOf(e.ptype), T=ACT.TYPES[ptype], DM=T.dayMin, k=e.date||keyOf(todayDate());
  const rate0=Number(e.dayRate)||0, pct=e.discType==='pct'?Math.min(100,Math.max(0,Number(e.disc)||0)):(rate0?Math.min(rate0,Math.max(0,Number(e.disc)||0))/rate0*100:0), rate=rate0*(1-pct/100), hourly=rate/(DM/60), perSec=hourly/3600, npct=0.2;
  const [sh,sm]=e.start.split(':').map(Number), s0=sh*60+sm;
  const actx={n:ot12Count(k,{...e,end:''})+(el>43200?1:0),exc:!!e.actExc};
  const ns=ptype==='drama'?(ACT.isSummer(k)?1320:1200):1200;
  const isNight= ptype==='drama' ? (t=>{ if(s0>=ns) return true; if(s0<300) return s0+t<300; return s0+t>=ns; })
    : ptype==='ad' ? (t=>{ const a=(s0+t)%1440; return s0+t>=1440||a<300; })
    : (t=>{ if(s0>=1200||s0<240) return true; const a=s0+t; if(s0<360) return a<360||a>=1200; return a>=1200; });
  const multAt=t=>ACT.multAt(ptype,t,actx);
  let ot=0, night=0, adNight=false;
  for(let t=0;t*60<el;t++){ const secs=Math.min(60,el-t*60); if(t>=DM) ot+=perSec*multAt(t)*secs;
    if(ptype==='ad'){ if(isNight(t)) adNight=true; } else if(isNight(t)) night+=perSec*npct*secs; }
  if(adNight) night=rate*0.2;
  const tNow=Math.floor(el/60), daySec=DM*60, inOt=el>=daySec, nightNow=ptype!=='ad'&&isNight(tNow);
  const perHour=(inOt?hourly*multAt(tNow):0)+(nightNow?hourly*npct:0);
  let nextSec=0,nextM=0; if(inOt){ const m0=multAt(tNow); for(let t=tNow+1;t<tNow+600;t++){ const m=multAt(t); if(m!==m0){ nextSec=t*60-el; nextM=m; break; } } }
  return {rate,total:rate+ot+night,ot,night,inOt,mult:inOt?multAt(tNow):0,perHour,nightNow,hourly,daySec,roundUp:T.round==='up',nextSec,nextM};
}''')
rep('''  if(c.inOt){ const otSec=el-39600, inQ=otSec%900;
    q = inQ<480 ?''', '''  if(c.inOt){ const otSec=el-c.daySec, inQ=otSec%900;
    q = !c.roundUp&&inQ<480 ?''')
rep_re(r"const i=Math\.floor\(otSec/3600\); if\(i<6\)\{ const nextM=i<5\?OT_MULTS\[i\+1\]:4; q\+=`<div class=\"lv-row\"><span>בעוד \$\{mmss\(3600-otSec%3600\)\} עוברים ל-\$\{Math\.round\(nextM\*100\)\}%</span></div>`; \}",
"if(c.nextSec){ q+=`<div class=\"lv-row\"><span>בעוד ${mmss(c.nextSec)} עוברים ל-${Math.round(c.nextM*100)}%</span></div>`; }")
rep('''<b>${mmss(39600-el)}</b>''', '''<b>${mmss(c.daySec-el)}</b>''')
rep("""tdHM(39600-el)""", """tdHM(((ACT.TYPES[ACT.typeOf(e.ptype)]||{}).dayMin||660)*60-el)""")

open(P, 'w', encoding='utf-8').write(s)
print('patched OK')
s = open(P, encoding='utf-8').read()
rep("""    saveDay(k,{...(prev||{}),start:t,end:''});""", """    saveDay(k,{...(prev||{}),start:t,end:'',date:k,ptype:(prev&&prev.ptype)||defType(prev&&prev.client)});""")
rep("""    saveDay(open,{...prev,end:t});""", """    saveDay(open,{...prev,end:t,date:open,ot12n:ot12Count(open,{...prev,end:t})});""")
rep("""  const c=liveCalc({...e,dayRate:rate},el);""", """  const c=liveCalc({...e,date:k,dayRate:rate},el);""")
open(P, 'w', encoding='utf-8').write(s)
print('patched 2 OK')
# ---------- role per day ----------
s = open(P, encoding='utf-8').read()
rep('''    <label class="check" id="wOneDay" for="fOneDay">''', '''    <label for="fRole">התפקיד ביום הזה
      <select id="fRole"></select>
    </label>
    <label class="check" id="wOneDay" for="fOneDay">''')
rep('''const minRate=()=>ACT.minRate(window.__role,$('fOneDay').checked,$('fType').value);''',
'''const dayRole=()=>$('fRole').value||window.__role||'';
const minRate=()=>ACT.minRate(dayRole(),$('fOneDay').checked,$('fType').value);''')
rep("""'היומית לפי אקט ל'+((ACT.ROLE[window.__role]||{}).label||'תפקיד שלך')""", """'היומית לפי אקט ל'+((ACT.ROLE[dayRole()]||{}).label||'תפקיד שלך')""")
rep('''const o={ptype:$('fType').value,oneDay:$('fOneDay').checked,actExc:$('fExc').checked,date:k}; return o; }''',
'''const o={ptype:$('fType').value,role:$('fRole').value,oneDay:$('fOneDay').checked,actExc:$('fExc').checked,date:k}; return o; }
function defRole(project,client){
  const pick=f=>{ let best=null; for(const k in days){ const d=days[k]; if(k!==editingKey&&d.role&&f(d)&&(!best||k>best)) best=k; } return best?days[best].role:''; };
  const pr=(project||'').trim(), cl=(client||'').trim();
  return (pr&&pick(d=>(d.project||'').trim()===pr))||(cl&&pick(d=>(d.client||'').trim()===cl))||window.__role||'';
}''')
rep('''  typeTouched=false; $('fType').value=''', '''  $('fRole').innerHTML=ACT.optionsHtml(e.role||defRole(e.project,e.client)); roleTouched=false;
  typeTouched=false; $('fType').value=''')
rep('''let typeTouched=false; $('fType').addEventListener('change',()=>{ typeTouched=true; });''',
'''let typeTouched=false, roleTouched=false; $('fType').addEventListener('change',()=>{ typeTouched=true; });
$('fRole').addEventListener('change',()=>{ roleTouched=true; updHours(); showRateErr(rateBad()); });''')
rep('''  if(!typeTouched&&(!days[editingKey]||!days[editingKey].dayRate)){''', '''  if(!roleTouched&&(!days[editingKey]||!days[editingKey].role)){ const r=defRole($('fProject').value,$('fClient').value); if(r&&$('fRole').value!==r){ $('fRole').value=r; showRateErr(rateBad()); } }
  if(!typeTouched&&(!days[editingKey]||!days[editingKey].dayRate)){''')
open(P, 'w', encoding='utf-8').write(s)
print('patched 3 OK')
# ---------- lunch: late / shortened meal ----------
s = open(P, encoding='utf-8').read()
rep('''    <div class="calcline" id="hoursLine"></div>
    <label for="fTrav">''', '''    <div class="calcline" id="hoursLine"></div>
    <div class="timerow">
      <label for="fLunch">צהריים התחילו<input id="fLunch" type="time"></label>
      <label for="fLunchLen">משך הארוחה (דק׳)<input id="fLunchLen" type="number" inputmode="numeric" min="0" placeholder="45"></label>
    </div>
    <div class="calcline" id="lunchLine"></div>
    <label class="check" for="fGrace" id="wGrace" hidden><input type="checkbox" id="fGrace"><span>האיחור בגלל שוט שהתחיל בזמן והתארך (גרייס עד רבע שעה)</span></label>
    <label for="fTrav">''')
rep('''const o={ptype:$('fType').value,role:$('fRole').value,''', '''const o={lunch:$('fLunch').value,lunchLen:$('fLunchLen').value,grace:$('fGrace').checked,ptype:$('fType').value,role:$('fRole').value,''')
rep('''  const rSub=rBase+rOt+rNight+rTrav.amt+rKm+rToll+rPark+rEquip+rMisc+rItemsAmt;''',
'''  const meal=ACT.mealPay(ptype,e,hourly), rMealDelay=R(meal.delayAmt), rMealShort=R(meal.shortAmt);
  const rSub=rBase+rOt+rNight+rMealDelay+rMealShort+rTrav.amt+rKm+rToll+rPark+rEquip+rMisc+rItemsAmt;''')
rep('''  return {ptype,dayH:DM/60,''', '''  return {meal,mealDelay:rMealDelay,mealShort:rMealShort,ptype,dayH:DM/60,''')
# rows in the sheet
rep('''  {const t=c.trav; if(t.m) h+=''', '''  if(c.mealDelay) h+=`<div class="r"><span>איחור בארוחת צהריים <small>· ${c.meal.delay} דק׳${c.meal.paidDelay!==c.meal.delay?` (${c.meal.paidDelay} לתשלום)`:''} · ${Math.round(c.meal.delayPct*100)}% משעה</small></span><span>${money(c.mealDelay)}</span></div>`;
  if(c.mealShort) h+=`<div class="r"><span>ארוחה שקוצרה <small>· ${c.meal.short} דק׳ · פי 2</small></span><span>${money(c.mealShort)}</span></div>`;
  {const t=c.trav; if(t.m) h+=''')
# PDF rows
rep('''  if(c.trav.amt) row('זמן נסיעה',''', '''  if(c.mealDelay) row('איחור בארוחת צהריים',`${c.meal.delay} דק׳ · ${Math.round(c.meal.delayPct*100)}%`,money(c.mealDelay));
  if(c.mealShort) row('ארוחה שקוצרה',`${c.meal.short} דק׳ · פי 2`,money(c.mealShort));
  if(c.trav.amt) row('זמן נסיעה',''')
# sheet helpers
rep('''  if(!$('rateErr').hidden) showRateErr(rateBad());
}
function updHours(){''', '''  { const M=ACT.MEAL[ACT.typeOf(e.ptype)], ml=ACT.mealPay(e.ptype,e,0); $('fLunchLen').placeholder=String(M.len);
    $('lunchLine').textContent=!e.start?'':!e.lunch?`לפי אקט הצהריים צריכים להתחיל עד ${ml.deadline}`+(e.ptype==='ad'?' (7 שעות אחרי ארוחת בוקר, בהנחה שהייתה בתחילת היום)':''):ml.delay?`איחור של ${ml.delay} דקות בצהריים (היה צריך עד ${ml.deadline})`:`הצהריים היו בזמן (עד ${ml.deadline})`;
    const raw=e.lunch&&e.start?Math.max(0,((ACT.mealPay(e.ptype,{...e,grace:false},0).delay))):0; $('wGrace').hidden=!(raw>0&&raw<=15&&e.ptype!=='ad'); }
  if(!$('rateErr').hidden) showRateErr(rateBad());
}
function updHours(){''')
rep('''  $('fRole').innerHTML=ACT.optionsHtml(''', '''  $('fLunch').value=e.lunch||''; $('fLunchLen').value=e.lunchLen??''; $('fGrace').checked=!!e.grace;
  $('fRole').innerHTML=ACT.optionsHtml(''')
rep('''$('fProject').addEventListener('input',updHours);''', '''$('fProject').addEventListener('input',updHours);
for(const id of ['fLunch','fLunchLen','fGrace']){ $(id).addEventListener('input',updHours); $(id).addEventListener('change',updHours); }''')
# live meter: lunch reminder + "we went to lunch" button
rep('''  box.innerHTML=`<div class="lv-top">''', '''  { const ml=ACT.mealPay(e.ptype,{...e,lunch:e.lunch||''},c.hourly), elM=Math.floor(el/60);
    if(e.lunch){ q+=`<div class="lv-row"><span>🍽 צהריים התחילו ב-${esc(e.lunch)}${ml.delay?` · איחור ${ml.delay} דק׳`:''}</span>${ml.delayAmt?`<b>+₪${nf2d.format(ml.delayAmt)}</b>`:''}</div>`; }
    else if(elM<ml.by){ q+=`<div class="lv-row"><span>🍽 הצהריים צריכים להתחיל עד ${ml.deadline}</span><b>${mmss(ml.by*60-el)}</b></div><button type="button" class="lv-lunch" data-lunchnow="1">יצאנו לצהריים</button>`; }
    else { const d=elM-ml.by, pct=ACT.typeOf(e.ptype)==='ad'?1:(d<=30?0.5:1), pd=ACT.typeOf(e.ptype)==='ad'?Math.ceil(Math.max(1,d)/15)*15:d;
      q+=`<div class="lv-row"><span>⏰ איחור בצהריים: ${d} דק׳ · ${Math.round(pct*100)}%</span><b>+₪${nf2d.format(c.hourly*pct*pd/60)}</b></div><button type="button" class="lv-lunch" data-lunchnow="1">יצאנו לצהריים</button>`; } }
  box.innerHTML=`<div class="lv-top">''')
rep('''$('liveTog').addEventListener('click',''', '''$('liveBox').addEventListener('click',ev=>{ const b=ev.target.closest('[data-lunchnow]'); if(!b) return; const k=openShift(); if(!k) return; const prev={...days[k]}, t=nowHM(); saveDay(k,{...prev,lunch:t}); toast(`נרשם: צהריים ב-${t}`,()=>saveDay(k,prev)); });
$('liveTog').addEventListener('click',''')
open(P, 'w', encoding='utf-8').write(s)
print('patched 4 OK')
s = open(P, encoding='utf-8').read()
i = s.find('.lv-row{'); assert i > 0
s = s[:i] + '.lv-lunch{display:block;margin-top:10px;width:100%;border:0;border-radius:12px;padding:10px;font:inherit;font-weight:700;background:rgba(255,255,255,.2);color:inherit;cursor:pointer}\n' + s[i:]
open(P, 'w', encoding='utf-8').write(s)
print('patched 5 OK')
# ---------- day sheet in tabs + compact ----------
s = open(P, encoding='utf-8').read()
marks = ['    <label for="fClient">', '    <label for="fProject">', '    <label for="fPlace">',
 '    <div class="timerow">\n      <label for="fStart">', '    <div class="timerow">\n      <label for="fLunch">',
 '    <label for="fTrav">', '    <label for="fType">', '    <label for="fRole">', '    <label class="check" id="wOneDay"',
 '    <label for="fRate">', '    <div class="calcline" id="actLine">', '    <div class="calc" id="calcBox"',
 '    <label for="fNotes">', '    <label for="fDocNote">', '    <div class="field"><span>הוצאות נסיעה</span>',
 '    <div class="money3">\n      <label for="fEquip">', '    <div class="field"><span>פריטים נוספים</span>',
 '    <div class="field"><span id="discLbl">', '    <label class="check cancbox"', '    <div class="confirm" id="confirm">']
pos = [s.find(m) for m in marks]
assert all(p > 0 for p in pos) and pos == sorted(pos), pos
B = {i + 1: s[pos[i]:pos[i + 1]] for i in range(len(marks) - 1)}
new = ('''    <div class="tabs" role="tablist" aria-label="חלקי היום">
      <button type="button" role="tab" data-tab="det" aria-selected="true">פרטים</button>
      <button type="button" role="tab" data-tab="money" aria-selected="false">מחירים</button>
      <button type="button" role="tab" data-tab="hours" aria-selected="false">שעות ונוספות</button>
      <button type="button" role="tab" data-tab="pay" aria-selected="false">תשלום</button>
    </div>
    <div class="tp" data-tp="det">
''' + B[1] + '<div class="two">\n' + B[2] + B[3] + '</div>\n<div class="two">\n' + B[7] + B[8] + '</div>\n' + B[9] +
'''    </div>
    <div class="tp" data-tp="money" hidden>
''' + B[10] + B[6] + B[16] + B[17] + B[15] + B[18] + B[12] +
'''    </div>
    <div class="tp" data-tp="hours" hidden>
''' + B[4] + B[5] + B[11] +
'''    </div>
    <div class="tp" data-tp="pay" hidden>
''' + B[19] + B[13] + B[14] + '''    </div>
''')
s = s[:pos[0]] + new + s[pos[-1]:]
# compact look for the day sheet
css = '''
/* day sheet: tabs + compact */
#sheet{gap:8px}
#sheet .tabs{position:sticky;top:34px;z-index:2;display:grid;grid-template-columns:repeat(4,1fr);gap:3px;background:#E9EDF5;border-radius:12px;padding:3px;margin:0 -4px}
#sheet .tabs button{border:0;background:transparent;border-radius:9px;padding:7px 2px;font-size:13px;font-weight:700;color:var(--muted)}
#sheet .tabs button[aria-selected="true"]{background:#fff;color:var(--accent);box-shadow:0 1px 2px rgba(15,23,42,.12)}
#sheet .tp{display:flex;flex-direction:column;gap:8px}
#sheet .two{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#sheet .two>label{min-width:0}
#sheet label{font-size:13px;gap:2px}
#sheet input,#sheet select,#sheet textarea{padding:8px 10px;font-size:15px}
#sheet select{text-overflow:ellipsis}
#sheet textarea{min-height:44px}
#sheet .check{padding:7px 10px;font-size:13px}
#sheet .check input{width:20px;height:20px}
#sheet .calcline{margin-top:-2px;font-size:12.5px}
#sheet .field{gap:4px;font-size:13px}
#sheet .money3{gap:6px}
#sheet .calc .r{padding:6px 10px}
#sheet .btn{padding:10px}
.irow{display:grid;grid-template-columns:1fr 46px 72px 30px 26px;gap:4px;align-items:center}
.irow input{padding:7px 6px!important;font-size:14px!important;min-width:0}
.irow input[data-f="qty"],.irow input[data-f="price"]{text-align:center}
.irow .x,.irow .more{border:0;background:transparent;color:var(--muted);font-size:18px;padding:0;width:26px;height:30px}
.iextra{display:grid;grid-template-columns:72px 64px auto 1fr;gap:4px;align-items:center;margin-top:4px;font-size:12px;color:var(--muted)}
.iextra input{padding:6px!important;font-size:13px!important;text-align:center}
.iextra .free{border:1px solid var(--paid);color:var(--paid);background:transparent;border-radius:8px;padding:5px 8px;font-weight:700;font-size:12px}
.iextra .free[aria-pressed="true"]{background:var(--paid);color:var(--surface)}
.ilist{gap:6px}
.ihead{display:grid;grid-template-columns:1fr 46px 72px 30px 26px;gap:4px;font-size:11px;color:var(--muted);font-weight:600}
'''
rep('''.paybar{background:var(--accent);border-radius:0 0 18px 18px;''', css + '''.paybar{background:var(--accent);border-radius:0 0 18px 18px;''')
# items: one row each; discount, free and catalog number behind "⋯"
rep_re(r"function renderItems\(\)\{\n  \$\('itemList'\)\.innerHTML=sheetItems\.map\(\(it,i\)=>`<div class=\"item\">[\s\S]*?</div>`\)\.join\(''\);\n\}",
'''function renderItems(){
  $('itemList').innerHTML=(sheetItems.length?'<div class="ihead"><span>פריט</span><span style="text-align:center">כמות</span><span style="text-align:center">מחיר ₪</span><span></span><span></span></div>':'')+sheetItems.map((it,i)=>{ const open=!!(it._open||Number(it.disc)||it.sku); return `<div>
    <div class="irow"><input data-f="name" data-n="${i}" value="${esc(it.name||'')}" placeholder="שם הפריט" aria-label="שם הפריט"><input data-f="qty" data-n="${i}" type="number" inputmode="numeric" min="1" step="1" value="${it.qty??1}" aria-label="כמות"><input data-f="price" data-n="${i}" type="number" inputmode="decimal" min="0" step="any" value="${it.price??''}" placeholder="0" aria-label="מחיר ליחידה"><button type="button" class="more" data-more="${i}" aria-label="הנחה ומק״ט" aria-expanded="${open}">⋯</button><button type="button" class="x" data-rm="${i}" aria-label="מחיקת הפריט">×</button></div>
    <div class="iextra" ${open?'':'hidden'}><input data-f="disc" data-n="${i}" type="number" inputmode="decimal" min="0" max="100" step="any" value="${it.disc||''}" placeholder="הנחה %" aria-label="הנחה באחוזים"><input data-f="sku" data-n="${i}" value="${esc(it.sku||'')}" placeholder="מק״ט" aria-label="מק״ט" inputmode="numeric"><button type="button" class="free" data-free="${i}" aria-pressed="${Number(it.disc)===100}">חינם</button><span id="lt${i}">${itemTotalText(it)}</span></div>
  </div>`; }).join('');
}''')
rep('''$('itemList').addEventListener('click',ev=>{ const b=ev.target.closest('button'); if(!b) return;''',
'''$('itemList').addEventListener('click',ev=>{ const b=ev.target.closest('button'); if(!b) return;
  if(b.dataset.more!=null){ const it=sheetItems[Number(b.dataset.more)]; it._open=!(b.getAttribute('aria-expanded')==='true'); renderItems(); return; }''')
# tab switching
rep('''$('addItem').onclick=''', '''function showTab(t){ $('sheet').querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.tab===t))); $('sheet').querySelectorAll('[data-tp]').forEach(p=>p.hidden=p.dataset.tp!==t); }
$('sheet').querySelector('.tabs').addEventListener('click',ev=>{ const b=ev.target.closest('[data-tab]'); if(b) showTab(b.dataset.tab); });
$('addItem').onclick=''')
rep('''  if(rateBad()){ showRateErr(true); $('fRate').focus();''', '''  if(rateBad()){ showRateErr(true); showTab('money'); $('fRate').focus();''')
rep('''function openDay(k){ try{showRateErr(false)}catch(_){}''', '''function openDay(k){ try{showRateErr(false)}catch(_){} try{showTab('det')}catch(_){}''')
open(P, 'w', encoding='utf-8').write(s)
print('patched 6 OK')
# ---------- items: move up / down ----------
s = open(P, encoding='utf-8').read()
rep('''.irow{display:grid;grid-template-columns:1fr 46px 72px 30px 26px;gap:4px;align-items:center}''',
'''.irow{display:grid;grid-template-columns:1fr 44px 66px 22px 24px 24px;gap:4px;align-items:center}
.irow .mvs{display:flex;flex-direction:column;gap:2px}
.irow .mvs button{border:0;background:var(--bg);color:var(--muted);border-radius:5px;font-size:10px;line-height:1;padding:3px 0;width:22px}
.irow .mvs button:disabled{opacity:.3}''')
rep('''.ihead{display:grid;grid-template-columns:1fr 46px 72px 30px 26px;''', '''.ihead{display:grid;grid-template-columns:1fr 44px 66px 22px 24px 24px;''')
rep('''<span style="text-align:center">מחיר ₪</span><span></span><span></span></div>':'')''', '''<span style="text-align:center">מחיר ₪</span><span></span><span></span><span></span></div>':'')''')
rep('''placeholder="0" aria-label="מחיר ליחידה"><button type="button" class="more"''', '''placeholder="0" aria-label="מחיר ליחידה"><span class="mvs"><button type="button" data-up="${i}" aria-label="להזיז למעלה" ${i===0?'disabled':''}>▲</button><button type="button" data-dn="${i}" aria-label="להזיז למטה" ${i===sheetItems.length-1?'disabled':''}>▼</button></span><button type="button" class="more"''')
rep('''  if(b.dataset.more!=null){''', '''  if(b.dataset.up!=null||b.dataset.dn!=null){ const i=Number(b.dataset.up??b.dataset.dn), j=b.dataset.up!=null?i-1:i+1; if(j<0||j>=sheetItems.length) return; [sheetItems[i],sheetItems[j]]=[sheetItems[j],sheetItems[i]]; renderItems(); updHours(); return; }
  if(b.dataset.more!=null){''')
open(P, 'w', encoding='utf-8').write(s)
print('patched 7 OK')
# ---------- accordion ----------
import sys as _s; _s.path.insert(0, '/home/claude')
from acc_patch import accordion
s = open(P, encoding='utf-8').read(); s = accordion(s, rep)
open(P, 'w', encoding='utf-8').write(s); print('patched 8 OK')
# ---------- role of the day: picker by department ----------
s = open(P, encoding='utf-8').read()
rep('''    <label for="fRole">התפקיד ביום הזה
      <select id="fRole"></select>
    </label>''', '''    <div class="field rolef"><span>התפקיד ביום הזה</span>
      <input type="hidden" id="fRole">
      <button type="button" class="rolebtn" id="fRoleBtn" aria-expanded="false"><b id="fRoleName">בחרו תפקיד</b><small id="fRoleRate"></small><i aria-hidden="true">‹</i></button>
      <div class="rolepick" id="rolePick" hidden></div>
    </div>''')
rep('''#sheet .two>label{min-width:0}''', '''#sheet .two>label{min-width:0}
#sheet .two:has(.rolef){grid-template-columns:1fr}
.rolebtn{display:flex;align-items:center;gap:8px;width:100%;border:1px solid var(--line);background:var(--surface);border-radius:12px;padding:9px 12px;font:inherit;text-align:right;cursor:pointer}
.rolebtn b{font-size:15px;color:var(--ink)}
.rolebtn small{flex:1;font-size:12.5px;color:var(--muted);text-align:left}
.rolebtn i{font-style:normal;font-size:18px;color:var(--muted);transition:transform .15s}
.rolebtn[aria-expanded="true"]{border-color:var(--accent)}
.rolebtn[aria-expanded="true"] i{transform:rotate(-90deg)}
.rolepick{display:flex;flex-direction:column;gap:4px;background:var(--bg);border-radius:12px;padding:6px}
.rolepick .dh{display:flex;align-items:center;gap:8px;width:100%;border:0;background:var(--surface);border-radius:10px;padding:8px 12px;font:inherit;font-weight:700;font-size:14px;color:var(--ink);text-align:right;cursor:pointer}
.rolepick .dh small{flex:1;font-weight:400;font-size:12px;color:var(--muted)}
.rolepick .dh i{font-style:normal;color:var(--muted);transition:transform .15s}
.rolepick .dh[aria-expanded="true"]{background:var(--accent);color:#fff}
.rolepick .dh[aria-expanded="true"] small,.rolepick .dh[aria-expanded="true"] i{color:#fff}
.rolepick .dh[aria-expanded="true"] i{transform:rotate(-90deg)}
.rolepick .rl{display:flex;flex-direction:column;gap:2px;padding:2px 6px 6px}
.rolepick .rl button{display:flex;justify-content:space-between;gap:8px;border:0;background:transparent;border-radius:8px;padding:8px 10px;font:inherit;font-size:14px;color:var(--ink);text-align:right;cursor:pointer}
.rolepick .rl button span{color:var(--muted);font-size:13px}
.rolepick .rl button[aria-pressed="true"]{background:var(--accent-soft);color:var(--accent);font-weight:700}''')
rep('''  $('fRole').innerHTML=ACT.optionsHtml(e.role||defRole(e.project,e.client)); roleTouched=false;''',
'''  setRole(e.role||defRole(e.project,e.client)); roleTouched=false;''')
rep('''if(r&&$('fRole').value!==r){ $('fRole').value=r;''', '''if(r&&$('fRole').value!==r){ setRole(r);''')
rep('''$('fRole').addEventListener('change',()=>{ roleTouched=true;''', '''// role picker: departments that open in place, one at a time
let roleDept=-1;
function roleRateTxt(id){ const m=ACT.minRate(id,$('fOneDay').checked,$('fType').value); return m?'מינימום ₪'+m.toLocaleString('he-IL'):''; }
function setRole(id){ $('fRole').value=id||''; const r=ACT.ROLE[id]; $('fRoleName').textContent=r?r.label:'בחרו תפקיד'; $('fRoleRate').textContent=r?[r.dept,roleRateTxt(id)].filter(Boolean).join(' · '):''; closeRolePick(); }
function closeRolePick(){ $('rolePick').hidden=true; $('fRoleBtn').setAttribute('aria-expanded','false'); }
function renderRolePick(){ const cur=$('fRole').value;
  $('rolePick').innerHTML=ACT.DEPTS.map(([dept,list],i)=>{ const open=i===roleDept, has=list.some(r=>r[0]===cur);
    return `<button type="button" class="dh" data-dept="${i}" aria-expanded="${open}">${dept}<small>${has&&!open?(ACT.ROLE[cur]||{}).label||'':list.length+' תפקידים'}</small><i aria-hidden="true">‹</i></button>`+(open?`<div class="rl">${list.map(r=>`<button type="button" data-role="${r[0]}" aria-pressed="${r[0]===cur}">${r[1]}<span>${roleRateTxt(r[0])}</span></button>`).join('')}</div>`:''); }).join('')
    +`<button type="button" class="dh" data-role="other" aria-expanded="false">${ACT.ROLE.other.label}<small></small><i aria-hidden="true"></i></button>`; }
$('fRoleBtn').addEventListener('click',()=>{ if(!$('rolePick').hidden){ closeRolePick(); return; } const cur=$('fRole').value; roleDept=ACT.DEPTS.findIndex(([,l])=>l.some(r=>r[0]===cur)); renderRolePick(); $('rolePick').hidden=false; $('fRoleBtn').setAttribute('aria-expanded','true'); });
$('rolePick').addEventListener('click',ev=>{ const d=ev.target.closest('[data-dept]'); if(d){ const i=Number(d.dataset.dept); roleDept=roleDept===i?-1:i; renderRolePick(); return; }
  const b=ev.target.closest('[data-role]'); if(!b) return; setRole(b.dataset.role); $('fRole').dispatchEvent(new Event('change')); });
for(const id of ['fType','fOneDay']) $(id).addEventListener('change',()=>{ const v=$('fRole').value; if(v) $('fRoleRate').textContent=[(ACT.ROLE[v]||{}).dept,roleRateTxt(v)].filter(Boolean).join(' · '); });
$('fRole').addEventListener('change',()=>{ roleTouched=true;''')
open(P, 'w', encoding='utf-8').write(s)
print('patched 9 OK')
s = open(P, encoding='utf-8').read()
rep('''function updAct(e){
''', '''function updAct(e){
  { const v=$('fRole').value; if(v&&ACT.ROLE[v]) $('fRoleRate').textContent=[ACT.ROLE[v].dept,roleRateTxt(v)].filter(Boolean).join(' · '); }
''')
open(P, 'w', encoding='utf-8').write(s); print('patched 10 OK')
# ---------- journal on the right, opens first ----------
s = open(P, encoding='utf-8').read()
rep('''<button data-app="biz" aria-pressed="false">העסק</button><button data-app="journal" aria-pressed="false">יומן</button>''',
'''<button data-app="journal" aria-pressed="false">יומן</button><button data-app="biz" aria-pressed="false">העסק</button>''')
rep('''    else if(last==='journal'){S.view='journal';S.stack=[{view:'journal',txCat:null,txFilter:'all',y:0}]}''',
'''    else if(h0!=='biz'){S.view='journal';S.stack=[{view:'journal',txCat:null,txFilter:'all',y:0}]}''')
rep('''    if(dx>0&&!inJ){setLastApp('journal');navTo('journal')}
    else if(dx<0&&inJ){setLastApp('biz');''', '''    if(dx<0&&!inJ){setLastApp('journal');navTo('journal')}
    else if(dx>0&&inJ){setLastApp('biz');''')
open(P, 'w', encoding='utf-8').write(s); print('patched 11 OK')
# ---------- short rest between consecutive days of the same production ----------
s = open(P, encoding='utf-8').read()
rep('''function keyFor(e){''', '''// ACT: 11 hours between the end of one day and the start of the next (Thursday to Friday: 10),
// for consecutive days of the same production. Shortened rest, counted in quarter-hours rounded up:
// first hour by occurrence in the production (50% / 100% / 125%), second hour 125%, third 150%,
// fourth 250%, fifth and on 500% of the hourly value.
function prevKeyOf(k){ const d=new Date(k+'T12:00:00'); d.setDate(d.getDate()-1); return keyOf(d); }
function sameProd(a,b){ const pa=(a.project||'').trim(), pb=(b.project||'').trim(); if(pa||pb) return pa===pb; const ca=(a.client||'').trim(); return !!ca&&ca===(b.client||'').trim(); }
function restShort(k,e){
  if(!e||!e.start||e.cancelled) return null; const pk=prevKeyOf(k), p=days[pk];
  if(!p||!p.start||!p.end||p.cancelled||!sameProd(p,e)) return null;
  const toM=x=>{ const [h,m]=x.split(':').map(Number); return h*60+m; };
  const rest=1440+toM(e.start)-(toM(p.start)+minutesOf(p)), req=new Date(pk+'T12:00:00').getDay()===4?600:660;
  return {req,rest,short:Math.max(0,req-rest),pk};
}
function restPay(k,e,hourly){
  const r=restShort(k,e); if(!r||r.short<=0) return null; const q=Math.ceil(r.short/15);
  const n=Object.keys(days).filter(x=>x<k&&sameProd(days[x],e)).filter(x=>{ const z=restShort(x,days[x]); return z&&z.short>0; }).length+1;
  const first=[0.5,1,1.25][Math.min(n,3)-1]; let amt=0;
  for(let j=0;j<q;j++){ const h=Math.floor(j/4); amt+=hourly*(h===0?first:h===1?1.25:h===2?1.5:h===3?2.5:5)/4; }
  return {...r,q,n,first,amt};
}
function keyFor(e){''')
rep('''  const meal=ACT.mealPay(ptype,e,hourly), rMealDelay=R(meal.delayAmt), rMealShort=R(meal.shortAmt);
  const rSub=rBase+rOt+rNight+rMealDelay+rMealShort+''', '''  const meal=ACT.mealPay(ptype,e,hourly), rMealDelay=R(meal.delayAmt), rMealShort=R(meal.shortAmt);
  const rest=restPay(dk,e,hourly), rRest=R(rest?rest.amt:0);
  const rSub=rBase+rOt+rNight+rMealDelay+rMealShort+rRest+''')
rep('''  return {meal,mealDelay:rMealDelay,''', '''  return {rest,restAmt:rRest,meal,mealDelay:rMealDelay,''')
rep('''  if(c.mealDelay) h+=`<div class="r"><span>איחור בארוחת צהריים''', '''  if(c.restAmt) h+=`<div class="r"><span>מנוחה קצרה מאתמול <small>· ${hm(c.rest.rest)} במקום ${c.rest.req/60} שעות · פעם ${c.rest.n} בהפקה</small></span><span>${money(c.restAmt)}</span></div>`;
  if(c.mealDelay) h+=`<div class="r"><span>איחור בארוחת צהריים''')
rep('''  if(c.mealDelay) row('איחור בארוחת צהריים',''', '''  if(c.restAmt) row('מנוחה קצרה בין ימי צילום',`${hm(c.rest.rest)} במקום ${c.rest.req/60} שעות`,money(c.restAmt));
  if(c.mealDelay) row('איחור בארוחת צהריים',''')
rep('''    <div class="calcline" id="hoursLine"></div>
    <div class="timerow">
      <label for="fLunch">''', '''    <div class="calcline" id="hoursLine"></div>
    <div class="calcline" id="restLine"></div>
    <div class="timerow">
      <label for="fLunch">''')
rep('''  { const M=ACT.MEAL[ACT.typeOf(e.ptype)], ml=''', '''  { const kk=editingKey||keyOf(todayDate()), r=restShort(kk,{...e,client:$('fClient').value.trim(),project:$('fProject').value.trim()});
    $('restLine').textContent=!r?'':r.short>0?`מנוחה מאתמול: ${hm(r.rest)} שעות, פחות מ־${r.req/60} שעות לפי אקט. מגיע פיצוי`:`מנוחה מאתמול: ${hm(r.rest)} שעות (לפחות ${r.req/60} לפי אקט)`;
    $('restLine').style.color=r&&r.short>0?'var(--bad,#CF2F57)':''; }
  { const M=ACT.MEAL[ACT.typeOf(e.ptype)], ml=''')
open(P, 'w', encoding='utf-8').write(s); print('patched 12 OK')
# ---------- calendar: leave room above the month summary bar ----------
s = open(P, encoding='utf-8').read()
rep('''const avail=window.innerHeight-top-10-(sb?sb.offsetHeight:0); const ch=Math.max(44,Math.floor(avail/rows));''',
'''const gs=getComputedStyle(g), gap=parseFloat(gs.rowGap)||0, card=g.parentElement?parseFloat(getComputedStyle(g.parentElement).paddingBottom)||0:0; const avail=window.innerHeight-top-28-card-(sb?sb.offsetHeight:0)-gap*(rows-1); const ch=Math.max(44,Math.floor(avail/rows));''')
open(P, 'w', encoding='utf-8').write(s); print('patched 13 OK')

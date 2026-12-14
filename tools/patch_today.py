# "על הסט" stage 2: the "היום" screen (live meter, this week in the journal, navigation), between יומן and העסק.
import sys
P = '/home/claude/al-haset-repo/index.html'
s = open(P, encoding='utf-8').read()

def rep(old, new, count=1):
    global s
    n = s.count(old)
    if n != count:
        sys.exit(f'expected {count} got {n}: {old[:90]!r}')
    s = s.replace(old, new)

# switcher: יומן | היום | העסק (right to left)
rep('''<button data-app="journal" aria-pressed="false">יומן</button><button data-app="biz" aria-pressed="false">העסק</button>''',
    '''<button data-app="journal" aria-pressed="false">יומן</button><button data-app="today" aria-pressed="false">היום</button><button data-app="biz" aria-pressed="false">העסק</button>''')
rep('''  if(S.view==='today'||(S.view==='journal'&&!S.isOwner))S.view='home';''', '''  if((S.view==='today'||S.view==='journal')&&!S.isOwner)S.view='home';''')
rep('''const VIEW_NAMES={home:'סקירה',''', '''const VIEW_NAMES={today:'היום',home:'סקירה',''')
rep('''    if(h0==='journal'||h0==='start'||h0==='finish'){''', '''    if(h0==='today'){S.view='today';S.stack=[{view:'today',txCat:null,txFilter:'all',y:0}]}
    else if(h0==='journal'||h0==='start'||h0==='finish'){''')
# swipe: journal (right) <-> today <-> business (left)
rep('''    const inJ=S.view==='journal';
    if(dx<0&&!inJ){setLastApp('journal');navTo('journal')}
    else if(dx>0&&inJ){setLastApp('biz');''', '''    const inJ=S.view==='journal',inT=S.view==='today';
    if(dx>0&&inJ){setLastApp('today');navTo('today')}
    else if(dx<0&&inT){setLastApp('journal');navTo('journal')}
    else if(dx<0&&!inJ){setLastApp('today');navTo('today')}
    else if(dx>0&&inT){setLastApp('biz');''')

# the screen itself
i = s.find('function renderToday(){'); j = s.find("$('todayHost').addEventListener('click'", i)
s = s[:i] + r'''const TD_WD=['א׳','ב׳','ג׳','ד׳','ה׳','ו׳','ש׳'];
const TD_NAV='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l18-8-8 18-2-8z"/></svg>';
const tdNavUrl=(J,pl)=>J.isUrl(pl)&&/google\.|goo\.gl/i.test(pl)?J.gmapUrl(pl):J.wazeUrl(pl);
const tdMMSS=s=>{s=Math.max(0,Math.floor(s));const h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s%60;return (h?h+':'+String(m).padStart(2,'0'):m)+':'+String(x).padStart(2,'0')};
function tdLive(J,k){
  const e=J.days[k];let rate=Number(e.dayRate)||0,guess=false;if(!rate){const b=J.lastRateFor(e.client);if(b){rate=b.v;guess=true}}
  const n=new Date(),nowSec=n.getHours()*3600+n.getMinutes()*60+n.getSeconds(),[sh,sm]=String(e.start||'0:0').split(':').map(Number);
  let el=nowSec-(sh*60+sm)*60;if(el<0||k.slice(0,10)!==J.localKey(0))el+=86400;el=Math.max(0,Math.min(el,86400));
  if(!rate)return {ot:false,amt:'',time:tdHM(el)+' שעות',q:'כדי שהמונה יספור, צריך תעריף יומי. לחיצה על "פתיחת היום" מוסיפה אותו.'};
  const c=J.liveCalc({...e,date:k.slice(0,10),dayRate:rate},el);let q;
  if(c.inOt){const otSec=el-c.baseSec,inQ=otSec%900;q=(c.roundUp||inQ>=480?'✓ הרבע הזה כבר שלך · הבא בעוד '+tdMMSS(900-inQ):'⏳ עוד '+tdMMSS(480-inQ)+' והרבע הזה נספר לך')+' · 🔥 '+Math.round(c.mult*100)+'%';
    if(c.nextSec)q+=' · בעוד '+tdMMSS(c.nextSec)+' עוברים ל-'+Math.round(c.nextM*100)+'%'}
  else q='הנוספות מתחילות בעוד '+tdMMSS(c.baseSec-el);
  if(guess)q+=' · לפי התעריף האחרון אצל הלקוח';
  return {ot:c.inOt,night:c.nightNow,amt:tdMoney2(c.total),time:tdHM(el)+' שעות',q};
}
function tdTick(){
  clearTimeout(tdTimer);const J=window.__J;if(S.view!=='today'||!J)return;
  const k=J.openShift(),box=$('tdShift');
  if(!k||!box||box.dataset.k!==k){renderToday();return}
  const r=tdLive(J,k);box.classList.toggle('ot',r.ot);
  const a=$('tdAmt');if(a)a.textContent=r.amt;const t=$('tdTime');if(t)t.textContent=r.time;const q=$('tdQ');if(q)q.textContent=r.q;
  tdTimer=setTimeout(tdTick,1000-(Date.now()%1000)+20);
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&S.view==='today')renderToday()});
function renderToday(){
  const T=$('todayHost'),J=window.__J;clearTimeout(tdTimer);
  if(!J){T.innerHTML='<div class="td-card td-empty">טוען…</div>';return}
  const days=J.days,tk=J.localKey(0),now=new Date(),hr=now.getHours();
  const hi=hr>=5&&hr<12?'בוקר טוב':hr>=12&&hr<17?'צהריים טובים':hr>=17&&hr<21?'ערב טוב':'לילה טוב';
  let hd='';try{const h=J.heb(J.fromKey(tk));hd=J.gem(h.d)+' ב'+J.hebMonthName(h)}catch(_){}
  let h='<div class="td-hi"><b>'+hi+(S.settings&&S.settings.bizName?', '+esc(S.settings.bizName):'')+'</b><span>יום '+J.WD[now.getDay()]+' · '+now.getDate()+'.'+(now.getMonth()+1)+(hd?' · '+esc(hd):'')+'</span></div>';
  // now: a running day, a day planned for later today, or nothing yet
  const ok=J.openShift(),pk=ok?null:J.plannedToday(),topK=ok||pk||'';
  if(ok){const e=days[ok],r=tdLive(J,ok),pl=(e.place||'').trim();
    h+='<section class="td-shift'+(r.ot?' ot':'')+'" id="tdShift" data-k="'+esc(ok)+'"><div class="td-hrow"><span class="o">בעבודה'+(e.client?' אצל '+esc(e.client):'')+' · מ-'+esc(e.start)+(r.night?' · 🌙 לילה':'')+'</span><span class="td-pill" id="tdTime">'+esc(r.time)+'</span></div>'
      +(r.amt?'<div class="td-big" id="tdAmt">'+r.amt+'</div>':'')+'<div class="td-q" id="tdQ">'+esc(r.q)+'</div>'
      +'<div class="td-acts"><button class="td-btn" data-td="finish">סיימתי לעבוד</button><button class="td-btn wz" data-td="open:'+esc(ok)+'">פתיחת היום</button>'+(pl?'<a class="td-btn wz" href="'+esc(tdNavUrl(J,pl))+'" target="_blank" rel="noopener" aria-label="ניווט">'+TD_NAV+'</a>':'')+'</div></section>';
    tdTimer=setTimeout(tdTick,1000-(Date.now()%1000)+20);
  } else if(pk){const e=days[pk],pl=(e.place||'').trim();
    h+='<section class="td-shift plan"><div class="td-hrow"><span class="c-mu">היום</span><span class="td-pill" style="background:var(--accent-soft);color:var(--accent)">מתחיל ב-'+esc(e.start)+' · המונה יתחיל לבד</span></div>'
      +'<div class="td-pl">'+esc(e.client||e.project||'יום עבודה')+(pl&&!J.isUrl(pl)?'<span class="c-mu" style="font-size:14px;font-weight:500"> · '+esc(pl)+'</span>':'')+'</div>'
      +'<div class="td-acts">'+(pl?'<a class="td-btn wz" style="flex:1" href="'+esc(tdNavUrl(J,pl))+'" target="_blank" rel="noopener">'+TD_NAV+'ניווט</a>':'')+'<button class="td-btn'+(pl?' ghost':'')+'" data-td="start">התחלתי עכשיו</button></div></section>';
    tdTimer=setTimeout(()=>{if(S.view==='today')renderToday()},Math.max(1000,60000-(Date.now()%60000)+50));
  } else {const tj=J.jobKeys(tk).map(x=>days[x]).find(e=>e&&!e.end&&!J.isCanc(e));
    h+='<section class="td-card" style="flex-direction:row;align-items:center;gap:10px"><span style="flex:1;font-size:14px" class="c-mu">'+(tj?'היום: <b style="color:var(--ink)">'+esc(tj.client||tj.project||'עבודה')+'</b>':'אין עבודה ביומן להיום')+'</span><button class="td-btn" style="flex:none;background:#0F766E;color:#fff;padding:10px 16px" data-td="start">התחלתי לעבוד</button></section>';
  }
  // the month in the journal + what clients owe
  const m0=tk.slice(0,7);let mon=0,cnt=0;for(const k in days){if(k.slice(0,7)===m0&&k.slice(0,10)<=tk){const v=J.billOf(days[k]);if(v>0){mon+=v;cnt++}}}
  const D=J.debtList(),dt=D.reduce((a,x)=>a+x.d,0),cl=new Set(D.map(x=>(x.e.client||x.e.project||'בלי לקוח').trim())).size,old=D.filter(x=>x.age>30).length;
  h+='<div class="td-two"><button class="td-card" data-td="debts"><span class="td-ic b-or c-or">⏳</span><span class="td-lbl">חייבים לי</span><span class="td-amt'+(dt>0?' c-or':'')+'">'+tdMoney(dt)+'</span><span class="td-note '+(D.length?'c-or':'c-gr')+'">'+(D.length?(cl===1?'לקוח אחד':cl+' לקוחות')+(old?' · '+old+' מעל 30 יום':''):'הכל שולם ✓')+'</span></button>'
    +'<button class="td-card" data-td="journal"><span class="td-ic b-gr c-gr">₪</span><span class="td-lbl">הכנסות ביומן החודש</span><span class="td-amt">'+tdMoney(mon)+'</span><span class="td-note c-mu">'+(cnt===1?'עבודה אחת':cnt+' עבודות')+' · לפני מע״מ</span></button></div>';
  // this week in the journal
  const list=[];for(let i=0;i<7;i++){const dk=J.localKey(i);J.jobKeys(dk).forEach(k=>{const e=days[k];if(k!==topK&&e&&(e.client||e.project||e.start||e.dayRate||e.place))list.push({k,e,dk,i})})}
  h+='<section class="td-card td-week"><div class="td-head"><b>השבוע ביומן</b><button class="td-link" data-td="journal">לכל היומן ←</button></div>';
  if(!list.length)h+='<div class="td-empty">'+(topK?'אין עוד עבודות בשבוע הקרוב':'אין עבודות רשומות בשבוע הקרוב')+'</div>';
  list.slice(0,6).forEach((x,ix)=>{const e=x.e,d=J.fromKey(x.dk),pl=(e.place||'').trim(),canc=J.isCanc(e),done=!!e.end&&x.i===0,amt=J.billOf(e);
    const sub=[e.start?e.start+(e.end?'–'+e.end:''):'',pl?(J.isUrl(pl)?'מיקום שמור':pl):'',canc?'בוטל':''].filter(Boolean).join(' · ');
    if(ix)h+='<div class="td-sep"></div>';
    h+='<div class="td-row"><button class="td-job'+(x.i===0?' today':'')+(done?' done':'')+(canc?' canc':'')+'" data-td="open:'+esc(x.k)+'"><span class="td-dt"><small>'+(x.i===0?'היום':x.i===1?'מחר':TD_WD[d.getUTCDay()])+'</small><b>'+d.getUTCDate()+'</b></span><span class="td-jm"><b>'+esc(e.client||e.project||'עבודה')+(e.client&&e.project?' · '+esc(e.project):'')+'</b><span>'+esc(sub||'בלי שעות עדיין')+'</span></span>'+(amt>0.5&&!canc?'<span class="td-jp">'+tdMoney(amt)+'</span>':'')+'</button>'
      +(pl&&!canc&&!done?'<a class="td-wz" href="'+esc(tdNavUrl(J,pl))+'" target="_blank" rel="noopener" aria-label="ניווט ל'+esc(J.isUrl(pl)?'מיקום':pl)+'">'+TD_NAV+'</a>':'')+'</div>';
  });
  if(list.length>6)h+='<button class="td-link" data-td="journal" style="align-self:center">ועוד '+(list.length-6)+' ביומן</button>';
  h+='</section>';
  T.innerHTML=h;
}
''' + s[j:]
rep('''  if(a==='start'&&J){J.clockAction('start');renderToday()}
  else if(a==='finish'&&J){J.clockAction('finish');renderToday()}
  else if(a==='journal'){setLastApp('journal');navTo('journal')}''', '''  if(a==='start'&&J){J.clockAction('start');renderToday()}
  else if(a==='finish'&&J){J.clockAction('finish');renderToday()}
  else if(a==='debts'&&J){setLastApp('journal');navTo('journal');setTimeout(()=>J.showDebts&&J.showDebts(),80)}
  else if(a==='journal'){setLastApp('journal');navTo('journal')}''')
rep('''else if(a.startsWith('open:')&&J){const k=a.slice(5);navTo('journal');''', '''else if(a.startsWith('open:')&&J){const k=a.slice(5);setLastApp('journal');navTo('journal');''')

# styles: rows with a navigation button, done/cancelled, and the dark theme
rep('''.td-q{font-size:13px;background:rgba(255,255,255,.16);border-radius:12px;padding:8px 10px}''', '''.td-q{font-size:13px;background:rgba(255,255,255,.16);border-radius:12px;padding:8px 10px}
.td-row{display:flex;align-items:center;gap:10px}
.td-wz{width:40px;height:40px;flex:none;border-radius:12px;background:#E0F5FF;color:#0369A1;display:grid;place-items:center}
.td-job.done .td-dt{background:#EEF1F6;color:#64748B}
.td-job.canc{opacity:.55}
.td-shift.plan .td-btn.ghost{background:var(--accent-soft);color:var(--accent);flex:none;padding:11px 14px}
.td-shift .td-btn.wz:not(a){font-size:14px}
.td-shift.ot .td-btn.wz{color:#fff}
html.in-today body{background:var(--bg)}
#todayHost{color:var(--ink)}
#todayHost .td-card,#todayHost .td-shift.plan{background:var(--surface);color:var(--ink)}
#todayHost .td-hi span,#todayHost .td-lbl,#todayHost .td-jm span,#todayHost .td-empty,#todayHost .c-mu{color:var(--muted)}
#todayHost .td-sep{background:var(--line)}
#todayHost .td-link{color:var(--accent)}
#todayHost .td-dt{background:var(--accent-soft);color:var(--accent)}
#todayHost .td-job.today .td-dt{background:var(--accent);color:#fff}''')

open(P, 'w', encoding='utf-8').write(s)
print('patch_today OK')

# "על הסט": each user connects his own Google Calendar (gcal.js plays the calendar connector the journal already uses)
import sys
P = '/home/claude/al-haset-repo/index.html'
s = open(P, encoding='utf-8').read()
def rep(old, new, count=1):
    global s
    n = s.count(old)
    if n != count: sys.exit(f'expected {count} got {n}: {old[:90]!r}')
    s = s.replace(old, new)

rep('<script src="fb-shim.js"></script>', '<script src="fb-shim.js"></script>\n<script src="https://accounts.google.com/gsi/client" async></script>\n<script src="gcal.js"></script>')

# events start at arrival time; title follows what the calendar shows
rep("""function gcalTimes(k,e){ const dk=dOf(k), [hh,mm]=e.start.split(':').map(Number); const p2=n=>String(n).padStart(2,'0');
  const [y,mo,d]=dk.split('-').map(Number); let eh=hh+11, em=mm; if(e.end){ const [a,b]=e.end.split(':').map(Number); eh=a<hh||(a===hh&&b<=mm)?a+24:a; em=b; }
  const s0=`${dk}T${p2(hh)}:${p2(mm)}:00`;""", """function gcalTimes(k,e){ const dk=dOf(k), [hh,mm]=e.start.split(':').map(Number); const p2=n=>String(n).padStart(2,'0');
  const [y,mo,d]=dk.split('-').map(Number); let eh=hh+11, em=mm; if(e.end){ const [a,b]=e.end.split(':').map(Number); eh=a<hh||(a===hh&&b<=mm)?a+24:a; em=b; }
  const sd=new Date(Date.UTC(y,mo-1,d,hh,mm-(Number(e.early)||0))); const s0=`${sd.toISOString().slice(0,10)}T${p2(sd.getUTCHours())}:${p2(sd.getUTCMinutes())}:00`;""")
rep("""  return {summary:'צילום · '+((e.client||e.project||'').trim()||'יום עבודה')+(e.client&&e.project?' · '+e.project.trim():''), ...gcalTimes(k,e),
    location:url?'':pl, description:'יום צילום מהיומן שלי'+(url?'\\nמיקום: '+pl:'')""",
    """  const who=(typeof whoOf==='function'?whoOf(e):(e.client||e.project||'').trim());
  return {summary:'צילום · '+(who||'יום עבודה')+(e.project&&who!==e.project.trim()?' · '+e.project.trim():''), ...gcalTimes(k,e),
    location:url?'':pl, description:'יום צילום מהיומן שלי'+(e.start&&Number(e.early)>0?`\\nהגעה ${gcalTimes(k,e).startTime.slice(11,16)} · תחילת צילום ${e.start}`:'')+(url?'\\nמיקום: '+pl:'')""")
# quiet mode for adding many days at once
rep("""toast('האירוע הוסר מהיומן של גוגל'); gcalOK=true; return; }""", """if(!window.__gcalQuiet) toast('האירוע הוסר מהיומן של גוגל'); gcalOK=true; return; }""")
rep("""    gcalOK=true; toast(useId?'עודכן גם ביומן של גוגל ✓':'נוסף ליומן של גוגל ✓ · וויז יזכיר מתי לצאת');
  }catch(err){ gcalOK=false; if(!gcalWarned){""", """    gcalOK=true; if(!window.__gcalQuiet) toast(useId?'עודכן גם ביומן של גוגל ✓':'נוסף ליומן של גוגל ✓ · וויז יזכיר מתי לצאת');
  }catch(err){ gcalOK=false; if(window.__gcalQuiet) throw err; if(window.alHasetCal&&alHasetCal.on()&&err&&err.code==='no_token'){ toast('כדי לעדכן את יומן גוגל צריך לאשר שוב: תפריט ← יומן גוגל'); return; } if(!gcalWarned){""")
# with the calendar connected, the manual "add to calendar" button isn't needed
rep("""  if(!st||dk<localKey(0)||gcalOK){ a.hidden=true; return; }""", """  if(!st||dk<localKey(0)||gcalOK||(window.alHasetCal&&alHasetCal.on())){ a.hidden=true; return; }""")
rep("""(o=>{ window.__J=o; })({ HEB_MONTHS, WD, get days(){return days;},""", """(o=>{ window.__J=o; })({ HEB_MONTHS, WD, get days(){return days;}, gcalSync,""")

# the tap on save / delete / copy renews the calendar permission when it ran out (the browser allows that only in a tap)
rep("""  try{startJournal(root,jdoc,JC)}catch(e){""", """  root.addEventListener('click',ev=>{ const t=ev.target.closest&&ev.target.closest('button[type=submit],#cYes,#cpGo'); if(t&&window.alHasetCal) window.alHasetCal.prime(); },true);
  try{startJournal(root,jdoc,JC)}catch(e){""")

# menu + the connection sheet
rep("""  if(window.Mesira&&window.Mesira.on())h+='<button class="menu-item" data-act="mesira">""", """  h+='<button class="menu-item" data-act="gcalOpen"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg><span>יומן גוגל<small>'+(window.alHasetCal&&alHasetCal.on()?'מחובר · ימי הצילום נכנסים לבד':'הוספת ימי הצילום ליומן גוגל שלך')+'</small></span></button>';
  if(window.Mesira&&window.Mesira.on())h+='<button class="menu-item" data-act="mesira">""")
rep("""    case 'mesira':closeSheet();""", """    case 'gcalOpen':gcalSheet();break;
    case 'gcalOn':{const C=window.alHasetCal;if(!C||!C.connect()){toast('החיבור לגוגל עוד נטען. נסו שוב בעוד רגע.');break}S.gcalWant=true;break}
    case 'gcalAll':window.alHasetCal&&alHasetCal.prime();gcalBackfill();break;
    case 'gcalOff':window.alHasetCal&&alHasetCal.disconnect();toast('היומן נותק. האירועים שכבר נוספו נשארים ביומן גוגל.');gcalSheet();break;
    case 'mesira':closeSheet();""")
rep("""function openSheet(html){""", r"""function gcalSheet(){
  const C=window.alHasetCal; S.gcalSheet=true;
  let h='<h3>יומן גוגל</h3>';
  if(!C||!C.configured()) h+='<p class="muted">החיבור ליומן גוגל עוד לא הופעל באפליקציה. בינתיים אפשר להוסיף יום ליומן מהכפתור בחלון של היום.</p>';
  else if(!C.on()) h+='<p>כל יום צילום שתשמרו עם שעת התחלה ייכנס לבד ליומן גוגל שלכם, יתעדכן כשמשנים אותו ויימחק כשמבטלים. האירוע מתחיל בשעת ההגעה, עם המקום, כדי שוויז יזכיר מתי לצאת.</p><p class="muted" style="font-size:13px">כל אחד מתחבר ליומן שלו. האפליקציה מקבלת רק הרשאה לאירועים ביומן, ולא רואה מיילים או קבצים.</p><div class="actions"><button class="btn primary" data-act="gcalOn">חיבור ליומן גוגל</button></div><p class="muted" style="font-size:12.5px">אם גוגל מציגה "האפליקציה לא אומתה": לוחצים "מתקדם" ואז "מעבר אל על הסט".</p>';
  else h+='<div class="ms-list"><div class="ms-item good"><span class="ms-ic">✓</span><span>מחובר ליומן גוגל'+(C.email()?' של <b dir="ltr">'+esc(C.email())+'</b>':'')+'.<br><small>ימי צילום חדשים ושינויים נכנסים ליומן כששומרים את היום.</small></span></div></div><div class="actions" style="flex-direction:column"><button class="btn primary" data-act="gcalAll">הוספת כל ימי הצילום הקרובים ליומן</button><button class="btn ghost" data-act="gcalOff">ניתוק</button></div><p class="muted" style="font-size:12.5px">ההרשאה של גוגל מתחדשת בכל שעה. אם עבר זמן, ייתכן שחלון של גוגל ייפתח לרגע כשאתם שומרים יום.</p>';
  openSheet(h);
}
async function gcalBackfill(){
  const J=window.__J; if(!J||!J.gcalSync) return; const today=J.localKey(0);
  const ks=Object.keys(J.days).filter(k=>k.slice(0,10)>=today&&J.days[k].start&&!J.isCanc(J.days[k])).sort();
  if(!ks.length){ toast('אין ימי צילום קרובים עם שעת התחלה'); return; }
  toast('מוסיף '+ks.length+' ימים ליומן…'); window.__gcalQuiet=true; let ok=0, bad=0;
  try{ for(const k of ks){ try{ await J.gcalSync(k); ok++; }catch(e){ bad++; if(e&&e.code==='no_token') break; } } } finally{ window.__gcalQuiet=false; }
  toast(bad?(ok?'נוספו '+ok+' ימים. חלק לא נוספו, נסו שוב.':'לא הצלחתי להוסיף ליומן. נסו להתחבר מחדש.'):'כל '+ok+' הימים ביומן גוגל ✓');
}
window.addEventListener('gcal-change',()=>{ try{ if(S.gcalWant&&window.alHasetCal.connected()){ S.gcalWant=false; toast('יומן גוגל חובר ✓'); gcalBackfill(); } if(S.gcalSheet&&!$('backdrop').hidden&&document.querySelector('[data-act^="gcal"]')) gcalSheet(); }catch(e){} });
function openSheet(html){""")
# find only this job's own event: "#2026-12-27" must not match "#2026-12-27~2"; never remove events without this job's mark
rep("""    const mine=evs.filter(v=>String(v.description||'').includes('#'+k));
    if(mine.length) return mine.map(v=>v.id);
    const others=jobKeys(d).filter(x=>x!==k&&days[x]&&days[x].gcal);
    const legacy=evs.filter(v=>!/\\n#\\d{4}-\\d\\d-\\d\\d/.test(String(v.description||''))&&!others.some(x=>days[x].gcal===v.id));
    return jobKeys(d).length<=1?legacy.map(v=>v.id):[];""", """    const tag=new RegExp('\\\\n#'+k.replace(/[~]/g,'\\\\~')+'\\\\s*$');
    return evs.filter(v=>tag.test(String(v.description||''))).map(v=>v.id);""")
open(P, 'w', encoding='utf-8').write(s)
print('patch_gcal OK')

# "על הסט": file delivery for every user (not only whoever already set it up)
import sys
P = '/home/claude/al-haset-repo/index.html'
s = open(P, encoding='utf-8').read()
def rep(old, new, count=1):
    global s
    n = s.count(old)
    if n != count: sys.exit(f'expected {count} got {n}: {old[:90]!r}')
    s = s.replace(old, new)
rep("""if(window.Mesira&&window.Mesira.on())h+='<button class="menu-item" data-act="mesira">""", """if(window.Mesira)h+='<button class="menu-item" data-act="mesira">""")
rep("""<span>מסירת קבצים<small>קישור הורדה ללקוח, ומה כבר ירד</small></span></button>';""",
    """<span>מסירת קבצים<small>'+(window.Mesira.on()?'קישור הורדה ללקוח, ומה כבר ירד':'שליחת קבצים מהדרייב ללקוח, עם אישור שירדו')+'</small></span></button>';""")
# the menu shows which Google account is signed in, with a way to switch
rep("""  let h='<h3>תפריט</h3><div class="menu-list">';""", """  let h='<h3>תפריט</h3>'; try{ const cu=firebase.auth().currentUser; if(cu) h+='<div class="ms-item neutral" style="margin-bottom:10px"><span style="flex:1;min-width:0">מחובר עם <b dir="ltr" style="overflow-wrap:anywhere">'+esc(cu.email||cu.uid)+'</b></span><button class="btn ghost" data-act="switchAcc" style="flex:none">החלפת חשבון</button></div>'; }catch(e){}
  h+='<div class="menu-list">';""")
rep("""    case 'gcalOpen':gcalSheet();break;""", """    case 'gcalOpen':gcalSheet();break;
    case 'switchAcc':if(window.alHasetSignOut)window.alHasetSignOut();break;""")
# subscriptions screen, only for the app's owner
rep("""  h+='<button class="menu-item" data-act="gcalOpen">""", """  if(isSubAdmin())h+='<button class="menu-item" data-act="subsOpen"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M3 20c.8-3.4 3.2-5 6-5s5.2 1.6 6 5M16 4.5a3.5 3.5 0 0 1 0 7M18 15c1.6.6 2.7 2.2 3 5"/></svg><span>מנויים למסירת קבצים<small>רק אתה רואה את זה</small></span></button>';
  h+='<button class="menu-item" data-act="gcalOpen">""")
rep("""    case 'gcalOpen':gcalSheet();break;""", """    case 'gcalOpen':gcalSheet();break;
    case 'subsOpen':subsSheet();break;
    case 'subAdd':subAdd(el.dataset.uid,el.dataset.p,el);break;""")
rep("""function gcalSheet(){""", r"""const SUB_ADMIN='frame4452@gmail.com';
function isSubAdmin(){ try{ const u=firebase.auth().currentUser; return !!(u&&(u.email||'').toLowerCase()===SUB_ADMIN); }catch(e){ return false; } }
function subInfo(d){ const now=Date.now(), c=d.created&&d.created.toDate?d.created.toDate():null, te=c?new Date(+c+30*864e5):null, u=d.until&&d.until.toDate?d.until.toDate():null;
  if(u&&+u>now) return {k:'paid',t:'מנוי עד '+u.toLocaleDateString('he-IL'),end:u};
  if(te&&+te>now) return {k:'trial',t:'ניסיון עד '+te.toLocaleDateString('he-IL'),end:te};
  return {k:'off',t:u?'המנוי הסתיים ב-'+u.toLocaleDateString('he-IL'):'הניסיון הסתיים'+(te?' ב-'+te.toLocaleDateString('he-IL'):''),end:null}; }
async function subsSheet(){
  if(!isSubAdmin()) return; S.subsOpen=true;
  openSheet('<h3>מנויים למסירת קבצים</h3><p class="muted">טוען…</p>');
  let L=[]; try{ const q=await firebase.firestore().collection('msub').get(); L=q.docs.map(d=>({uid:d.id,...d.data()})); }catch(e){ openSheet('<h3>מנויים למסירת קבצים</h3><p>הרשימה לא נטענה. אם עוד לא עדכנת את כללי Firestore, צריך לעדכן אותם קודם.</p>'); return; }
  const ord={off:0,trial:1,paid:2}; L.forEach(x=>x.i=subInfo(x)); L.sort((a,b)=>ord[a.i.k]-ord[b.i.k]||String(a.name||a.email).localeCompare(String(b.name||b.email),'he'));
  let h='<h3>מנויים למסירת קבצים</h3><p class="muted" style="font-size:13px">מי שנכנס למסירת קבצים מופיע כאן. אחרי שקיבלת תשלום בביט, מוסיפים לו חודש או שנה.</p>';
  if(!L.length) h+='<p>עוד אין משתמשים.</p>';
  h+='<div class="ms-list">'+L.map(x=>'<div class="ms-item '+(x.i.k==='paid'?'good':x.i.k==='off'?'warn':'neutral')+'"><span style="flex:1;min-width:0"><b>'+esc(x.name||'בלי שם')+'</b><br><small dir="ltr" style="overflow-wrap:anywhere">'+esc(x.email||'')+'</small><br><small>'+esc(x.i.t)+'</small><div class="actions" style="margin-top:8px;flex-wrap:wrap"><button class="btn primary" data-act="subAdd" data-uid="'+esc(x.uid)+'" data-p="y">+ שנה</button><button class="btn" data-act="subAdd" data-uid="'+esc(x.uid)+'" data-p="m">+ חודש</button>'+(x.i.k==='paid'?'<button class="btn ghost" data-act="subAdd" data-uid="'+esc(x.uid)+'" data-p="off">הפסקה</button>':'')+'</div></span></div>').join('')+'</div>';
  openSheet(h);
}
async function subAdd(uid,p,btn){
  if(!isSubAdmin()||!uid) return; const ref=firebase.firestore().collection('msub').doc(uid);
  try{ if(btn) btn.disabled=true; const d=(await ref.get()).data()||{}, i=subInfo(d);
    if(p==='off'){ await ref.update({until:firebase.firestore.Timestamp.fromDate(new Date())}); toast('המנוי הופסק'); }
    else { const base=new Date(Math.max(Date.now(),i.end?+i.end:0)); const n=new Date(base); if(p==='y') n.setFullYear(n.getFullYear()+1); else n.setMonth(n.getMonth()+1);
      await ref.update({until:firebase.firestore.Timestamp.fromDate(n),plan:p==='y'?'year':'month'}); toast('המנוי בתוקף עד '+n.toLocaleDateString('he-IL')+' ✓'); }
    subsSheet();
  }catch(e){ if(btn) btn.disabled=false; toast('לא נשמר. בדוק שכללי Firestore עודכנו.'); } }
function gcalSheet(){""")
open(P, 'w', encoding='utf-8').write(s)
print('patch_mesira2 OK')

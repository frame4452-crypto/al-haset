# "על הסט" stage 4: who ordered the job, arrival time, sending the payment request to the client,
# marking all days of one request paid together, agreed reduced overtime rate as a visible discount.
import sys
P = '/home/claude/al-haset-repo/index.html'
s = open(P, encoding='utf-8').read()
def rep(old, new, count=1):
    global s
    n = s.count(old)
    if n != count: sys.exit(f'expected {count} got {n}: {old[:90]!r}')
    s = s.replace(old, new)

# ---------- 1+2: fields in the day sheet ----------
rep('''    <label for="fProject">שם הפרויקט (לא חובה)''', '''    <label for="fOrderBy">מזמין העבודה <small style="font-weight:400;color:var(--muted)">(אם פנה אליך מישהו אחר)</small>
      <input id="fOrderBy" list="clientList" autocomplete="off" placeholder="לא חובה · למשל איש הקשר שפנה אליך">
    </label>
    <label for="fShowAs" id="showAsRow" hidden>מה יופיע ביומן
      <select id="fShowAs"><option value="">מזמין העבודה</option><option value="client">הלקוח</option></select>
    </label>
    <label for="fProject">שם הפרויקט (לא חובה)''')
rep('''      <input id="fPlace" list="placeList" autocomplete="off" placeholder="כתובת, או הדבקת קישור מוויז / גוגל מפות">
    </label>''', '''      <input id="fPlace" list="placeList" autocomplete="off" placeholder="כתובת, או הדבקת קישור מוויז / גוגל מפות">
    </label>
    <label for="fEarly">להגיע למקום
      <select id="fEarly"><option value="">בשעת תחילת הצילום</option><option value="15">15 דקות לפני</option><option value="30">חצי שעה לפני</option><option value="45">45 דקות לפני</option><option value="60">שעה לפני</option><option value="90">שעה וחצי לפני</option><option value="120">שעתיים לפני</option></select>
    </label>''')
# 5: agreed overtime rate, under the ACT line
rep('''    <label class="check" id="wExc" for="fExc" hidden>''', '''    <label class="check" for="fOtAgreeOn"><input type="checkbox" id="fOtAgreeOn"><span>הוסכם תעריף מופחת לשעות נוספות</span></label>
    <label for="fOtAgree" id="otAgreeRow" hidden>כמה אחוז לכל שעה נוספת?
      <input id="fOtAgree" type="number" inputmode="decimal" min="0" max="400" step="any" placeholder="למשל 100">
    </label>
    <div class="calcline" id="otAgreeLine" hidden>החישוב לפי אקט נשאר, ובסיכום ללקוח מופיעה שורת "הנחה בשעות נוספות".</div>
    <label class="check" id="wExc" for="fExc" hidden>''')

# the fields are saved with the rest of the ACT fields
rep('''function curAct(){ return {lunch:''', '''function curAct(){ return {orderBy:$('fOrderBy').value.trim(),showAs:$('fOrderBy').value.trim()?$('fShowAs').value:'',early:Number($('fEarly').value)||0,otAgree:$('fOtAgreeOn').checked&&$('fOtAgree').value!==''?Number($('fOtAgree').value):'',lunch:''')
rep('''  $('fLunch').value=e.lunch||'';''', '''  $('fOrderBy').value=e.orderBy||''; $('fShowAs').value=e.showAs||''; $('showAsRow').hidden=!(e.orderBy||'').trim(); $('fEarly').value=e.early?String(e.early):'';
  $('fOtAgreeOn').checked=e.otAgree!==''&&e.otAgree!=null; $('fOtAgree').value=e.otAgree??''; $('otAgreeRow').hidden=$('otAgreeLine').hidden=!$('fOtAgreeOn').checked;
  $('fLunch').value=e.lunch||'';''')
rep('''LISTENERS_ANCHOR''' if False else '''$('fProject').addEventListener('input',updHours);''', '''$('fProject').addEventListener('input',updHours);
$('fOrderBy').addEventListener('input',()=>{ $('showAsRow').hidden=!$('fOrderBy').value.trim(); });
$('fOtAgreeOn').addEventListener('change',()=>{ const on=$('fOtAgreeOn').checked; $('otAgreeRow').hidden=$('otAgreeLine').hidden=!on; if(on&&$('fOtAgree').value==='') $('fOtAgree').focus(); updHours(); });
$('fOtAgree').addEventListener('input',updHours);
['fEarly','fOrderBy','fShowAs'].forEach(id=>{ $(id).addEventListener('change',()=>{ try{ updCal(); }catch(_){} }); $(id).addEventListener('input',()=>{ try{ updCal(); }catch(_){} }); });''')
rep('''  set('det',[v('fClient'),v('fProject')].filter(Boolean).join(' · '));''', '''  set('det',[v('fOrderBy'),v('fClient'),v('fProject')].filter(Boolean).join(' · '));''')

# what the calendar shows: who ordered, unless "the client" was chosen
rep('''    const lab = je => je.client||je.project ? (je.client||je.project) : (je.start||multi? 'בלי לקוח' : '');''',
    '''    const lab = je => whoOf(je) || (je.start||multi? 'בלי לקוח' : '');''')
rep('''// ---------- render ----------''', '''// ---------- render ----------
const whoOf=je=>((je.orderBy&&je.showAs!=='client'?je.orderBy:(je.client||je.project))||'').trim();
window.__who=whoOf;''')
rep('''const l=(je.client||je.project||'').trim()||(days[x]?'בלי לקוח':'חדשה');''', '''const l=whoOf(je)||(days[x]?'בלי לקוח':'חדשה');''')
# the "היום" screen
rep("""<span class="o">בעבודה'+(e.client?' אצל '+esc(e.client):'')""", """<span class="o">בעבודה'+(window.__who(e)?' אצל '+esc(window.__who(e)):'')""")
rep("""<span class="td-pill" style="background:var(--accent-soft);color:var(--accent)">מתחיל ב-'+esc(e.start)+' · המונה יתחיל לבד</span></div>'
      +'<div class="td-pl">'+esc(e.client||e.project||'יום עבודה')""", """<span class="td-pill" style="background:var(--accent-soft);color:var(--accent)">'+(Number(e.early)>0?'להגיע ב-'+tdArr(e)+' · ':'')+'מתחיל ב-'+esc(e.start)+' · המונה יתחיל לבד</span></div>'
      +'<div class="td-pl">'+esc(window.__who(e)||'יום עבודה')""")
rep("""'היום: <b style="color:var(--ink)">'+esc(tj.client||tj.project||'עבודה')+'</b>'""", """'היום: <b style="color:var(--ink)">'+esc(window.__who(tj)||'עבודה')+'</b>'""")
rep("""<span class="td-jm"><b>'+esc(e.client||e.project||'עבודה')+(e.client&&e.project?' · '+esc(e.project):'')+'</b>""",
    """<span class="td-jm"><b>'+esc(window.__who(e)||'עבודה')+(e.client&&e.project&&window.__who(e)!==e.project.trim()?' · '+esc(e.project):'')+'</b>""")
rep("""    const sub=[e.start?e.start+(e.end?'–'+e.end:''):'',""", """    const sub=[e.start?(Number(e.early)>0&&!e.end?'הגעה '+tdArr(e)+' · ':'')+e.start+(e.end?'–'+e.end:''):'',""")
rep("""const TD_WD=""", """const tdArr=e=>{const [h,m]=String(e.start||'0:0').split(':').map(Number);let t=h*60+m-(Number(e.early)||0);t=(t+1440)%1440;return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')};
const TD_WD=""")

# 2: the Google Calendar event starts at arrival time
rep("""  const t0=y+m+d+'T'+String(hh).padStart(2,'0')+String(mm).padStart(2,'0')+'00';""",
    """  const ea=Number($('fEarly').value)||0, s0=new Date(Date.UTC(+y,+m-1,+d,hh,mm-ea)); const t0=s0.toISOString().slice(0,10).replace(/-/g,'')+'T'+String(s0.getUTCHours()).padStart(2,'0')+String(s0.getUTCMinutes()).padStart(2,'0')+'00';""")
rep("""  const title=(cl||'יום צילום')+(pr?' · '+pr:'');
  const loc=isUrl(pl)?'':pl, det='יום צילום'+(isUrl(pl)?'\\nמיקום: '+pl:'');""",
    """  const ob=$('fOrderBy').value.trim(), title=((ob&&$('fShowAs').value!=='client'?ob:cl)||'יום צילום')+(pr?' · '+pr:'');
  const loc=isUrl(pl)?'':pl, det='יום צילום'+(ea?'\\nהגעה '+String(s0.getUTCHours()).padStart(2,'0')+':'+String(s0.getUTCMinutes()).padStart(2,'0')+' · תחילת צילום '+st:'')+(isUrl(pl)?'\\nמיקום: '+pl:'');""")

# ---------- 5: agreed overtime rate ----------
rep("""  const rSub=rBase+rOt+rNight+rMealDelay+rMealShort+rRest+rTrav.amt+rKm+rToll+rPark+rEquip+rMisc+rItemsAmt;""",
    """  const rSub=rBase+rOt+rNight+rMealDelay+rMealShort+rRest+rTrav.amt+rKm+rToll+rPark+rEquip+rMisc+rItemsAmt;
  const agP=e.otAgree===''||e.otAgree==null?null:Math.max(0,Number(e.otAgree)||0), otW=agP==null||!q?0:Math.max(0,rOt-R(hourly/4*(agP/100)*q));""")
rep("""otH:DM/60,otAct:false,npct:0.2,nfix:null,otWaived:0,""", """otH:DM/60,otAct:false,npct:0.2,nfix:null,otWaived:otW,otAgree:agP,""")
rep("""sub:rSub,disc:rDisc,total:rSub-rDisc};""", """sub:rSub,disc:rDisc,total:rSub-rDisc-otW};""")
rep("""  if(c.otWaived>0) h+=`<div class="r" style="color:var(--pend)"><span>הנחה ללקוח על הנוספות <small>· לעומת החישוב המדורג, כולל הלילה</small></span><span>${money(c.otWaived)}</span></div>`;""",
    """  if(c.otWaived>0) h+=`<div class="r"><span>הנחה בשעות נוספות <small>· תעריף מוסכם ${nf2.format(c.otAgree)}% לשעה במקום אקט</small></span><span>−${money(c.otWaived)}</span></div>`;""")
rep("""  if(c.disc) row('הנחה','',`−${money(c.disc)}`,{color:GOLD});
  }""", """  if(c.disc) row('הנחה','',`−${money(c.disc)}`,{color:GOLD});
  if(c.otWaived>0) row('הנחה בשעות נוספות',`תעריף מוסכם ${nf2.format(c.otAgree)}% לשעה`,`−${money(c.otWaived)}`,{color:GOLD});
  }""")
rep("""  if(c.otWaived>0) sav.push([`תעריף מופחת לשעות נוספות (${nf2.format(Number(e.otFlat))}%)`,c.otWaived]);""",
    """  if(c.otWaived>0) sav.push([`הנחה בשעות נוספות (תעריף מוסכם ${nf2.format(c.otAgree)}%)`,c.otWaived]);""")
rep("""    if(c.disc) add('sdisc',{kind:'sdisc',label:'הנחה',amt:-c.disc});""", """    if(c.disc) add('sdisc',{kind:'sdisc',label:'הנחה',amt:-c.disc});
    if(c.otWaived>0) add('otw',{kind:'otw',label:'הנחה בשעות נוספות (תעריף מוסכם)',amt:-c.otWaived});""")
rep("""  const order=['day','disc','ot','night','actx','item','x','trav','km','sdisc'];""", """  const order=['day','disc','ot','night','otw','actx','item','x','trav','km','sdisc'];""")
rep("""    else if(g.kind==='sdisc'){ amt='−'+money(-g.amt); opt={color:'GOLD'}; sav.push(['הנחה',-g.amt]); }""",
    """    else if(g.kind==='sdisc'){ amt='−'+money(-g.amt); opt={color:'GOLD'}; sav.push(['הנחה',-g.amt]); }
    else if(g.kind==='otw'){ sub=`ב-${g.n} ${g.n===1?'יום':'ימים'}`; amt='−'+money(-g.amt); opt={color:'GOLD'}; sav.push([g.label,-g.amt]); }""")
rep("""  if(c.disc) L.push({sku:'',text:'הנחה',sub:'',amt:-c.disc});
  return L;""", """  if(c.disc) L.push({sku:'',text:'הנחה',sub:'',amt:-c.disc});
  if(c.otWaived>0) L.push({sku:'',text:'הנחה בשעות נוספות',sub:`תעריף מוסכם ${nf2.format(c.otAgree)}%`,amt:-c.otWaived});
  return L;""")

# ---------- 4: one payment request = one group of days ----------
rep("""const CP_SKIP=['end',""", """const CP_SKIP=['reqId','ot12n','end',""")
rep("""  for(const k of sel){ days[k]={...days[k],invoiced:true,updatedAt:now}; ys.add(k.slice(0,4)); }""",
    """  const rid=sel.length>1?'R'+Date.now().toString(36):''; for(const k of sel){ days[k]={...days[k],invoiced:true,...(rid?{reqId:rid}:{}),updatedAt:now}; ys.add(k.slice(0,4)); }""")
rep("""function commitForm(){
  const k=editingKey; if(!k) return null;""", """// paid (or not paid any more) on one day of a combined request: the same for all its days
function paySiblings(k,wasPaid){ const e=days[k]; if(!e||!e.reqId||!!e.paid===!!wasPaid) return;
  const sib=Object.keys(days).filter(x=>x!==k&&days[x].reqId===e.reqId&&!!days[x].paid!==!!e.paid); if(!sib.length) return; const now=new Date().toISOString(), ys=new Set();
  for(const x of sib){ const d=days[x]; days[x]=e.paid?{...d,invoiced:true,paid:true,paidDate:e.paidDate||keyOf(todayDate()),paidAmt:'',paidVia:e.paidVia||d.paidVia||'transfer',updatedAt:now}:{...d,paid:false,paidDate:'',paidAmt:'',paidVia:'',updatedAt:now}; ys.add(x.slice(0,4)); }
  ys.forEach(y=>persist(y)); toast(e.paid?`סומן שולם על כל ${sib.length+1} הימים של הדרישה המרוכזת`:`בוטל סימון התשלום בכל ${sib.length+1} הימים של הדרישה`); }
function commitForm(){
  const k=editingKey; if(!k) return null; const wasPaid=!!(days[k]&&days[k].paid);""")
rep("""  else days[k]={...prev,...entry,updatedAt:new Date().toISOString()};
  return k;
}""", """  else days[k]={...prev,...entry,updatedAt:new Date().toISOString()};
  paySiblings(k,wasPaid);
  return k;
}""")
rep("""  days[k]={...e,invoiced:true,paid:true,paidDate:keyOf(todayDate()),paidAmt:'',paidVia:e.paidVia||'transfer',updatedAt:new Date().toISOString()};render();persist(k.slice(0,4));});""",
    """  days[k]={...e,invoiced:true,paid:true,paidDate:keyOf(todayDate()),paidAmt:'',paidVia:e.paidVia||'transfer',updatedAt:new Date().toISOString()};paySiblings(k,!!e.paid);render();persist(k.slice(0,4));});""")

# ---------- 3: send the payment request to the client ----------
rep("""    <div class="calcline" id="pMsg"></div>
    <div class="actions"><button type="button" class="btn primary" id="pSave">הורדת PDF</button><button type="button" class="btn" id="pClose">סגירה</button></div>""",
    """    <div class="calcline" id="pMsg"></div>
    <div class="kbox" id="kBox">
      <div class="k-line"><span id="kWho">שליחה ללקוח</span><button type="button" id="kEdit">פרטי קשר</button></div>
      <div class="kseg" id="kTo" hidden></div>
      <div class="k-two"><a id="kWa" class="k-wa" target="_blank" rel="noopener">וואטסאפ</a><a id="kMl" class="k-ml" target="_blank" rel="noopener">מייל</a></div>
      <button type="button" class="k-sh" id="kShare">שיתוף ה־PDF עצמו (וואטסאפ, מייל…)</button>
      <div class="k-hint" id="kHint">בוואטסאפ ובמייל נפתחת הודעה מוכנה. את ה־PDF מצרפים בשיחה אחרי "הורדת PDF", או שולחים ישר עם "שיתוף ה־PDF".</div>
      <div id="kForm" hidden>
        <label for="kTel">וואטסאפ<input id="kTel" type="tel" dir="ltr" inputmode="tel" autocomplete="off" placeholder="050-1234567"></label>
        <label for="kMail">מייל<input id="kMail" type="email" dir="ltr" autocomplete="off" placeholder="name@example.com"></label>
        <div class="k-err" id="kErr" role="alert"></div>
        <div class="actions"><button type="button" class="btn primary" id="kOk">שמירה</button><button type="button" class="btn" id="kNo">ביטול</button></div>
      </div>
    </div>
    <div class="actions"><button type="button" class="btn primary" id="pSave">הורדת PDF</button><button type="button" class="btn" id="pClose">סגירה</button></div>""")
rep('<template id="jTpl"><style>', '''<template id="jTpl"><style>
.kbox{display:flex;flex-direction:column;gap:8px;background:var(--bg);border-radius:16px;padding:10px 12px}
.k-line{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;color:var(--ink)}.k-line span{flex:1;min-width:0;overflow-wrap:anywhere}
.k-line button{border:0;background:none;color:var(--accent);font:inherit;font-size:13px;font-weight:600;min-height:40px;padding:0 6px;cursor:pointer}
.k-two{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.k-wa,.k-ml,.k-sh{display:flex;align-items:center;justify-content:center;gap:6px;min-height:46px;border:0;border-radius:14px;font:inherit;font-size:15px;font-weight:700;text-decoration:none;cursor:pointer}
.k-wa{background:#E7F8EE;color:#166534}.k-ml{background:#EEF2FF;color:#2447C4}.k-sh{background:var(--surface);color:var(--ink);border:1px solid var(--line)}
.k-hint{font-size:12.5px;color:var(--muted);line-height:1.4}.k-err{color:#B91C1C;font-size:13.5px;font-weight:600}.k-err:empty{display:none}
#kForm{display:flex;flex-direction:column;gap:8px}#kForm[hidden]{display:none}
.kseg{display:flex;gap:6px}.kseg[hidden]{display:none}.kseg button{flex:1;border:1px solid var(--line);background:var(--surface);border-radius:10px;min-height:38px;font:inherit;font-size:13.5px;color:var(--ink);cursor:pointer}
.kseg button[aria-pressed="true"]{background:var(--accent);border-color:var(--accent);color:#fff;font-weight:700}''')
rep("""$('pSave').onclick=async()=>{""", r"""// ---- contacts and the message to the client ----
let CT={}, kTo='client';
const kKey=n=>String(n||'').trim().toLowerCase();
const kPhone=t=>{ const plus=/^[^\d]*\+/.test(t); let d=String(t||'').replace(/\D/g,''), out=plus; if(d.startsWith('00')){ d=d.slice(2); out=true; }
  if(d.startsWith('972')) d='972'+d.slice(3).replace(/^0+/,''); else if(!out&&d.startsWith('0')) d='972'+d.replace(/^0+/,''); else if(!out&&/^5\d{8}$/.test(d)) d='972'+d;
  if(d.startsWith('972')) return /^972([57]\d{8}|[23489]\d{7})$/.test(d)?d:''; return /^[1-9]\d{9,14}$/.test(d)?d:''; };
const kLocal=p=>!p?'':/^972/.test(p)?(p.length===12?'0'+p.slice(3,5)+'-'+p.slice(5):'0'+p.slice(3,4)+'-'+p.slice(4)):'+'+p;
const kOkMail=m=>/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[A-Za-z]{2,}$/.test(m);
function kQ(){ // who gets it and what it says
  const RB=!!window.__exempt, nm=window.__bizName||'';
  let client, ob='', T, what, keys;
  if(pdfMode){ keys=[...pdfMode.keys].sort(); client=pdfMode.client; T=keys.reduce((a,k)=>a+billOf(days[k]),0); }
  else { const e=formEntry(); keys=[editingKey]; client=e.client; ob=e.orderBy||''; const c=calcPay(e); T=isCanc(e)?cancFee(e):(c?c.total:0); }
  const dd=keys.map(k=>{ const d=fromKey(k); return d.getUTCDate()+'.'+(d.getUTCMonth()+1); }).filter((v,i,a)=>a.indexOf(v)===i);
  const first=days[keys[0]]||{}, pr=pdfMode?'':(($('fProject').value||'').trim());
  what=pdfMode?(dd.length>1?'ימי הצילום '+dd.join(', '):'יום הצילום '+dd[0]):(isCanc(formEntry())?'דמי הביטול על יום הצילום '+dd[0]:'יום הצילום '+dd[0]);
  const G=RB?T:Math.round(T*1.18), to=kTo==='ob'&&ob?ob:client;
  const text=`שלום, מה שלומך?\nזו דרישת התשלום על ${what}${pr?' ('+pr+')':''}.\nהסכום לתשלום: ${Math.round(G).toLocaleString('he-IL')} ₪${RB?'':' כולל מע״מ'}.\nתודה${nm?', '+nm:''}`;
  return {client,ob,to,text,subject:`דרישת תשלום · ${(pr||client||'').trim()} · ${dd.length>2?dd[0]+'–'+dd[dd.length-1]:dd.join(', ')}`};
}
function kRender(){ const q=kQ(), c=CT[kKey(q.to)]||{};
  $('kTo').hidden=!q.ob||!q.client||q.ob===q.client; if(!$('kTo').hidden) $('kTo').innerHTML=`<button type="button" data-kto="client" aria-pressed="${kTo!=='ob'}">ללקוח · ${esc(q.client)}</button><button type="button" data-kto="ob" aria-pressed="${kTo==='ob'}">למזמין · ${esc(q.ob)}</button>`;
  $('kWho').textContent=q.to?`שליחה ל${q.to}`+(c.phone||c.email?'':' · אין עדיין פרטי קשר'):'שליחה ללקוח';
  $('kWa').href='https://wa.me/'+(c.phone||'')+'?text='+encodeURIComponent(q.text);
  $('kWa').textContent=c.phone?'וואטסאפ · '+kLocal(c.phone):'וואטסאפ';
  $('kMl').href='mailto:'+encodeURIComponent(c.email||'').replace(/%40/g,'@')+'?subject='+encodeURIComponent(q.subject)+'&body='+encodeURIComponent(q.text);
  $('kMl').textContent=c.email?'מייל':'מייל';
  $('kEdit').hidden=!q.to; $('kForm').hidden=true; $('kErr').textContent='';
}
$('kTo').addEventListener('click',ev=>{ const b=ev.target.closest('[data-kto]'); if(!b) return; kTo=b.dataset.kto; kRender(); });
$('kEdit').onclick=()=>{ const q=kQ(), c=CT[kKey(q.to)]||{}; $('kTel').value=kLocal(c.phone||''); $('kMail').value=c.email||''; $('kForm').hidden=false; $('kTel').focus(); };
$('kNo').onclick=()=>{ $('kForm').hidden=true; };
$('kOk').onclick=async()=>{ const q=kQ(), t=$('kTel').value.trim(), m=$('kMail').value.trim(), p=kPhone(t), bad=(x,id)=>{ $('kErr').textContent=x; $(id).focus(); };
  if(t&&!p){ bad('המספר לא תקין. מספר ישראלי כותבים כרגיל, ומספר מחו״ל עם + וקידומת המדינה.','kTel'); return; } if(m&&!kOkMail(m)){ bad('כתובת המייל לא תקינה.','kMail'); return; }
  const key=kKey(q.to), v={name:q.to,phone:p,email:m.toLowerCase()}; CT[key]=v; kRender();
  try{ if(db) await db.doc('contacts/main').set({map:{[key]:v}},{merge:true}); else { localStorage.setItem('contacts',JSON.stringify(CT)); } toast('פרטי הקשר נשמרו ✓'); }catch(_){ toast('לא הצלחתי לשמור. בדוק חיבור לאינטרנט ונסה שוב.'); } };
$('kShare').onclick=async()=>{ if(!lastPdf) return; const q=kQ();
  try{ const f=new File([lastPdf.bytes],lastPdf.name,{type:'application/pdf'});
    if(navigator.canShare&&navigator.canShare({files:[f]})){ await navigator.share({files:[f],text:q.text,title:q.subject}); return; } }catch(err){ if(err&&err.name==='AbortError') return; }
  toast('השיתוף לא זמין כאן. לוחצים "הורדת PDF" ומצרפים אותו בשיחה.'); };
$('pSave').onclick=async()=>{""")
# render the send box whenever the summary is ready
rep("""  lastPdf={bytes:pdfFromJpeg(jpg,cv.width,cv.height), name:fname};""", """  lastPdf={bytes:pdfFromJpeg(jpg,cv.width,cv.height), name:fname};
  try{ kRender(); }catch(_){}""")
rep("""$('pdfBtn').onclick=async()=>{
  pdfMode=null;""", """$('pdfBtn').onclick=async()=>{
  pdfMode=null; kTo='client';""")
# load contacts with the journal's data
rep("""  db.collection('years').onSnapshot(snap=>{""", """  db.doc('contacts/main').onSnapshot(snap=>{ CT=(snap.exists&&snap.data().map)||{}; },()=>{});
  db.collection('years').onSnapshot(snap=>{""")
rep("""  if(!db){ mode2='local'; loadLocal();""", """  if(!db){ try{ CT=JSON.parse(localStorage.getItem('contacts')||'{}')||{}; }catch(_){} mode2='local'; loadLocal();""")

open(P, 'w', encoding='utf-8').write(s)
print('patch_stage4 OK')

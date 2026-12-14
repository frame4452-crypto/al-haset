# "על הסט" stage 3: VAT fund and the monthly income goal.
import sys
P = '/home/claude/al-haset-repo/index.html'
s = open(P, encoding='utf-8').read()

def rep(old, new, count=1):
    global s
    n = s.count(old)
    if n != count:
        sys.exit(f'expected {count} got {n}: {old[:90]!r}')
    s = s.replace(old, new)

# ---------- income goal = expected income in the business budget ----------
rep('''db.collection('budgets').onSnapshot(s=>{const b={};docsOf(s).forEach(d=>b[d.id]=d);S.budgets=b;''',
    '''db.collection('budgets').onSnapshot(s=>{const b={};docsOf(s).forEach(d=>b[d.id]=d);S.budgets=b;if(BOOK==='biz'){window.__bizBudgets=b;try{window.__jSum&&window.__jSum()}catch(e){}if(S.view==='today')try{renderToday()}catch(e){}}''')
rep('''{ const el=$('incGoal'); if(el){ if(!g){ el.hidden=true; }''',
    '''{ const el=$('incGoal'); if(el){ if(!g){ el.hidden=false; el.innerHTML='<button type="button" class="goal-set" data-goal="1">🎯 קביעת יעד הכנסה לחודש</button>'; }''')
rep('''$('sumClose').onclick=''', '''$('incGoal').addEventListener('click',ev=>{ if(!ev.target.closest('[data-goal]')) return; $('sumScrim').classList.remove('open'); unguard(); setTimeout(()=>window.__goGoal&&window.__goGoal(),60); });
$('sumClose').onclick=''')
rep('<template id="jTpl"><style>', '''<template id="jTpl"><style>
.goal-set{border:1px dashed var(--accent);background:var(--accent-soft);color:var(--accent);border-radius:10px;padding:6px 10px;font:inherit;font-size:13px;font-weight:700;cursor:pointer;align-self:flex-start}''')
rep('''<label>סה״כ הכנסות צפויות<small>התקבל בפועל עד עכשיו '+money(st.income)+'</small></label>''',
    '''<label>סה״כ הכנסות צפויות'+(BOOK==='biz'?' · היעד החודשי':'')+'<small>התקבל בפועל עד עכשיו '+money(st.income)+(BOOK==='biz'?' · היעד מוצג ביומן ובמסך "היום"':'')+'</small></label>''')

# ---------- VAT fund: an account that keeps the VAT until it is paid ----------
rep('''function vatStrip(){''', '''function vatAccount(){const id=S.settings&&S.settings.vatAcc;return S.accounts.find(x=>!x.archived&&x.id===id)||S.accounts.find(x=>!x.archived&&/מע["״']?מ|מע״מ|מעמ/.test(x.name||''))||null}
function vatReserve(){
  if(BOOK!=='biz'||EX())return null;const a=vatAccount();if(!a)return null;
  const have=Math.round(balances()[a.id]||0);
  const v0=vatCalc(vatPeriod(0));let need=Math.max(0,v0.due);
  const P1=vatPeriod(-1);if(ymd(new Date())<=P1.due)need+=Math.max(0,vatCalc(P1).due);
  need=Math.round(need);return {a,have,need,gap:Math.max(0,need-have),due:ymd(new Date())<=P1.due?P1.due:vatPeriod(0).due};
}
function vatBank(){const b=acc(fcCfg().bank);const a=vatAccount();if(b&&(!a||b.id!==a.id))return b;return S.accounts.find(x=>!x.archived&&x.type==='bank'&&(!a||x.id!==a.id))||null}
function vatStrip(){''')
rep('''  h+='<div class="ms-item neutral"><span class="ms-ic">₪</span><span>הכנסות לפני מע״מ '+money(v.inc)''', '''  if(off===0&&!EX()){const r=vatReserve();
    if(r){const bk=vatBank();h+='<div class="ms-item '+(r.gap>0?'warn':'good')+'"><span class="ms-ic">🏦</span><span>שמור ב'+esc(r.a.name)+': <b>'+money(r.have)+'</b> מתוך <b>'+money(r.need)+'</b> שצריך'+(r.gap>0?' · חסר '+money(r.gap):' ✓')+'<br><small>כולל התקופה הקודמת, אם עוד לא עבר מועד התשלום שלה. כשלקוח משלם, מעבירים לקופה את המע״מ שבתשלום.</small>'+(r.gap>0&&bk?'<br><button class="btn primary" style="margin-top:8px" data-act="vatMove" data-amt="'+r.gap+'">העברה של '+money(r.gap)+' מ'+esc(bk.name)+' לקופה</button>':'')+'</span></div>'}
    else h+='<div class="ms-item neutral"><span class="ms-ic">🏦</span><span><b>קופת מע״מ</b>: חשבון נפרד (למשל חשבון חיסכון) שמחזיק את כסף המע״מ עד יום התשלום, כדי שלא יתבזבז.<br><button class="btn primary" style="margin-top:8px" data-act="vatMake">פתיחת קופת מע״מ</button></span></div>'}
  h+='<div class="ms-item neutral"><span class="ms-ic">₪</span><span>הכנסות לפני מע״מ '+money(v.inc)''')
# the business hero warns when the fund is short
rep('''    '<span class="hr-line"><span>הכנסות <b>'+money(Math.round(v.inc))+'</b></span><span>הוצאות <b>'+money(Math.round(v.exp))+'</b></span></span></button></section>';''',
    '''    '<span class="hr-line"><span>הכנסות <b>'+money(Math.round(v.inc))+'</b></span><span>הוצאות <b>'+money(Math.round(v.exp))+'</b></span></span>'+(()=>{try{const r=vatReserve();return r&&r.gap>0.5?'<span class="hr-warn">⚠ בקופת המע״מ חסר '+money(Math.round(r.gap))+'</span>':''}catch(e){return ''}})()+'</button></section>';''')
rep('''.hr-line b{font-weight:600}''', '''.hr-line b{font-weight:600}
.hr-warn{align-self:flex-start;font-size:12.5px;font-weight:600;background:#FFF4E5;color:#9A3412;border-radius:99px;padding:3px 10px}''')
rep('''    case 'vatOpen':vatSheet(0);break;''', '''    case 'vatOpen':vatSheet(0);break;
    case 'vatMake':(async()=>{try{el.disabled=true;const ref=S.db.collection('accounts').doc();await ref.set({name:'קופת מע״מ',type:'bank',opening:0,color:'#0F766E',order:(S.accounts.length+1)*10});
      await S.db.doc('settings/main').set(Object.assign({},S.settings,{vatAcc:ref.id}));toast('נפתחה קופת מע״מ');setTimeout(()=>vatSheet(0),300)}catch(e){el.disabled=false;toast(writeErr(e))}})();break;
    case 'vatMove':(async()=>{const a=vatAccount(),b=vatBank(),amt=Math.round(Number(el.dataset.amt)||0);if(!a||!b||!(amt>0))return;
      try{el.disabled=true;await S.db.collection('transactions').doc().set({type:'transfer',amount:amt,categoryId:null,accountId:b.id,toAccountId:a.id,date:ymd(new Date()),note:'העברה לקופת המע״מ',by:S.me||null,createdAt:Date.now(),updatedAt:Date.now(),hasReceipt:false,via:'vat'});
        toast('נרשמה העברה של ₪'+amt.toLocaleString('he-IL')+' לקופה. לא לשכוח להעביר גם בבנק');setTimeout(()=>vatSheet(0),300)}catch(e){el.disabled=false;toast(writeErr(e))}})();break;''')

# ---------- the "היום" screen: goal progress and the VAT fund ----------
rep('''  // this week in the journal
  const list=[];''', '''  // monthly goal (expected income in the business budget)
  {let goal=0;try{goal=Number(budgetFor(periodAt(0).key).income)||0}catch(e){}
    if(goal>0){const pct=Math.max(0,Math.min(100,mon/goal*100)),left=goal-mon;
      h+='<button class="td-card td-goal" data-td="goal"><div class="td-hrow"><span class="td-lbl">🎯 יעד החודש '+tdMoney(goal)+'</span><b>'+Math.round(mon/goal*100)+'%</b></div><span class="td-gbar"><i style="width:'+pct.toFixed(1)+'%"></i></span><span class="td-note '+(left>0.5?'c-mu':'c-gr')+'">'+(left>0.5?'נשאר '+tdMoney(left)+' (לפי היומן, לפני מע״מ)':'הגעת ליעד ✓')+'</span></button>'}
    else h+='<button class="td-link" data-td="goal" style="align-self:flex-start">🎯 קביעת יעד הכנסה לחודש</button>'}
  {const r=(()=>{try{return vatReserve()}catch(e){return null}})();
    if(r){const dd=r.due?r.due.split('-'):null;h+='<button class="td-card" data-td="vat" style="flex-direction:row;align-items:center;gap:10px"><span class="td-ic '+(r.gap>0?'b-or c-or':'b-gr c-gr')+'">🏦</span><span style="flex:1;display:flex;flex-direction:column"><span class="td-lbl">קופת המע״מ · '+tdMoney(r.have)+'</span><span class="td-note '+(r.gap>0?'c-or':'c-gr')+'">'+(r.gap>0?'חסר '+tdMoney(r.gap)+' להעביר':'מכוסה ✓')+(dd?' · תשלום עד '+(+dd[2])+'.'+(+dd[1]):'')+'</span></span></button>'}}
  // this week in the journal
  const list=[];''')
rep('''  else if(a==='journal'){setLastApp('journal');navTo('journal')}''', '''  else if(a==='journal'){setLastApp('journal');navTo('journal')}
  else if(a==='goal'){window.__goGoal()}
  else if(a==='vat'){setLastApp('biz');navTo('home');setTimeout(()=>vatSheet(0),120)}''')
rep('''/* ---------- swipe between''', '''window.__goGoal=()=>{setLastApp('biz');navTo('budget');setTimeout(()=>{const i=document.querySelector('[data-bk]');if(i){i.scrollIntoView({block:'center'});i.focus()}},250)};
/* ---------- swipe between''')
rep('''.td-row{display:flex;align-items:center;gap:10px}''', '''.td-row{display:flex;align-items:center;gap:10px}
.td-gbar{display:block;height:8px;border-radius:99px;background:var(--line);overflow:hidden}
.td-gbar i{display:block;height:100%;border-radius:99px;background:var(--accent)}
.td-goal .td-hrow b{font-size:15px}''')

# several jobs a day: keys look like 2026-12-07~2 — the business side must use the date part
rep("""if((e.paidDate||k)<from)return;""", """const kd=k.slice(0,10);if((e.paidDate||kd)<from)return;""")
rep("""toAccountId:null,date:e.paidDate||k,note:""", """toAccountId:null,date:e.paidDate||kd,note:""")
rep("""' · יום '+k.split('-').reverse().slice(0,2).join('.'),via:'journal'""", """' · יום '+kd.split('-').reverse().slice(0,2).map(Number).join('.'),via:'journal'""")
rep("""  const rows=[['תאריך','תאריך עברי','יום','לקוח','פרויקט','מקום','התחלה','סיום','שעות','זמן נסיעה (דק׳)','תעריף יומי','ק״מ','סכום לתשלום','דרישת תשלום','שולם','הערות']];
  days.forEach(([k,e])=>{const dt=parseYmd(k);let hd='';try{hd=hebF.format(dt)}catch(_){}
    rows.push([dt,hd,DAYS[dt.getDay()],e.client||'',e.project||'',e.place||'',""",
    """  const rows=[['תאריך','תאריך עברי','יום','לקוח','פרויקט','סוג הפקה','תפקיד','מקום','התחלה','סיום','שעות','זמן נסיעה (דק׳)','תעריף יומי','ק״מ','סכום לתשלום','דרישת תשלום','שולם','הערות']];
  days.forEach(([k,e])=>{const dt=parseYmd(k.slice(0,10));let hd='';try{hd=hebF.format(dt)}catch(_){}
    rows.push([dt,hd,DAYS[dt.getDay()],e.client||'',e.project||'',e.ptype?((ACT.TYPES[ACT.typeOf(e.ptype)]||{}).label||''):'',(ACT.ROLE[e.role]||{}).label||'',e.place||'',""")
rep("""const o=mm[m]=mm[m]||{n:0,h:0,inc:0,paid:0,open:0};o.n++;""", """const o=mm[m]=mm[m]||{n:0,d:new Set(),h:0,inc:0,paid:0,open:0};if(!e.cancelled)o.d.add(k.slice(0,10));o.n=o.d.size;""")
rep("""{name:'ימי עבודה',rows,cols:[12,18,8,24,22,20,8,8,7,10,10,7,12,11,7,30]}""", """{name:'ימי עבודה',rows,cols:[12,18,8,24,22,16,18,20,8,8,7,10,10,7,12,11,7,30]}""")
# category icons and dots (were missing: the budget screen and the transactions list failed)
if 'function catDot(' not in s:
    blk=open('/home/claude/al-haset-repo/tools/icons_block.js',encoding='utf-8').read()
    rep("const cat=id=>S.categories.find(c=>c.id===id);", "const cat=id=>S.categories.find(c=>c.id===id);\n"+blk)
open(P, 'w', encoding='utf-8').write(s)
print('patch_stage3 OK')

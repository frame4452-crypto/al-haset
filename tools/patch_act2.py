# "על הסט": ACT rules on top of the owner's journal (multi-job days, copy to days, combined request...).
import re, sys
P = '/home/claude/al-haset-repo/index.html'
s = open(P, encoding='utf-8').read()

def rep(old, new, count=1):
    global s
    n = s.count(old)
    if n != count:
        sys.exit(f'expected {count} got {n}: {old[:90]!r}')
    s = s.replace(old, new)

def rep_re(pat, new, count=1):
    global s
    s2, n = re.subn(pat, new, s)
    if n != count:
        sys.exit(f'regex expected {count} got {n}: {pat[:90]!r}')
    s = s2

# ---------- the ACT module ----------
rep('<script src="fb-shim.js"></script>', '<script src="fb-shim.js"></script>\n<script src="act.js"></script>')

# ---------- day sheet: details ----------
rep('''    </div>
    </div>
    <button type="button" class="acc-h" data-acc="money"''', '''    <div class="two">
    <label for="fType">סוג ההפקה
      <select id="fType"><option value="drama">דרמה וקולנוע (10.5 שעות)</option><option value="docu">דוקו (11 שעות)</option><option value="ad">פרסומת / פרומו (12 שעות)</option></select>
    </label>
    <div class="field rolef"><span>התפקיד ביום הזה</span>
      <input type="hidden" id="fRole">
      <button type="button" class="rolebtn" id="fRoleBtn" aria-expanded="false"><b id="fRoleName">בחרו תפקיד</b><small id="fRoleRate"></small><i aria-hidden="true">‹</i></button>
      <div class="rolepick" id="rolePick" hidden></div>
    </div>
    </div>
    <label class="check" id="wOneDay" for="fOneDay"><input type="checkbox" id="fOneDay"><span>הפקה חד־יומית (לא פרסומת)</span></label>
    </div>
    </div>
    <button type="button" class="acc-h" data-acc="money"''')
# ---------- prices ----------
rep('''<label for="fRate"><span>תעריף יומי ל-<span id="rateH">11</span> שעות (₪)</span>
      <input id="fRate" type="number" inputmode="decimal" min="0" step="any" placeholder="סכום ליום מלא">
    </label>''', '''<label for="fRate"><span id="fRateLbl">תעריף יומי (₪)</span><span id="rateH" hidden>11</span>
      <input id="fRate" type="number" inputmode="decimal" min="0" step="any" placeholder="סכום ליום מלא" aria-describedby="rateErr">
    </label>
    <div id="rateErr" role="alert" style="color:#CF2F57;font-weight:700;font-size:14px;margin-top:-4px" hidden></div>''')
# ---------- hours: ACT lines, lunch; the owner's own overtime/night options are not used here ----------
rep('''    <div class="calcline" id="hoursLine"></div>
    <div class="field"><span id="otLbl">''', '''    <div class="calcline" id="hoursLine"></div>
    <div class="calcline" id="restLine"></div>
    <div class="timerow">
      <label for="fLunch">צהריים התחילו<input id="fLunch" type="time"></label>
      <label for="fLunchLen">משך הארוחה (דק׳)<input id="fLunchLen" type="number" inputmode="numeric" min="0" placeholder="45"></label>
    </div>
    <div class="calcline" id="lunchLine"></div>
    <label class="check" for="fGrace" id="wGrace" hidden><input type="checkbox" id="fGrace"><span>האיחור בגלל שוט שהתחיל בזמן והתארך (גרייס עד רבע שעה)</span></label>
    <div class="calcline" id="actLine"></div>
    <label class="check" id="wExc" for="fExc" hidden><input type="checkbox" id="fExc"><span>יום חריגה מאושר באקט: שעה 13 ב־200%</span></label>
    <div class="field" hidden style="display:none"><span id="otLbl">''')
rep('<div class="field" id="nightWrap" hidden>', '<div class="field" id="nightWrap" hidden style="display:none!important">')
rep('<label class="check" id="w75" for="f75" hidden>', '<label class="check" id="w75" for="f75" hidden style="display:none!important">')
rep('<span>שעות, נוספות ולילה</span>' if '<span>שעות, נוספות ולילה</span>' in s else '<div class="grp-h">שעות, נוספות ולילה</div>',
    '<span>שעות, נוספות ולילה</span>' if '<span>שעות, נוספות ולילה</span>' in s else '<div class="grp-h">שעות, נוספות, לילה וצהריים</div>')

# ---------- styles ----------
rep('<template id="jTpl"><style>', '''<template id="jTpl"><style>
#sheet .two{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#sheet .two>label{min-width:0}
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
.rolepick .rl button[aria-pressed="true"]{background:var(--accent-soft);color:var(--accent);font-weight:700}
.lv-lunch{display:block;margin-top:10px;width:100%;border:0;border-radius:12px;padding:10px;font:inherit;font-weight:700;background:rgba(255,255,255,.2);color:inherit;cursor:pointer}''')

# ---------- pay calculation by ACT ----------
i = s.find('function calcPay(e){'); j = s.find('\n}\n', i) + 3
s = s[:i] + r'''function keyFor(e){ if(e&&e.date) return e.date; for(const k in days) if(days[k]===e) return dOf(k); return dOf(editingKey||keyOf(todayDate())); }
function sameProd(a,b){ const pa=(a.project||'').trim(), pb=(b.project||'').trim(); if(pa||pb) return pa===pb; const ca=(a.client||'').trim(); return !!ca&&ca===(b.client||'').trim(); }
// days past 12 hours in the last 20 drama shoot days of the same production (this day included)
function ot12Count(k,e){
  if(ACT.typeOf(e.ptype)!=='drama') return 1;
  const prev=Object.keys(days).filter(x=>x<k&&ACT.typeOf(days[x].ptype)==='drama'&&sameProd(days[x],e)&&!days[x].cancelled).sort().slice(-19);
  return prev.filter(x=>minutesOf(days[x])>720).length+(minutesOf(e)>720?1:0) || 1;
}
// ACT: 11 hours between the end of one day and the start of the next (Thursday to Friday: 10), same production.
// Shortened rest, in quarter-hours rounded up: first hour by occurrence in the production (50/100/125%),
// then 125%, 150%, 250%, and 500% from the fifth hour, of the hourly value.
function prevKeyOf(d){ const x=new Date(d+'T12:00:00'); x.setDate(x.getDate()-1); return keyOf(x); }
function restShort(k,e){
  if(!e||!e.start||e.cancelled) return null; const pd=prevKeyOf(dOf(k));
  const toM=x=>{ const [h,m]=x.split(':').map(Number); return h*60+m; };
  let end=null; for(const pk of jobKeys(pd)){ const p=days[pk]; if(!p||!p.start||!p.end||p.cancelled||!sameProd(p,e)) continue; const pe=toM(p.start)+minutesOf(p); if(end==null||pe>end) end=pe; }
  if(end==null) return null;
  const rest=1440+toM(e.start)-end, req=new Date(pd+'T12:00:00').getDay()===4?600:660;
  return {req,rest,short:Math.max(0,req-rest),pk:pd};
}
function restPay(k,e,hourly){
  const r=restShort(k,e); if(!r||r.short<=0) return null; const q=Math.ceil(r.short/15);
  const n=Object.keys(days).filter(x=>x<k&&sameProd(days[x],e)).filter(x=>{ const z=restShort(x,days[x]); return z&&z.short>0; }).length+1;
  const first=[0.5,1,1.25][Math.min(n,3)-1]; let amt=0;
  for(let j=0;j<q;j++){ const h=Math.floor(j/4); amt+=hourly*(h===0?first:h===1?1.25:h===2?1.5:h===3?2.5:5)/4; }
  return {...r,q,n,first,amt};
}
function calcPay(e){
  const rate0=Number(e.dayRate)||0; if(!rate0) return null;
  const ptype=ACT.typeOf(e.ptype), T=ACT.TYPES[ptype], DM=T.dayMin, dk=keyFor(e), actx={n:Number(e.ot12n)||1,exc:!!e.actExc};
  const pct=e.discType==='pct'? Math.min(100,Math.max(0,Number(e.disc)||0)) : e.discType==='rate'&&rate0>0? Math.min(100,Math.max(0,(Number(e.disc)||0)/rate0*100)) : 0;
  const rate=rate0*(1-pct/100);
  const mins=minutesOf(e), hourly=rate/(DM/60);
  const can75=false, use75=false, base=rate;
  const otMin=Math.max(0,mins-DM), q=T.round==='up'?Math.ceil(otMin/15):Math.round(otMin/15);
  const tiers=[];
  for(let j=0;j<q;j++){ const t=DM+j*15, m=ACT.multAt(ptype,t,actx), last=tiers[tiers.length-1];
    if(last&&last.m===m){ last.q++; last.t1=t+15; } else tiers.push({i:tiers.length,m,q:1,t0:t,t1:t+15}); }
  for(const t of tiers){ t.amt=hourly/4*t.m*t.q; t.label=ptype==='docu'&&t.m<4?`שעה נוספת ${OT_NAMES[[1.25,1.5,2,2.5,3,3.5].indexOf(t.m)]}`:ptype==='docu'?'מהשעה הנוספת השביעית':ACT.hourLabel(ptype,t.t0,t.t1); }
  const ot=tiers.reduce((a,t)=>a+t.amt,0);
  const equip=Number(e.equip)||0, misc=Number(e.misc)||0;
  const kmAmt=(Number(e.km)||0)*(Number(e.kmRate)||0), toll=Number(e.toll)||0, park=Number(e.park)||0;
  let nightReg=0, nightOtQ=[], night=0, nightHrs=0, nightAd=false;
  if(mins){
    const [sh,sm]=e.start.split(':').map(Number), s0=sh*60+sm;
    if(ptype==='ad'){ if(s0+mins>1440||s0<300){ nightAd=true; night=rate*0.2; } }
    else if(ptype==='drama'){ const ns=ACT.isSummer(dk)?1320:1200;
      const isN=t=>{ if(s0>=ns) return true; if(s0<300) return s0+t<300; return s0+t>=ns; };
      let nm=0; for(let t=0;t<mins;t++) if(isN(t)) nm++; nightHrs=Math.ceil(nm/60); night=hourly*0.2*nightHrs; }
    else { const isNight=t=>{ if(s0>=1200||s0<240) return true; const a=s0+t; if(s0<360) return a<360||a>=1200; return a>=1200; };
      let nm=0; for(let t=0;t<Math.min(mins,DM);t++) if(isNight(t)) nm++;
      nightReg=Math.round(nm/15); for(let j=0;j<q;j++) if(isNight(DM+j*15+7)) nightOtQ.push(j);
      night=hourly/4*0.2*(nightReg+nightOtQ.length); }
  }
  const tm=travelMin(e), tq=Math.round(Math.max(0,tm-120)/15);
  const travel={m:tm,q:tq,amt:hourly/4*tq}; const trv=travel.amt;
  const items=(e.items||[]).filter(it=>it&&(it.name||Number(it.price))).map(it=>{ const q=Number(it.qty)||1, p=Number(it.price)||0, d=Math.min(100,Math.max(0,Number(it.disc)||0)); const full=q*p; return {name:it.name||'פריט',sku:it.sku||'',q,p,d,full,amt:full*(1-d/100)}; });
  const disc=e.discType==='pct'||e.discType==='rate'? 0 : (Number(e.disc)||0);
  const R=Math.round;
  const rTiers=tiers.map(t=>({...t,amt:R(t.amt)})), rItems=items.map(i=>({...i,full:R(i.full),amt:R(i.amt)}));
  const rBase=R(base), rOt=rTiers.reduce((a,t)=>a+t.amt,0), rNight=R(night), rTrav={...travel,amt:R(travel.amt)};
  const rKm=R(kmAmt), rToll=R(toll), rPark=R(park), rEquip=R(equip), rMisc=R(misc), rDisc=R(disc);
  const rItemsAmt=rItems.reduce((a,i)=>a+i.amt,0), rItemsSaved=rItems.reduce((a,i)=>a+i.full-i.amt,0);
  const meal=ACT.mealPay(ptype,e,hourly), rMealDelay=R(meal.delayAmt), rMealShort=R(meal.shortAmt);
  const rest=restPay(dk,e,hourly), rRest=R(rest?rest.amt:0);
  const rSub=rBase+rOt+rNight+rMealDelay+rMealShort+rRest+rTrav.amt+rKm+rToll+rPark+rEquip+rMisc+rItemsAmt;
  return {rest,restAmt:rRest,meal,mealDelay:rMealDelay,mealShort:rMealShort,ptype,dayH:DM/60,nightHrs,nightAd,roundUp:T.round==='up',
    discRate:e.discType==='rate',otH:DM/60,otAct:false,npct:0.2,nfix:null,otWaived:0,rate0:R(rate0),pct,pctDisc:R(rate0)-R(rate),rate:R(rate),hourly,mins,can75,use75,base:rBase,otMin,q,tiers:rTiers,ot:rOt,trav:rTrav,travelSum:rTrav.amt,nightReg,nightOt:nightOtQ.length,night:rNight,kmAmt:rKm,toll:rToll,park:rPark,equip:rEquip,misc:rMisc,items:rItems,itemsAmt:rItemsAmt,itemsSaved:rItemsSaved,sub:rSub,disc:rDisc,total:rSub-rDisc};
}
''' + s[j:]

# ---------- sheet: breakdown lines ----------
rep('''  h+=`<div class="r"><span>${c.use75?'75% מיום עבודה':`יום עבודה (${c.otH} שעות)`}''', '''  h+=`<div class="r"><span>${c.use75?'75% מיום עבודה':`יום עבודה (${c.dayH} שעות · ${ACT.TYPES[c.ptype].label})`}''')
rep('''    const name=t.i<0?'שעות נוספות (אחוז קבוע)':t.i<6?`שעה נוספת ${OT_NAMES[t.i]}`:'מהשעה הנוספת השביעית';''', '''    const name=t.label;''')
rep('''  if(c.night) h+=`<div class="r"><span>תוספת לילה ${c.nfix!=null''', '''  if(c.night&&c.nightAd) h+=`<div class="r"><span>עבודה אחרי חצות <small>· 20% מהיומית</small></span><span>${money(c.night)}</span></div>`;
  else if(c.night&&c.ptype==='drama') h+=`<div class="r"><span>תוספת לילה 20% <small>· ${c.nightHrs} שעות (כל שעה שהתחילה)</small></span><span>${money(c.night)}</span></div>`;
  else if(c.night) h+=`<div class="r"><span>תוספת לילה ${c.nfix!=null''')
rep('''  {const t=c.trav; if(t.m) h+=''', '''  if(c.restAmt) h+=`<div class="r"><span>מנוחה קצרה מאתמול <small>· ${hm(c.rest.rest)} במקום ${c.rest.req/60} שעות · פעם ${c.rest.n} בהפקה</small></span><span>${money(c.restAmt)}</span></div>`;
  if(c.mealDelay) h+=`<div class="r"><span>איחור בארוחת צהריים <small>· ${c.meal.delay} דק׳${c.meal.paidDelay!==c.meal.delay?` (${c.meal.paidDelay} לתשלום)`:''} · ${Math.round(c.meal.delayPct*100)}% משעה</small></span><span>${money(c.mealDelay)}</span></div>`;
  if(c.mealShort) h+=`<div class="r"><span>ארוחה שקוצרה <small>· ${c.meal.short} דק׳ · פי 2</small></span><span>${money(c.mealShort)}</span></div>`;
  {const t=c.trav; if(t.m) h+=''')
rep('''  if(c.otMin) notes.push(`${hm(c.otMin)} שעות נוספות, מעוגלות לרבע השעה הקרוב: ${hm(c.q*15)}.`);''',
    '''  if(c.otMin) notes.push(`${hm(c.otMin)} שעות נוספות, ${c.roundUp?'מעוגלות כלפי מעלה לרבע שעה':'מעוגלות לרבע השעה הקרוב'}: ${hm(c.q*15)}.`);''')
# ---------- PDF lines ----------
rep('''    row(c.use75?'יום עבודה קצר (75%)':`יום עבודה (${c.otH} שעות)`, dSub, money(c.base)); }''', '''    row(c.use75?'יום עבודה קצר (75%)':`יום עבודה (${c.dayH} שעות)`, dSub, money(c.base)); }''')
rep('''  for(const t of c.tiers){ const name=t.i<0?'שעות נוספות':t.i<6?`שעה נוספת ${OT_NAMES[t.i]}`:'שעות נוספות מהשעה השביעית'; row(name,''', '''  for(const t of c.tiers){ const name=t.label; row(name,''')
rep('''  if(c.night) row('תוספת לילה',`${c.nfix!=null?'':nf2.format(Math.round(c.npct*1000)/10)+'% · '}${hm((c.nightReg+c.nightOt)*15)} שעות`,money(c.night),sub2);''',
    '''  if(c.night) row(c.nightAd?'עבודה אחרי חצות':'תוספת לילה',c.nightAd?'20% מהיומית':c.ptype==='drama'?`20% · ${c.nightHrs} שעות`:`20% · ${hm((c.nightReg+c.nightOt)*15)} שעות`,money(c.night),sub2);''')
rep('''  if(c.equip) row('ציוד','',money(c.equip));''', '''  if(c.restAmt) row('מנוחה קצרה בין ימי צילום',`${hm(c.rest.rest)} במקום ${c.rest.req/60} שעות`,money(c.restAmt));
  if(c.mealDelay) row('איחור בארוחת צהריים',`${c.meal.delay} דק׳ · ${Math.round(c.meal.delayPct*100)}%`,money(c.mealDelay));
  if(c.mealShort) row('ארוחה שקוצרה',`${c.meal.short} דק׳ · פי 2`,money(c.mealShort));
  if(c.equip) row('ציוד','',money(c.equip));''')

# ---------- sheet helpers ----------
rep('function updHours(){', r'''function defType(client){
  const le=lastEntryFor(client); if(le&&le.e.ptype) return ACT.typeOf(le.e.ptype);
  let best=null; for(const k in days) if(days[k].ptype&&(!best||k>best)) best=k; return best?ACT.typeOf(days[best].ptype):'drama';
}
function defRole(project,client){
  const pick=f=>{ let best=null; for(const k in days){ const d=days[k]; if(k!==editingKey&&d.role&&f(d)&&(!best||k>best)) best=k; } return best?days[best].role:''; };
  const pr=(project||'').trim(), cl=(client||'').trim();
  return (pr&&pick(d=>(d.project||'').trim()===pr))||(cl&&pick(d=>(d.client||'').trim()===cl))||window.__role||'';
}
function curAct(){ return {lunch:$('fLunch').value,lunchLen:$('fLunchLen').value,grace:$('fGrace').checked,ptype:$('fType').value,role:$('fRole').value,oneDay:$('fOneDay').checked,actExc:$('fExc').checked,date:dOf(editingKey||keyOf(todayDate())),client:$('fClient').value.trim(),project:$('fProject').value.trim()}; }
let typeTouched=false, roleTouched=false, roleDept=-1;
function roleRateTxt(id){ const m=ACT.minRate(id,$('fOneDay').checked,$('fType').value); return m?'מינימום ₪'+m.toLocaleString('he-IL'):''; }
function setRole(id){ $('fRole').value=id||''; const r=ACT.ROLE[id]; $('fRoleName').textContent=r?r.label:'בחרו תפקיד'; $('fRoleRate').textContent=r?[r.dept,roleRateTxt(id)].filter(Boolean).join(' · '):''; closeRolePick(); }
function closeRolePick(){ $('rolePick').hidden=true; $('fRoleBtn').setAttribute('aria-expanded','false'); }
function renderRolePick(){ const cur=$('fRole').value;
  $('rolePick').innerHTML=ACT.DEPTS.map(([dept,list],i)=>{ const open=i===roleDept, has=list.some(r=>r[0]===cur);
    return `<button type="button" class="dh" data-dept="${i}" aria-expanded="${open}">${dept}<small>${has&&!open?(ACT.ROLE[cur]||{}).label||'':list.length+' תפקידים'}</small><i aria-hidden="true">‹</i></button>`+(open?`<div class="rl">${list.map(r=>`<button type="button" data-role="${r[0]}" aria-pressed="${r[0]===cur}">${r[1]}<span>${roleRateTxt(r[0])}</span></button>`).join('')}</div>`:''); }).join('')
    +`<button type="button" class="dh" data-role="other" aria-expanded="false">${ACT.ROLE.other.label}<small></small><i aria-hidden="true"></i></button>`; }
const dayRole=()=>$('fRole').value||window.__role||'';
const minRate=()=>ACT.minRate(dayRole(),$('fOneDay').checked,$('fType').value);
function rateBad(){ const v=$('fRate').value; if(v==='') return false; const m=minRate(); return m?!(Number(v)>=m):!(Number(v)>0); }
function showRateErr(on){ const el=$('rateErr'); el.textContent=on?(minRate()?'היומית לפי אקט ל'+((ACT.ROLE[dayRole()]||{}).label||'תפקיד שלך')+' היא לפחות ₪'+minRate().toLocaleString('he-IL')+'. אפשר לתת הנחה בשורת ההנחה':'התעריף היומי חייב להיות גדול מאפס'):''; el.hidden=!on; }
window.__rateRule=()=>{ try{ if(!$('rateErr').hidden) showRateErr(rateBad()); }catch(_){} };
function updAct(e){
  const T=ACT.TYPES[ACT.typeOf(e.ptype)], kk=editingKey||keyOf(todayDate());
  { const v=$('fRole').value; if(v&&ACT.ROLE[v]) $('fRoleRate').textContent=[ACT.ROLE[v].dept,roleRateTxt(v)].filter(Boolean).join(' · '); }
  $('wOneDay').hidden=e.ptype==='ad';
  $('fRateLbl').textContent=`תעריף יומי ל־${T.dayMin/60} שעות (₪)`;
  const mins=minutesOf(e);
  $('wExc').hidden=!(e.ptype==='drama'&&mins>720);
  const n=e.ptype==='drama'&&mins>720?ot12Count(kk,e):0;
  $('actLine').textContent= e.ptype==='drama' ? `לפי אקט: נוספות 150% עד 12 שעות, ומעבר לזה לפי מספר החריגות${n?` (זו חריגה מספר ${Math.min(n,4)}${n>4?'+':''} ב־20 ימי צילום של ההפקה)`:''}${n&&!$('fProject').value.trim()?'. כדי שהספירה תהיה לפי ההפקה, כתבו את שם הפרויקט':''}. לילה +20% מ־${ACT.isSummer(dOf(kk))?'22:00':'20:00'}.`
    : e.ptype==='ad' ? 'לפי אקט: שעות 13–14 ב־150%, 15 ב־200%, 16–17 ב־250%, 18 ב־300%, מ־19 ב־350%. אחרי חצות +20% מהיומית.'
    : 'לפי אקט: נוספות 125% עד 400%, לילה +20%.';
  { const r=restShort(kk,e);
    $('restLine').textContent=!r?'':r.short>0?`מנוחה מאתמול: ${hm(r.rest)} שעות, פחות מ־${r.req/60} שעות לפי אקט. מגיע פיצוי`:`מנוחה מאתמול: ${hm(r.rest)} שעות (לפחות ${r.req/60} לפי אקט)`;
    $('restLine').style.color=r&&r.short>0?'var(--danger,#CF2F57)':''; }
  { const M=ACT.MEAL[ACT.typeOf(e.ptype)], ml=ACT.mealPay(e.ptype,e,0); $('fLunchLen').placeholder=String(M.len);
    $('lunchLine').textContent=!e.start?'':!e.lunch?`לפי אקט הצהריים צריכים להתחיל עד ${ml.deadline}`+(e.ptype==='ad'?' (7 שעות אחרי ארוחת בוקר, בהנחה שהייתה בתחילת היום)':''):ml.delay?`איחור של ${ml.delay} דקות בצהריים (היה צריך עד ${ml.deadline})`:`הצהריים היו בזמן (עד ${ml.deadline})`;
    const raw=e.lunch&&e.start?ACT.mealPay(e.ptype,{...e,grace:false},0).delay:0; $('wGrace').hidden=!(raw>0&&raw<=15&&e.ptype!=='ad'); }
  if(!$('rateErr').hidden) showRateErr(rateBad());
}
function updHours(){''')
# updHours: the day's ACT fields
rep('''nightPct:nightVal(),nightAmt:nightAmtVal()};
  const mins=minutesOf(e);''', '''nightPct:nightVal(),nightAmt:nightAmtVal(),...curAct()};
  e.ot12n=ot12Count(editingKey||keyOf(todayDate()),e);
  const mins=minutesOf(e);''')
rep('''  $('w75').hidden=!(mins>0&&mins<=360);
  $('nightWrap').hidden=''', '''  $('w75').hidden=true; updAct(e);
  $('nightWrap').hidden=''')
rep('''nightPct:nightVal(),nightAmt:nightAmtVal()}; }''', '''nightPct:nightVal(),nightAmt:nightAmtVal(),...curAct()}; }''')
# save: ACT fields; the day rate cannot go under the ACT minimum
rep('''  const c=calcPay(entry); entry.pay=c?c.total:'';
  entry.cancelled=''', '''  Object.assign(entry,curAct()); entry.date=dOf(k); entry.ot12n=ot12Count(k,entry); entry.is75=false;
  const c=calcPay(entry); entry.pay=c?c.total:'';
  entry.cancelled=''')
rep('''  ev.preventDefault(); const k=commitForm(); if(!k) return;''', '''  ev.preventDefault();
  if(rateBad()){ showRateErr(true); showTab('money'); $('fRate').focus(); $('fRate').scrollIntoView({block:'center'}); return; }
  const k=commitForm(); if(!k) return;''')
# open a day: fill the ACT fields
rep('''  sheetItems=(e.items||[]).map(it=>({...it})); renderItems();''', '''  sheetItems=(e.items||[]).map(it=>({...it})); renderItems();
  try{ showRateErr(false); }catch(_){}
  $('fLunch').value=e.lunch||''; $('fLunchLen').value=e.lunchLen??''; $('fGrace').checked=!!e.grace;
  setRole(e.role||defRole(e.project,e.client)); roleTouched=false;
  typeTouched=false; $('fType').value=e.ptype?ACT.typeOf(e.ptype):(days[k]&&days[k].dayRate?'docu':defType(e.client)); $('fOneDay').checked=!!e.oneDay; $('fExc').checked=!!e.actExc;''')
# a new day takes the production type and role last used with that client/production
rep('''  const b=lastRateFor($('fClient').value);
  $('rateHint').textContent='';''', '''  if(!roleTouched&&(!days[editingKey]||!days[editingKey].role)){ const r=defRole($('fProject').value,$('fClient').value); if(r&&$('fRole').value!==r){ setRole(r); showRateErr(rateBad()); } }
  if(!typeTouched&&(!days[editingKey]||!days[editingKey].dayRate)){ const t=defType($('fClient').value); if($('fType').value!==t){ $('fType').value=t; updHours(); } }
  const b=lastRateFor($('fClient').value);
  $('rateHint').textContent='';''')
# listeners
LISTENERS = r'''$('fRate').addEventListener('input',()=>{ if(!$('rateErr').hidden) showRateErr(rateBad()); });
$('fRate').addEventListener('change',()=>showRateErr(rateBad()));
$('fType').addEventListener('change',()=>{ typeTouched=true; });
for(const id of ['fType','fOneDay','fExc']) $(id).addEventListener('change',()=>{ updHours(); showRateErr(rateBad()); });
for(const id of ['fLunch','fLunchLen','fGrace']){ $(id).addEventListener('input',updHours); $(id).addEventListener('change',updHours); }
$('fProject').addEventListener('input',updHours);
$('fRoleBtn').addEventListener('click',()=>{ if(!$('rolePick').hidden){ closeRolePick(); return; } const cur=$('fRole').value; roleDept=ACT.DEPTS.findIndex(([,l])=>l.some(r=>r[0]===cur)); renderRolePick(); $('rolePick').hidden=false; $('fRoleBtn').setAttribute('aria-expanded','true'); });
$('rolePick').addEventListener('click',ev=>{ const d=ev.target.closest('[data-dept]'); if(d){ const i=Number(d.dataset.dept); roleDept=roleDept===i?-1:i; renderRolePick(); return; }
  const b=ev.target.closest('[data-role]'); if(!b) return; setRole(b.dataset.role); roleTouched=true; updHours(); showRateErr(rateBad()); });
'''
rep("$('sheet').addEventListener('submit'", LISTENERS + "$('sheet').addEventListener('submit'")

# ---------- live meter ----------
i = s.find('function liveCalc(e,el){'); j = s.find('\n}\n', i) + 3
s = s[:i] + r'''function liveCalc(e,el){
  const ptype=ACT.typeOf(e.ptype), T=ACT.TYPES[ptype], DM=T.dayMin, k=e.date||keyOf(todayDate());
  const rate0=Number(e.dayRate)||0, pct=e.discType==='pct'?Math.min(100,Math.max(0,Number(e.disc)||0)):e.discType==='rate'&&rate0>0?Math.min(100,Math.max(0,(Number(e.disc)||0)/rate0*100)):0, rate=rate0*(1-pct/100), hourly=rate/(DM/60), perSec=hourly/3600, npct=0.2;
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
  const tNow=Math.floor(el/60), baseSec=DM*60, inOt=el>=baseSec, nightNow=ptype!=='ad'&&isNight(tNow);
  const perHour=(inOt?hourly*multAt(tNow):0)+(nightNow?hourly*npct:0);
  let nextSec=0,nextM=0; if(inOt){ const m0=multAt(tNow); for(let t=tNow+1;t<tNow+600;t++){ const m=multAt(t); if(m!==m0){ nextSec=t*60-el; nextM=m; break; } } }
  return {rate,total:rate+ot+night,ot,night,inOt,mult:inOt?multAt(tNow):0,perHour,nightNow,flat:0,hourly,baseSec,daySec:baseSec,M:[],roundUp:T.round==='up',nextSec,nextM};
}
''' + s[j:]
rep('''  const c=liveCalc({...e,dayRate:rate},el);''', '''  const c=liveCalc({...e,date:dOf(k),dayRate:rate},el);''')
rep('''    q = inQ<480 ?''', '''    q = !c.roundUp&&inQ<480 ?''')
rep_re(r"    if\(!c\.flat\)\{ const i=Math\.floor\(otSec/3600\); if\(i<6\)\{ const nextM=i<5\?c\.M\[i\+1\]:4; q\+=`<div class=\"lv-row\"><span>בעוד \$\{mmss\(3600-otSec%3600\)\} עוברים ל-\$\{Math\.round\(nextM\*100\)\}%</span></div>`; \} \} \}",
       "    if(c.nextSec){ q+=`<div class=\"lv-row\"><span>בעוד ${mmss(c.nextSec)} עוברים ל-${Math.round(c.nextM*100)}%</span></div>`; } }")
rep('''  box.innerHTML=`<div class="lv-top"><span>${c.inOt''', '''  { const ml=ACT.mealPay(e.ptype,{...e,lunch:e.lunch||''},c.hourly), elM=Math.floor(el/60);
    if(e.lunch){ q+=`<div class="lv-row"><span>🍽 צהריים התחילו ב-${esc(e.lunch)}${ml.delay?` · איחור ${ml.delay} דק׳`:''}</span>${ml.delayAmt?`<b>+₪${nf2d.format(ml.delayAmt)}</b>`:''}</div>`; }
    else if(elM<ml.by){ q+=`<div class="lv-row"><span>🍽 הצהריים צריכים להתחיל עד ${ml.deadline}</span><b>${mmss(ml.by*60-el)}</b></div><button type="button" class="lv-lunch" data-lunchnow="1">יצאנו לצהריים</button>`; }
    else { const d=elM-ml.by, pct=ACT.typeOf(e.ptype)==='ad'?1:(d<=30?0.5:1), pd=ACT.typeOf(e.ptype)==='ad'?Math.ceil(Math.max(1,d)/15)*15:d;
      q+=`<div class="lv-row"><span>⏰ איחור בצהריים: ${d} דק׳ · ${Math.round(pct*100)}%</span><b>+₪${nf2d.format(c.hourly*pct*pd/60)}</b></div><button type="button" class="lv-lunch" data-lunchnow="1">יצאנו לצהריים</button>`; } }
  box.innerHTML=`<div class="lv-top"><span>${c.inOt''')
rep("$('liveTog').addEventListener('click',", "$('liveBox').addEventListener('click',ev=>{ const b=ev.target.closest('[data-lunchnow]'); if(!b) return; const k=openShift(); if(!k) return; const prev={...days[k]}, t=nowHM(); saveDay(k,{...prev,lunch:t}); toast(`נרשם: צהריים ב-${t}`,()=>saveDay(k,prev)); });\n$('liveTog').addEventListener('click',")
# clock: production type on start, overrun count on finish
rep('''    saveDay(k,{...(prev||{}),start:t,end:''});''', '''    saveDay(k,{...(prev||{}),start:t,end:'',date:dOf(k),ptype:(prev&&prev.ptype)||defType(prev&&prev.client)});''')
rep('''    saveDay(open,{...prev,end:t});''', '''    saveDay(open,{...prev,end:t,date:dOf(open),ot12n:ot12Count(open,{...prev,end:t})});''')

# ---------- business side (unchanged code from the friends app) ----------
rep('''window.__minRate=MIN_ROLES[S.settings.role]?1500:0;''', '''window.__role=S.settings.role||'';''')
rep('''const ROLES=[['photo','צלם'],['light','תאורן'],['sound','סאונדמן'],['prod','עוזר הפקה'],['makeup','איפור'],['other','אחר']];''', '''const ROLES=ACT.flat();''')
rep('''||(S.settings.setupDone&&S.settings.role)||''', '''||(S.settings.setupDone&&ACT.has(S.settings.role))||''')
rep('''<div class="seg2" id="wzRole" style="flex-wrap:wrap">'+ROLES.map(r=>'<button type="button" data-r="'+r[0]+'" aria-pressed="false" style="flex:1 1 30%">'+r[1]+'</button>').join('')+'</div></div>''',
    '''<select id="wzRole" aria-label="התפקיד שלי"><option value="">בחרו תפקיד…</option>'+ACT.optionsHtml('')+'</select><small style="display:block;margin-top:6px">היומית המינימלית נקבעת לפי טבלת השכר של אקט</small></div>''')
rep('''  w.querySelector('#wzRole').addEventListener('click',e=>{const b=e.target.closest('[data-r]');if(!b)return;role=b.dataset.r;w.querySelectorAll('#wzRole button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))});''',
    '''  w.querySelector('#wzRole').addEventListener('change',e=>{role=e.target.value});''')
rep('''w.querySelector('#wzT').nextElementSibling.textContent='מה התפקיד שלך בצילומים? זה קובע את התעריף היומי המינימלי.';''',
    '''w.querySelector('#wzT').nextElementSibling.textContent='עדכנו את התפקיד שלכם לפי טבלת אקט. הוא קובע את היומית המינימלית.';''')
rep("""tdHM(39600-el)""", """tdHM(((ACT.TYPES[ACT.typeOf(e.ptype)]||{}).dayMin||660)*60-el)""")
rep('''const avail=window.innerHeight-top-10-(sb?sb.offsetHeight:0); const ch=Math.max(44,Math.floor(avail/rows));''',
    '''const gs=getComputedStyle(g), gap=parseFloat(gs.rowGap)||0, card=g.parentElement?parseFloat(getComputedStyle(g.parentElement).paddingBottom)||0:0; const avail=window.innerHeight-top-28-card-(sb?sb.offsetHeight:0)-gap*(rows-1); const ch=Math.max(44,Math.floor(avail/rows));''')
rep('''<button data-app="biz" aria-pressed="false">העסק</button><button data-app="journal" aria-pressed="false">יומן</button>''',
    '''<button data-app="journal" aria-pressed="false">יומן</button><button data-app="biz" aria-pressed="false">העסק</button>''')
rep('''    else if(last==='journal'){S.view='journal';S.stack=[{view:'journal',txCat:null,txFilter:'all',y:0}]}''',
    '''    else if(h0!=='biz'){S.view='journal';S.stack=[{view:'journal',txCat:null,txFilter:'all',y:0}]}''')
rep('''    if(dx>0&&!inJ){setLastApp('journal');navTo('journal')}
    else if(dx<0&&inJ){setLastApp('biz');''', '''    if(dx<0&&!inJ){setLastApp('journal');navTo('journal')}
    else if(dx>0&&inJ){setLastApp('biz');''')

# the client summary (PDF, payment request) uses the ACT fields too
rep("""function formEntry(){
  return {biz:""", """function formEntry(){
  const e={biz:""")
rep("""nightPct:nightVal(),nightAmt:nightAmtVal()};
}
const loadImg""", """nightPct:nightVal(),nightAmt:nightAmtVal(),...curAct()};
  e.ot12n=ot12Count(editingKey||keyOf(todayDate()),e); return e;
}
const loadImg""")
# ACT extras (short rest, late / shortened lunch) in the combined request and the invoice lines
rep("""  L.push({sku:'1001',text:'הקלטת סאונד יום צילום',sub:c.use75?'יום קצר (75%)':'',amt:c.base});""",
    """  L.push({sku:'',text:'יום צילום'+((ACT.ROLE[e.role]||{}).label&&e.role!=='other'?' · '+ACT.ROLE[e.role].label:''),sub:c.use75?'יום קצר (75%)':'',amt:c.base});
  if(c.restAmt||c.mealDelay||c.mealShort) L.push({sku:'',text:'תוספות לפי אקט',sub:[c.restAmt?`מנוחה קצרה ${money(c.restAmt)}`:'',c.mealDelay?`איחור בצהריים ${money(c.mealDelay)}`:'',c.mealShort?`ארוחה שקוצרה ${money(c.mealShort)}`:''].filter(Boolean).join(' · '),amt:c.restAmt+c.mealDelay+c.mealShort});""")
rep("""  if(c.ot+c.night) L.push({sku:'1012',""", """  if(c.ot+c.night) L.push({sku:'',""")
rep("""  const tr=c.trav.amt+c.kmAmt+c.toll+c.park; if(tr) L.push({sku:'1009',""", """  const tr=c.trav.amt+c.kmAmt+c.toll+c.park; if(tr) L.push({sku:'',""")
rep("""  if(c.ot+c.night) p.push(`נוספות${c.night?' ולילה':''} ${money(c.ot+c.night)}`);""",
    """  if(c.ot+c.night) p.push(`נוספות${c.night?' ולילה':''} ${money(c.ot+c.night)}`);
  if(c.restAmt) p.push(`מנוחה קצרה ${money(c.restAmt)}`);
  if(c.mealDelay+c.mealShort) p.push(`צהריים ${money(c.mealDelay+c.mealShort)}`);""")
rep("""    if(c.night>0) add('night',{kind:'night',label:'תוספת לילה',amt:c.night});""",
    """    if(c.night>0) add('night',{kind:'night',label:'תוספת לילה',amt:c.night});
    if(c.restAmt) add('rest',{kind:'actx',label:'מנוחה קצרה בין ימי צילום',amt:c.restAmt});
    if(c.mealDelay) add('meal',{kind:'actx',label:'איחור בארוחת צהריים',amt:c.mealDelay});
    if(c.mealShort) add('mshort',{kind:'actx',label:'ארוחה שקוצרה',amt:c.mealShort});""")
rep("""  const order=['day','disc','ot','night','item','x','trav','km','sdisc'];""", """  const order=['day','disc','ot','night','actx','item','x','trav','km','sdisc'];""")
rep("""    else if(g.kind==='night'){ sub=`ב-${g.n} ${g.n===1?'יום':'ימים'}`; opt={lpad:22}; }""",
    """    else if(g.kind==='night'){ sub=`ב-${g.n} ${g.n===1?'יום':'ימים'}`; opt={lpad:22}; }
    else if(g.kind==='actx'){ sub=`לפי אקט · ב-${g.n} ${g.n===1?'יום':'ימים'}`; }""")
# neutral wording (no personal invoicing service)
rep("""  $('muNote').textContent=RB?'נכנסים ליש חשבונית בחשבון של רחלי (עוסק פטור, אין מע״מ), ומוסיפים שורה לכל שורה כאן.':'ביש חשבונית: מסמך אחד ללקוח, ובו שורה לכל שורה כאן. ליד כל שורה בוחרים “לפני מע״מ”, מקלידים את המק״ט ומדביקים את הסכום.';""",
    """  $('muNote').textContent=RB?'עוסק פטור: בלי מע״מ. אפשר לשלוח ללקוח את סיכום ה־PDF, ובתוכנת החשבוניות שלכם להוציא מסמך אחד עם שורה לכל יום.':'אפשר לשלוח ללקוח את סיכום ה־PDF, ובתוכנת החשבוניות שלכם להוציא מסמך אחד עם שורה לכל יום (הסכומים לפני מע״מ).';""")
open(P, 'w', encoding='utf-8').write(s)
print('patch_act2 OK')

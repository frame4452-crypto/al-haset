# shared: turn the day-sheet tabs into an accordion (one section open at a time)
import re
def accordion(s, rep):
    m = re.search(r'    <div class="tabs" role="tablist" aria-label="חלקי היום">[\s\S]*?</div>\n', s)
    assert m, 'tabs not found'
    s = s[:m.start()] + s[m.end():]
    names = {'det': 'פרטים', 'money': 'מחירים', 'hours': 'שעות ונוספות', 'pay': 'תשלום והערות'}
    for k, v in names.items():
        old = f'    <div class="tp" data-tp="{k}"'
        assert s.count(old) == 1, k
        s = s.replace(old, f'    <button type="button" class="acc-h" data-acc="{k}" aria-expanded="false"><b>{v}</b><small data-sum="{k}"></small><i aria-hidden="true">‹</i></button>\n' + old)
    css = '''
#sheet .acc-h{display:flex;align-items:center;gap:8px;width:100%;border:0;border-radius:14px;background:#fff;padding:12px 14px;font:inherit;text-align:right;box-shadow:0 1px 3px rgba(15,23,42,.07);cursor:pointer}
#sheet .acc-h b{font-size:16px;color:var(--ink)}
#sheet .acc-h small{flex:1;min-width:0;font-size:13px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#sheet .acc-h i{font-style:normal;font-size:20px;color:var(--muted);transition:transform .15s}
#sheet .acc-h[aria-expanded="true"]{background:var(--accent);box-shadow:0 2px 8px rgba(15,23,42,.15)}
#sheet .acc-h[aria-expanded="true"] b,#sheet .acc-h[aria-expanded="true"] i,#sheet .acc-h[aria-expanded="true"] small{color:#fff}
#sheet .acc-h[aria-expanded="true"] i{transform:rotate(-90deg)}
#sheet .tp{padding:2px 2px 8px}
'''
    i = s.find('/* day sheet: tabs + compact */'); assert i > 0
    s = s[:i] + css + s[i:]
    old_js = '''function showTab(t){ $('sheet').querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.tab===t))); $('sheet').querySelectorAll('[data-tp]').forEach(p=>p.hidden=p.dataset.tp!==t); }
$('sheet').querySelector('.tabs').addEventListener('click',ev=>{ const b=ev.target.closest('[data-tab]'); if(b) showTab(b.dataset.tab); });'''
    assert s.count(old_js) == 1
    new_js = '''function showTab(t){ $('sheet').querySelectorAll('[data-acc]').forEach(b=>b.setAttribute('aria-expanded',String(b.dataset.acc===t))); $('sheet').querySelectorAll('[data-tp]').forEach(p=>p.hidden=p.dataset.tp!==t); updSum(); }
function updSum(){ const v=id=>{ const e=$(id); return e?String(e.value||'').trim():''; }, set=(k,t)=>{ const e=$('sheet').querySelector(`[data-sum="${k}"]`); if(e) e.textContent=t; };
  set('det',[v('fClient'),v('fProject')].filter(Boolean).join(' · '));
  set('money',[v('fRate')?'יומית ₪'+Number(v('fRate')).toLocaleString('he-IL'):'',$('payTotal')&&$('payTotal').textContent!=='—'?'סה״כ '+$('payTotal').textContent:''].filter(Boolean).join(' · '));
  set('hours',v('fStart')&&v('fEnd')?v('fStart')+'–'+v('fEnd'):v('fStart')?'מ-'+v('fStart'):'');
  const st=[$('fCanc')&&$('fCanc').checked?'בוטל':'',$('fPaid')&&$('fPaid').checked?'שולם':$('fInv')&&$('fInv').checked?'ממתין לתשלום':''].filter(Boolean).join(' · '); set('pay',st); }
$('sheet').addEventListener('click',ev=>{ const b=ev.target.closest('[data-acc]'); if(!b) return; showTab(b.getAttribute('aria-expanded')==='true'?'':b.dataset.acc); });
$('sheet').addEventListener('input',()=>setTimeout(updSum,0)); $('sheet').addEventListener('change',()=>setTimeout(updSum,0));'''
    s = s.replace(old_js, new_js)
    s = s.replace('#sheet .tabs{position:sticky', '#sheet .tabs-old{position:sticky')
    # open the day with every section closed, and make the closed page fit one screen
    for old in ["try{showTab('det')}catch(_){}", "try{ if(!switching) showTab('det'); }catch(_){}"]:
        s = s.replace(old, old.replace("showTab('det')", "showTab('')"))
    s = s.replace('#sheet .tp{padding:2px 2px 8px}', '''#sheet .tp{padding:2px 2px 8px}
#sheet .acc-h{padding:10px 14px}
#sheet h3{font-size:20px}
#sheet .when{margin-top:-6px;font-size:13px}
#sheet .paybar{padding:8px 16px}
#sheet .paybar b{font-size:22px}
#sheet .docs,#sheet .docrow{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#sheet .docs .btn,#sheet .docrow .btn{font-size:14px;padding:9px 6px}
#sheet .docs .grp-h{display:none}
#sheet .grab{display:none}
#sheet h3{font-size:18px}
#sheet .when{font-size:12.5px;margin-top:-8px}
#sheet .holtag{font-size:12px;padding:1px 8px;margin-top:-6px}
#sheet .jtabs{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;gap:6px}
#sheet .jtabs::-webkit-scrollbar{display:none}
#sheet .jtabs button{font-size:12.5px;padding:5px 10px;flex:none}
#sheet .bizseg{padding:3px}
#sheet .bizseg button{padding:6px 4px;font-size:13px}
#sheet .paybar{padding:6px 16px}
#sheet .paybar b{font-size:20px}
#sheet .acc-h{padding:8px 14px;border-radius:12px}
#sheet .acc-h b{font-size:15px}
#sheet .docs{display:flex!important;flex-direction:row!important;gap:6px;padding:0;background:transparent;box-shadow:none}
#sheet .docs .btn:not([hidden]){flex:1;font-size:12.5px;padding:7px 4px;line-height:1.2;min-width:0}
#sheet .actions .btn{padding:9px}''')
    return s

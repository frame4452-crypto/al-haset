# Replace the friends journal (template + script) with the owner's newer journal, made generic.
import sys
def swap(src):
    J = open('/home/claude/src/mine_journal.html', encoding='utf-8').read()
    a = src.find('<template id="jTpl"'); b = src.find('</script>', src.find('function startJournal')) + len('</script>')
    assert a > 0 and b > a
    def r(old, new, count=1):
        nonlocal J
        n = J.count(old)
        if n != count: sys.exit(f'journal_swap: expected {count} got {n}: {old[:90]!r}')
        J = J.replace(old, new)
    # personal → generic
    r("const PAY_BANK_DEF='בנק דיסקונט (11) · סניף 066 · חשבון 216900400',PAY_NAME_DEF='יעקב גרינשטיין';", "const PAY_BANK_DEF='',PAY_NAME_DEF='';")
    r("const isR=e=>!!(e&&e.biz==='r');", "const isR=e=>false;")
    r("function setBiz(b){ curBiz=b==='r'?'r':'me';", "function setBiz(b){ curBiz='me';")
    r('<div class="bizseg" role="group" aria-label="של איזה עסק העבודה">', '<div class="bizseg" role="group" aria-label="של איזה עסק העבודה" hidden style="display:none">')
    r('<div class="bizseg" id="muBiz" role="group" aria-label="של איזה עסק" hidden>', '<div class="bizseg" id="muBiz" role="group" aria-label="של איזה עסק" hidden style="display:none">')
    r('''<button type="button" class="add" data-jadd="split">⇄ פיצול ${curBiz==='r'?'לעסק שלי':'לעסק של רחלי'}</button>''', '')
    r('''        <button type="button" class="chip add" data-preset="1007">+ נקמייק</button>
        <button type="button" class="chip add" data-preset="1006">+ IFB</button>
''', '')
    i = J.find("const LOGO='"); j = J.find("';", i) + 2; J = J[:i] + "const LOGO=null;" + J[j:]
    i = J.find("const SKU_NAMES={"); j = J.find("};", i) + 2; J = J[:i] + "const SKU_NAMES={};" + J[j:]
    # PDF header: business name instead of the owner's logo; VAT by the user's business type
    r("const logo=await loadImg(LOGO); const lh=250, lw=logo.width*lh/logo.height; x.drawImage(logo,(W-lw)/2,60,lw,lh);\n  let y=380;",
      "const BN=String(window.__bizName||'').trim(); let y=BN?300:220; if(BN){ x.textAlign='center'; x.fillStyle=GOLD; x.font='700 64px \"Frank Ruhl Libre\", Georgia, serif'; x.fillText(BN,W/2,170); }")
    r("const logo=await loadImg(LOGO); const lh=220, lw=logo.width*lh/logo.height; x.drawImage(logo,(W-lw)/2,50,lw,lh);\n  let y=340;",
      "const BN=String(window.__bizName||'').trim(); let y=BN?280:200; if(BN){ x.textAlign='center'; x.fillStyle=GOLD; x.font='700 60px \"Frank Ruhl Libre\", Georgia, serif'; x.fillText(BN,W/2,160); }")
    for old in ["RB=M.biz==='r'", "RB=MU.biz==='r'"]: r(old, "RB=!!window.__exempt")
    r("RB=isR(e)", "RB=!!window.__exempt", 2)
    # Yesh Invoice is the owner's tool: hide its parts
    r('<div class="field"><span>שורות ליש חשבונית · שורה לכל יום</span>', '<div class="field" hidden style="display:none"><span>שורות ליש חשבונית · שורה לכל יום</span>')
    r('''    <a class="btn" href="https://user.yeshinvoice.co.il" target="_blank" rel="noopener" style="text-align:center;text-decoration:none">פתיחת יש חשבונית</a>
''', '')
    # tasks are not part of this app
    r("function setView(v){ view=v;", "function setView(v){ v='work'; view=v;")
    r("  db.doc('settings/recurring').onSnapshot(", "  if(false)db.doc('settings/recurring').onSnapshot(")
    r("  db.collection('taskyears').onSnapshot(", "  if(false)db.collection('taskyears').onSnapshot(")
    # the business screen reads the journal through window.__J
    r("JCLAUDE&&JCLAUDE.expose&&JCLAUDE.expose({ get days(){return days;},", "(o=>{ window.__J=o; })({ HEB_MONTHS, WD, get days(){return days;},")
    r('<button type="button" class="btn" id="billBtn">דרישת תשלום ליש חשבונית</button>', '<button type="button" class="btn" id="billBtn" hidden style="display:none">דרישת תשלום</button>')
    src = src[:a] + J + src[b:]
    # let the journal tell the business screen it changed
    old = "const JC={use:async n=>{const v=n==='db'?await userDb():await claude.use(n);if(n!=='db'||!v)return v;return {doc:p=>v.doc(fix(p)),collection:p=>v.collection(fix(p))}}};"
    assert src.count(old) == 1, 'JC not found'
    src = src.replace(old, old[:-2] + ",changed:()=>{ try{ window.__onJ&&window.__onJ(); }catch(_){} }};")
    return src

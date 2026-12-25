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
open(P, 'w', encoding='utf-8').write(s)
print('patch_mesira2 OK')

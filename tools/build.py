import re,sys
src=open('src/friends.html',encoding='utf-8').read()
import sys as _s; _s.path.insert(0,'/home/claude')
from journal_swap import swap
src=swap(src)
rep={'#2F5BEA':'#E8542F','#EEF2FF':'#FFF0EA','#0E7490':'#C8234E','#E0F2F1':'#FCE7EC','#D3EDF3':'#FCE7EC','#5CC4D9':'#FF8A6B','#163A44':'#3D1F18'}
src=src.replace('if(!S.categories.length)html+=setupCard();','if(!S.categories.length&&typeof setupCard==="function")html+=setupCard();')
for a,b in rep.items(): src=re.sub(re.escape(a),b,src,flags=re.I)
head='''<meta name="theme-color" content="#E8542F">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icons/icon-192.png">
<link rel="apple-touch-icon" href="icons/icon-192.png">
<script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js"></script>
<script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js"></script>
<script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-compat.js"></script>
<script src="fb-shim.js"></script>
<style>
#loginScreen{position:fixed;inset:0;z-index:9999;background:linear-gradient(160deg,#F7941D 0%,#EE5A3C 55%,#C8234E 100%);display:flex;align-items:center;justify-content:center;padding:24px;font-family:'Rubik','Assistant',system-ui,sans-serif;direction:rtl}
#loginScreen .lg-card{background:#fff;border-radius:24px;padding:32px 24px;max-width:380px;width:100%;text-align:center;box-shadow:0 12px 40px rgba(0,0,0,.18)}
#loginScreen img{width:88px;height:88px;border-radius:22px}
#loginScreen h1{margin:14px 0 4px;font-size:28px;color:#1b1b1b}
#loginScreen p{margin:0 0 22px;color:#555;font-size:16px;line-height:1.5}
#loginScreen button{display:inline-flex;align-items:center;gap:10px;border:1px solid #ddd;background:#fff;border-radius:999px;padding:12px 22px;font:inherit;font-size:17px;font-weight:600;color:#222;cursor:pointer}
#loginScreen .lg-note{margin-top:18px;font-size:13px;color:#888}
#loginMsg{margin-top:12px;color:#C8234E;font-size:14px;min-height:1em}
</style>
'''
src=src.replace('</head>',head+'</head>',1)
src=re.sub(r'<title>[^<]*</title>','<title>על הסט</title>',src,count=1)
login='''<div id="loginScreen" hidden><div class="lg-card">
<img src="icons/icon-192.png" alt="">
<h1>על הסט</h1>
<p>יומן עבודה ותשלומים לאנשי הפקות</p>
<button type="button" onclick="alHasetSignIn()"><svg width="20" height="20" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg>כניסה עם חשבון גוגל</button>
<div id="loginMsg"></div>
<div class="lg-note">הנתונים שלך פרטיים. רק אתה רואה אותם.</div>
</div></div>
'''
src=re.sub(r'(<body[^>]*>)',lambda m:m.group(1)+login,src,count=1)
open('al-haset-repo/index.html','w',encoding='utf-8').write(src)
print(len(src))
s=open('al-haset-repo/index.html',encoding='utf-8').read()
if 'serviceWorker.register' not in s:
  s=s.replace('</body>','<script>if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}));</script>\n</body>',1)
open('al-haset-repo/index.html','w',encoding='utf-8').write(s)

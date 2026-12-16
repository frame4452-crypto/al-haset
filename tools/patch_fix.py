# small fixes after the three stages
import sys
P = '/home/claude/al-haset-repo/index.html'
s = open(P, encoding='utf-8').read()
def rep(old, new, count=1):
    global s
    n = s.count(old)
    if n != count: sys.exit(f'expected {count} got {n}: {old[:90]!r}')
    s = s.replace(old, new)

# calendar: when a day's content does not fit its cell (large system font, short screen),
# give room to the client name and the amount step by step instead of cutting them
rep("""  $('grid').innerHTML=html;
""", """  $('grid').innerHTML=html;
  requestAnimationFrame(squeezeCells);
""")
rep("""function render(){
  $('modeHeb').setAttribute""", """function squeezeCells(){
  const over=c=>c.scrollHeight>c.clientHeight+1;
  for(const c of $('grid').querySelectorAll('.cell[data-k]')){
    c.classList.remove('sq1','sq2','sq3'); if(!c.querySelector('.job,.amt')) continue;
    for(const k of ['sq1','sq2','sq3']){ if(!over(c)) break; c.classList.add(k); }
  }
}
window.__jSq=squeezeCells;
function render(){
  $('modeHeb').setAttribute""")
rep(""":host([data-tight]) .cell:has(.job) .hol{display:none}""", """:host([data-tight]) .cell:has(.job) .hol{display:none}
.cell .job,.cell .amt,.cell .more{flex-shrink:0}
.cell.sq1 .hol{display:none}
.cell.sq2 .other{display:none}.cell.sq2 .job{font-size:10px;letter-spacing:-.3px;padding:1px 2px;line-height:1.1}.cell.sq2 .main{line-height:1}
.cell.sq3 .job{-webkit-line-clamp:1}.cell.sq3 .job.one:nth-of-type(n+2){display:none}""")
rep("""host.style.setProperty('--cellH',ch+'px'); if(ch<70) host.setAttribute('data-tight',''); else host.removeAttribute('data-tight'); };""",
    """host.style.setProperty('--cellH',ch+'px'); if(ch<70) host.setAttribute('data-tight',''); else host.removeAttribute('data-tight'); try{ window.__jSq&&window.__jSq(); }catch(e){} };""")
open(P, 'w', encoding='utf-8').write(s)
print('patch_fix OK')

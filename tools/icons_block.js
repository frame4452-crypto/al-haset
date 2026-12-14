const ICONS={
 cart:'<path d="M3 4h2l2.4 10.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.1L21 8H6.2"/><circle cx="9" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/>',
 home:'<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
 bolt:'<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
 city:'<path d="M3 21h18"/><path d="M5 21V5l7-2v18"/><path d="M12 9h7v12"/><path d="M8 8h1M8 12h1M8 16h1M15 13h1M15 17h1"/>',
 bus:'<rect x="5" y="3" width="14" height="15" rx="2"/><path d="M5 11h14M8 21v-3M16 21v-3"/><circle cx="8.5" cy="14.5" r=".8"/><circle cx="15.5" cy="14.5" r=".8"/>',
 school:'<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2.2 9 2.2 12 0v-5"/>',
 heart:'<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
 shirt:'<path d="M8 3L3 6l2 4 3-1v12h8V9l3 1 2-4-5-3c-1 2-2.4 3-4 3S9 5 8 3z"/>',
 candles:'<path d="M5 21h14"/><rect x="7.5" y="10" width="3" height="11"/><rect x="13.5" y="10" width="3" height="11"/><path d="M9 7.5c-1-1 0-3 0-3s1 2 0 3zM15 7.5c-1-1 0-3 0-3s1 2 0 3z"/>',
 box:'<rect x="5" y="8" width="14" height="13" rx="2"/><path d="M10 12h4"/><circle cx="12" cy="4.5" r="2"/>',
 phone:'<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18h2"/>',
 shield:'<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
 wrench:'<path d="M15 4a5 5 0 0 0-4.6 6.9L4 17.3V20h2.7l6.4-6.4A5 5 0 0 0 20 9l-3 1-2-2 1-3z"/>',
 dots:'<circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/>',
 wallet:'<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18M16 14.5h2"/>',
 briefcase:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2M3 12h18"/>',
 baby:'<circle cx="12" cy="12" r="8.5"/><path d="M9 14c1.5 1.5 4.5 1.5 6 0"/><circle cx="9.5" cy="10" r=".7"/><circle cx="14.5" cy="10" r=".7"/>',
 gift:'<rect x="4" y="10" width="16" height="10"/><path d="M3 7h18v3H3zM12 7v13M12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0"/>',
 camera:'<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
 food:'<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 2-2 6 0 8v10"/>',
 drop:'<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
 flame:'<path d="M12 21a6 6 0 0 0 6-6c0-4-3-6-4-10-2 2-3 4-3 6-1-1-2-2-2-3-2 2-3 4-3 7a6 6 0 0 0 6 6z"/>',
 scissors:'<circle cx="6" cy="7" r="2.5"/><circle cx="6" cy="17" r="2.5"/><path d="M8 8.5L20 17M8 15.5L20 7"/>',
 star:'<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
 users:'<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 14.5c3 0 6 1.8 6 5"/>',
 user:'<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.9 3.1-7 7-7s7 3.1 7 7"/>',
 bank:'<path d="M3 9l9-5 9 5z"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
 palette:'<path d="M12 3a9 9 0 0 0 0 18c1.2 0 2-.8 2-2 0-1.2-1-1.5-1-2.5s.8-1.5 2-1.5h2a4 4 0 0 0 4-4c0-4.4-4-8-9-8z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>',
 plane:'<path d="M10 14l-7-3 1.5-1.5 7.5 1 4.5-5c1-1 2.5-1 3 0s0 2-1 3l-5 4.5 1 7.5L13 22z"/>'
};
function iconSvg(key,size){const p=ICONS[key];if(!p)return '';return '<svg viewBox="0 0 24 24" width="'+(size||24)+'" height="'+(size||24)+'" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>'}
const catCol=c=>{if(!c)return '#768494';const p=c.parent&&cat(c.parent);return c.color||(p&&p.color)||'#768494'};
const catIcon=c=>{if(!c)return '';const p=c.parent&&cat(c.parent);return c.icon||(p&&p.icon)||''};
function catDot(c,size){
  const col=catCol(c);const sz=size||40;const ic=catIcon(c);
  const inner=ic&&ICONS[ic]?iconSvg(ic,Math.round(sz*.55)):esc(initial(c?c.name:'?'));
  return '<span class="dot" style="background:'+esc(col)+';width:'+sz+'px;height:'+sz+'px;font-size:'+Math.round(sz*.42)+'px">'+inner+'</span>';
}

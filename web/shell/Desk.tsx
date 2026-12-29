import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Avatar, Icon, openMenu } from '@rt/kit';
import { useMe, useOnline, useSetting, getSetting, formatTime, formatDay } from '@rt/sdk';
import { flushEverywhere, idleFor, request, live, touched } from '../sdk/core';
import { comboOf } from '../sdk/desk';
import * as D from './state';
import { Window } from './Window';
import { Services, toast } from './Services';
import { Find } from './Find';
import { Bell, Calendar as DayPanel, UserPanel, AllApps, Shortcuts } from './Panels';
import { Slats, useClock } from './Lid';
import { useLook } from './look';
import { startTracking } from './track';
import { Tour } from './Tour';
import { startTalk } from './talk';

startTracking();
let leaving = false;
export async function lockDesk(setLid: (s: any) => void) { if (leaving) return; leaving = true; setLid('falling'); await flushEverywhere(); await Promise.all([request('POST', '/api/auth/lock', {}).catch(() => {}), new Promise((r) => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? 50 : 620))]); location.replace('/'); }
export async function signOut() { if (leaving) return; leaving = true; await flushEverywhere(); await request('POST', '/api/auth/logout', {}).catch(() => {}); location.replace('/'); }

export function Desk({ roll, fresh }: { roll?: boolean; fresh?: boolean }) {
  useLook(); const d = D.useDesk(); const me = useMe(); const online = useOnline(); const [lid, setLid] = useState<'down' | 'up' | 'falling' | 'rising'>(roll ? 'down' : 'up'); const [panel, setPanel] = useState<string | null>(null); const [box, setBox] = useState({ w: 0, h: 0 }); const surf = useRef<HTMLDivElement>(null); const seen = useRef(new Set<string>());
  const [lockAfter] = useSetting('desk.lockAfter', 0); const [toured, setToured] = useSetting('desk.toured', false);
  const lock = useCallback(() => { setPanel(null); lockDesk(setLid); }, []);
  useEffect(() => { if (roll) { const a = requestAnimationFrame(() => requestAnimationFrame(() => setLid('rising'))); const t = setTimeout(() => setLid('up'), 760); return () => { cancelAnimationFrame(a); clearTimeout(t); }; } }, []);
  useLayoutEffect(() => { const m = () => { const r = surf.current!.getBoundingClientRect(); D.surface.w = r.width; D.surface.h = r.height; D.surface.narrow = window.innerWidth < 700; setBox({ w: r.width, h: r.height }); }; m(); const o = new ResizeObserver(m); o.observe(surf.current!); return () => o.disconnect(); }, []);
  // Put the desk down by itself after a while without a touch.
  useEffect(() => { const ev = ['pointerdown', 'pointermove', 'keydown', 'wheel']; ev.forEach((e) => window.addEventListener(e, touched, { passive: true, capture: true })); const t = lockAfter ? setInterval(() => { if (idleFor() > lockAfter * 60000) lock(); }, 5000) : 0; return () => { ev.forEach((e) => window.removeEventListener(e, touched, { capture: true } as any)); clearInterval(t); }; }, [lockAfter]);
  const f = D.focused(d); const mine = d.wins.filter((w) => w.drawer === d.current); const order = [...d.wins].sort((a, b) => a.z - b.z).map((w) => w.id);
  useEffect(() => { document.title = f ? `${f.title} – Rolltop` : 'Rolltop'; }, [f?.title, f?.id]);
  useEffect(() => { const h = (e: KeyboardEvent) => {
    if (document.querySelector('.rt-veil')) return; const c = comboOf(e); const cur = D.focused(); const put = (p: any) => { if (cur) { D.patch(cur.id, p); e.preventDefault(); } };
    if (c === 'mod+k') { e.preventDefault(); setPanel((p) => (p === 'find' ? null : 'find')); }
    else if (c === 'mod+shift+l' || c === 'mod+alt+l') { e.preventDefault(); lock(); }
    else if (/^alt\+[1-9]$/.test(c) || (e.altKey && !e.ctrlKey && !e.metaKey && /^Digit[1-9]$/.test(e.code))) { const x = D.get().drawers[Number(e.code.slice(5)) - 1]; if (x) { e.preventDefault(); D.goDrawer(x.id); } }
    else if (c === 'mod+alt+arrowleft') put({ place: 'left' }); else if (c === 'mod+alt+arrowright') put({ place: 'right' }); else if (c === 'mod+alt+arrowup') put({ place: cur?.place === 'full' ? 'free' : 'full' }); else if (c === 'mod+alt+arrowdown') put({ tucked: true });
    else if (c === 'mod+alt+w' && cur) { e.preventDefault(); D.close(cur.id); }
    else if (c === 'alt+`' || c === 'alt+q' || (e.altKey && e.code === 'Backquote')) { const l = D.get().wins.filter((w) => w.drawer === D.get().current && !w.tucked).sort((a, b) => a.z - b.z); if (l.length > 1) { e.preventDefault(); D.focus(l[0].id); } }
    else if (c === 'mod+alt+v' && D.appById.has('carbon')) { e.preventDefault(); D.open('carbon', { quick: true, at: Date.now() }); }
    else if (c === 'mod+/' ) { e.preventDefault(); setPanel((p) => (p === 'keys' ? null : 'keys')); }
  }; window.addEventListener('keydown', h, true); return () => window.removeEventListener('keydown', h, true); }, []);
  useEffect(startTalk, []); useEffect(() => live.on('desk.open', (m) => D.open(m.app, m.args)), []); useEffect(() => live.on('desk.lock', lock), []); // Settings asks for the lid this way
  for (const w of mine) if (!w.tucked) seen.current.add(w.id); // windows of other drawers start when their drawer is first opened
  const narrow = box.w > 0 && D.surface.narrow; const show = narrow && f ? [f.id] : mine.filter((w) => !w.tucked).map((w) => w.id);
  return <div className={`rt-desk${narrow ? ' is-narrow' : ''}`} data-finish>
    <Hutch panel={panel} setPanel={setPanel} lock={lock} narrow={narrow} width={box.w} />
    {!online && <div className="rt-offline" role="status"><Icon name="cloud-off" size={16} /> The desk cannot be reached. Your changes are kept here and saved when it is back.</div>}
    <div className="rt-surface" ref={surf} onContextMenu={(e) => { if (e.target !== e.currentTarget && !(e.target as HTMLElement).closest('.rt-blotter')) return; e.preventDefault(); openMenu(e, [{ label: 'Open an app', icon: 'pigeonhole', run: () => setPanel('apps') }, { label: 'Find anything', icon: 'search', keys: 'mod+k', run: () => setPanel('find') }, '-', { label: 'New drawer', icon: 'drawer', run: () => D.addDrawer() }, { label: 'Tuck all windows away', icon: 'tuck', disabled: !mine.some((w) => !w.tucked), run: () => D.set({ wins: D.get().wins.map((w) => (w.drawer === D.get().current ? { ...w, tucked: true } : w)) }) }, '-', { label: 'Change how the desk looks', icon: 'palette', run: () => D.open('settings', { page: 'look' }) }, { label: 'Pull down the lid', icon: 'lid', run: lock }] as any); }}>
      <div className="rt-blotter"><i /><i /><i /><i />{!mine.some((w) => !w.tucked) && box.w > 0 && <EmptyDesk name={me.displayName} onApps={() => setPanel('apps')} onFind={() => setPanel('find')} />}</div>
      {box.w > 0 && d.wins.filter((w) => seen.current.has(w.id)).map((w) => <Window key={w.id} w={w} focused={f?.id === w.id && !['find', 'apps'].includes(panel || '')} visible={show.includes(w.id)} order={10 + order.indexOf(w.id) * 2} />)}
    </div>
    <Drawers narrow={narrow} />
    {panel === 'find' && <Find close={() => setPanel(null)} lock={lock} />}
    {panel === 'apps' && <AllApps close={() => setPanel(null)} />}
    {panel === 'bell' && <Bell close={() => setPanel(null)} />}
    {panel === 'day' && <DayPanel close={() => setPanel(null)} />}
    {panel === 'user' && <UserPanel close={() => setPanel(null)} lock={lock} keys={() => setPanel('keys')} tour={() => { setPanel(null); setToured(false); }} />}
    {panel === 'keys' && <Shortcuts close={() => setPanel(null)} />}
    {!toured && lid === 'up' && <Tour done={() => setToured(true)} setPanel={setPanel} narrow={narrow} />}
    <Services />
    {lid !== 'up' && <Slats state={lid} />}
  </div>;
}
function EmptyDesk({ name, onApps, onFind }: any) { const now = useClock(); const h = now.getHours(); return <div className="rt-empty-desk"><h1>{h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'}, {name}</h1><p>Your desk is clear. Take something from a pigeonhole, or find it by name.</p><div><button type="button" onClick={onApps}>All apps</button><button type="button" onClick={onFind}>Find anything</button></div></div>; }

function Hutch({ panel, setPanel, lock, narrow, width }: { panel: string | null; setPanel: (p: any) => void; lock: () => void; narrow: boolean; width: number }) {
  const d = D.useDesk(); const badges = D.useBadges(); const now = useClock(); const me = useMe(); const [pinList] = useSetting<string[]>('desk.pins', D.DEFAULT_PINS); const [unread, setUnread] = useState(0); const [drag, setDrag] = useState<string | null>(null);
  useEffect(() => { const go = () => request('GET', '/api/notices').then((r) => setUnread(r.notices.filter((x: any) => !x.readAt).length)).catch(() => {}); go(); const a = live.on('notice', (m) => { go(); if (!m.silent && !getSetting('desk.quiet', false)) toast(m.notice.body ? `${m.notice.title}: ${m.notice.body}`.slice(0, 160) : m.notice.title, m.notice.app ? { action: { label: 'Open', run: () => { D.open(m.notice.app, m.notice.args || {}); request('POST', '/api/notices/read', { ids: [m.notice.id] }).catch(() => {}); } } } : {}); }); const b = live.on('notices', go); const c = live.on('resync', go); return () => { a(); b(); c(); }; }, []);
  const openIds = [...new Set(d.wins.map((w) => w.app))]; const pins = pinList.filter((a) => D.appById.has(a)); const list = [...pins, ...openIds.filter((a) => !pins.includes(a) && D.appById.has(a))]; const room = Math.max(1, Math.floor((width - (narrow ? 200 : 430)) / 73)); const f = D.focused(d);
  const shown = narrow ? [] : list.slice(0, room); const hidden = list.length - shown.length; const t = (p: string) => () => setPanel(panel === p ? null : p);
  const press = (id: string) => { const wins = d.wins.filter((w) => w.app === id).sort((a, b) => b.z - a.z); setPanel(null); if (!wins.length) { D.open(id); return; } const cur = f?.app === id ? f : null; if (cur) { if (wins.length > 1) D.focus(wins[wins.length - 1].id); else D.tuck(cur.id); } else D.focus((wins.find((w) => w.drawer === d.current) || wins[0]).id); };
  const menu = (id: string) => (e: any) => { e.preventDefault(); const m = D.appById.get(id)!; const wins = d.wins.filter((w) => w.app === id); const pinned = pinList.includes(id); openMenu(e, [...wins.map((w) => ({ label: w.title, icon: m.icon, checked: f?.id === w.id, run: () => D.focus(w.id) })), ...(wins.length ? ['-'] : []), ...(m.creates ? [{ label: m.creates.label, icon: 'plus', run: () => D.open(id, m.creates!.args) }] : []), { label: m.single && wins.length ? `Show ${m.name}` : `Open ${m.name}`, run: () => D.open(id) }, '-', { label: pinned ? 'Remove from the pigeonholes' : 'Keep in the pigeonholes', icon: 'pin', run: () => D.setPins(pinned ? pinList.filter((x) => x !== id) : [...pinList, id]) }, ...(wins.length ? [{ label: wins.length > 1 ? `Close ${wins.length} windows` : 'Close', icon: 'close', run: () => { D.closeAll(wins); } }] : [])] as any); };
  return <header className="rt-hutch">
    <button type="button" className="rt-lidbar" onClick={lock} aria-label="Pull down the lid" title="Pull down the lid (Ctrl+Shift+L)"><Icon name="lid" size={22} /></button>
    {narrow ? <div className="rt-hutch-title">{f ? <><button type="button" className="rt-hutch-back" aria-label="Tuck this window away" onClick={() => D.tuck(f.id)}><Icon name="chevron-left" /></button><span>{f.title}</span></> : <span>Rolltop</span>}</div>
      : <nav className="rt-holes" aria-label="Pigeonholes">{shown.map((id) => { const m = D.appById.get(id)!; const wins = d.wins.filter((w) => w.app === id); const tucked = wins.filter((w) => w.tucked).length; return <button type="button" key={id} data-app={id} draggable={pins.includes(id)} onDragStart={(e) => { setDrag(id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-hole', id); }} onDragEnd={() => setDrag(null)} onDragOver={(e) => { if (drag) e.preventDefault(); }} onDrop={(e) => { if (!drag || drag === id) return; e.preventDefault(); const l = pinList.filter((x) => x !== drag); const at = l.indexOf(id); l.splice(at < 0 ? l.length : at + (pinList.indexOf(drag) < pinList.indexOf(id) ? 1 : 0), 0, drag); D.setPins(l); setDrag(null); }} className={`rt-hole${wins.length ? ' has-paper' : ''}${tucked ? ' has-tucked' : ''}${f?.app === id ? ' is-front' : ''}`} style={{ '--tone': `var(--tone-${m.tone})` } as any} onClick={() => press(id)} onContextMenu={menu(id)} aria-label={`${m.name}${wins.length ? `, ${wins.length} open` : ''}${badges[id] ? `, ${badges[id]} new` : ''}`} title={m.blurb}><Icon name={m.icon as any} size={24} /><span>{m.name}</span>{badges[id] > 0 && <b className="rt-count">{badges[id] > 99 ? '99+' : badges[id]}</b>}</button>; })}
        <button type="button" className={`rt-hole rt-hole-all${panel === 'apps' ? ' is-front' : ''}`} onClick={t('apps')} aria-expanded={panel === 'apps'} title="Every app on this desk"><Icon name="pigeonhole" size={24} /><span>{hidden > 0 ? `${hidden} more` : 'All apps'}</span></button></nav>}
    <div className="rt-hutch-right">
      {narrow && <button type="button" className="rt-tool" aria-label="All apps" onClick={t('apps')}><Icon name="pigeonhole" /></button>}
      <button type="button" className="rt-findbar" onClick={t('find')} aria-label="Find anything" title="Find anything (Ctrl+K)"><Icon name="search" size={18} />{!narrow && <span>Find</span>}</button>
      <button type="button" className="rt-tool" onClick={t('bell')} aria-label={unread ? `Notices, ${unread} unread` : 'Notices'} aria-expanded={panel === 'bell'} title="Notices"><Icon name="bell" />{unread > 0 && <b className="rt-count">{unread > 99 ? '99+' : unread}</b>}</button>
      {!narrow && <button type="button" className="rt-clock" onClick={t('day')} aria-expanded={panel === 'day'} title="Today"><b>{formatTime(now)}</b><span>{formatDay(now)}</span></button>}
      <button type="button" className="rt-tool" onClick={t('user')} aria-label={`${me.displayName}: account and desk`} aria-expanded={panel === 'user'}><Avatar user={me} size={28} /></button>
    </div>
  </header>;
}
function Drawers({ narrow }: { narrow: boolean }) {
  const d = D.useDesk(); const [edit, setEdit] = useState<string | null>(null); const [drag, setDrag] = useState<string | null>(null);
  const menu = (id: string) => (e: any) => { e.preventDefault(); const x = d.drawers.find((y) => y.id === id)!; const i = d.drawers.indexOf(x); openMenu(e, [{ label: 'Rename', icon: 'edit', run: () => setEdit(id) }, { label: 'Move left', disabled: !i, run: () => D.moveDrawer(id, i - 1) }, { label: 'Move right', disabled: i === d.drawers.length - 1, run: () => D.moveDrawer(id, i + 1) }, '-', { label: 'Close its windows', disabled: !d.wins.some((w) => w.drawer === id), run: () => { D.closeAll(d.wins.filter((w) => w.drawer === id)); } }, { label: 'Remove this drawer', icon: 'trash', disabled: d.drawers.length < 2, run: () => { const n = d.wins.filter((w) => w.drawer === id).length; D.removeDrawer(id); toast(n ? `Removed “${x.name}”. Its windows are in another drawer now.` : `Removed “${x.name}”.`); } }] as any); };
  if (narrow && d.drawers.length < 2) return null;
  return <footer className="rt-drawers" role="tablist" aria-label="Drawers">{d.drawers.map((x, i) => { const n = d.wins.filter((w) => w.drawer === x.id).length; return edit === x.id ? <form key={x.id} className="rt-drawer is-open" onSubmit={(e) => { e.preventDefault(); (e.currentTarget.querySelector('input') as HTMLInputElement).blur(); }}><input autoFocus defaultValue={x.name} aria-label="Name of the drawer" maxLength={40} onFocus={(e) => e.target.select()} onBlur={(e) => { D.renameDrawer(x.id, e.target.value); setEdit(null); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEdit(null); } }} /></form> : <button type="button" role="tab" key={x.id} data-drawer={x.id} aria-selected={x.id === d.current} className={`rt-drawer${x.id === d.current ? ' is-open' : ''}`} draggable onDragStart={(e) => { setDrag(x.id); e.dataTransfer.setData('text/x-drawer', x.id); }} onDragOver={(e) => { if (drag) e.preventDefault(); }} onDrop={(e) => { if (drag && drag !== x.id) { e.preventDefault(); D.moveDrawer(drag, i); } setDrag(null); }} onClick={() => D.goDrawer(x.id)} onDoubleClick={() => setEdit(x.id)} onContextMenu={menu(x.id)} title={`${x.name} (Alt+${i + 1}). Double-click to rename.`}><span className="rt-label">{x.name}</span>{n > 0 && <small>{n}</small>}</button>; })}<button type="button" className="rt-drawer rt-drawer-add" onClick={() => { const n = D.addDrawer(); setEdit(n.id); }} aria-label="Add a drawer" title="Add a drawer"><Icon name="plus" size={16} /></button></footer>;
}

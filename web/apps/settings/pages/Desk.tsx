// Pigeonholes, drawers, notices, default apps.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, EmptyState, Icon, IconButton, SearchField, Select, Toggle, cx, openMenu } from '@rt/kit';
import { api, os, plural, useSetting, type Manifest } from '@rt/sdk';
import * as D from '@rt/shell/state';
import { Group, Row } from '../parts';

const byName = (a: Manifest, b: Manifest) => a.name.localeCompare(b.name);
const Chip = ({ app, size = 18 }: { app: Manifest; size?: number }) => <span className="set-chip" style={{ '--tone': `var(--tone-${app.tone})`, '--on-tone': `var(--on-tone-${app.tone})` } as any}><Icon name={app.icon as any} size={size} /></span>;

/** A list whose rows can be dragged by their handle or moved with the arrow keys on it. */
function Sortable<T>({ items, id, render, onMove, label, name }: { items: T[]; id: (t: T) => string; name: (t: T) => string; render: (t: T, i: number) => any; onMove: (id: string, to: number) => void; label: string }) {
  const box = useRef<HTMLUListElement>(null); const [drag, setDrag] = useState<{ id: string; to: number } | null>(null); const [said, say] = useState('');
  const start = (e: React.PointerEvent, key: string) => {
    if (e.button !== 0) return; e.preventDefault(); (e.currentTarget as HTMLElement).focus(); const h = e.currentTarget as HTMLElement; h.setPointerCapture(e.pointerId); const from = items.findIndex((x) => id(x) === key); let to = from; setDrag({ id: key, to });
    const move = (v: PointerEvent) => { const rows = [...box.current!.children] as HTMLElement[]; const y = v.clientY; to = rows.findIndex((r) => { const b = r.getBoundingClientRect(); return y < b.top + b.height / 2; }); if (to < 0) to = rows.length; if (to > from) to--; setDrag({ id: key, to }); const sc = box.current!.closest('.set-page')!; const b = sc.getBoundingClientRect(); if (y > b.bottom - 30) sc.scrollTop += 8; else if (y < b.top + 30) sc.scrollTop -= 8; };
    const up = () => { h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', off); setDrag(null); if (to !== from) onMove(key, to); }; const off = () => { to = from; up(); };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', off);
  };
  const keys = (e: React.KeyboardEvent, t: T, i: number) => { const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : -1; if (to < 0 || to >= items.length) return; e.preventDefault(); onMove(id(t), to); say(`${name(t)} is now number ${to + 1}`); const k = id(t); requestAnimationFrame(() => (box.current?.querySelector(`[data-key="${CSS.escape(k)}"] .set-handle`) as HTMLElement)?.focus()); };
  const from = drag ? items.findIndex((x) => id(x) === drag.id) : -1;
  return <><ul className="set-sort" ref={box} aria-label={label}>{items.map((t, i) => { const line = drag && drag.to !== from && (drag.to > from ? i === drag.to : i === drag.to) ? (drag.to > from ? 'is-after' : 'is-before') : ''; return <li key={id(t)} data-key={id(t)} className={cx(drag?.id === id(t) && 'is-lifted', line)}><button type="button" className="set-handle" aria-label={`Move ${name(t)}: drag, or press the up and down arrows`} title="Drag, or press the up and down arrows" onPointerDown={(e) => start(e, id(t))} onKeyDown={(e) => keys(e, t, i)}><Icon name="drag" size={18} /></button>{render(t, i)}</li>; })}</ul><span className="set-said" role="status">{said}</span></>;
}

export function Holes() {
  const [pins, setPins] = useSetting<string[]>('desk.pins', D.DEFAULT_PINS); const all = useMemo(() => D.allApps().slice().sort(byName), []); const [q, setQ] = useState('');
  const kept = pins.map((p) => D.appById.get(p)).filter(Boolean) as Manifest[]; const rest = all.filter((a) => !pins.includes(a.id) && (!q || `${a.name} ${a.blurb}`.toLowerCase().includes(q.toLowerCase())));
  const put = (list: string[]) => setPins([...list, ...pins.filter((p) => !D.appById.has(p))]); const ids = kept.map((k) => k.id);
  const remove = (a: Manifest) => { const was = pins; put(ids.filter((x) => x !== a.id)); os.toast(`${a.name} is out of the pigeonholes. It is still under All apps.`, { action: { label: 'Undo', run: () => setPins(was) } }); };
  const back = () => { const was = pins; setPins(D.DEFAULT_PINS); os.toast('The first set of apps is back.', { action: { label: 'Undo', run: () => setPins(was) } }); };
  return <>
    <Group id="pins" title="Within reach" tools={<Button size="s" variant="quiet" icon="undo" disabled={JSON.stringify(pins) === JSON.stringify(D.DEFAULT_PINS)} onClick={back}>First set</Button>}>
      <p className="set-note">These stand along the back of the desk in this order. What does not fit there is one click away under All apps.</p>
      {kept.length ? <Sortable label="Apps in the pigeonholes" items={kept} id={(a) => a.id} name={(a) => a.name} onMove={(id, to) => { const l = ids.filter((x) => x !== id); l.splice(to, 0, id); put(l); }} render={(a) => <><Chip app={a} /><span className="set-sort-text"><b>{a.name}</b><small>{a.blurb}</small></span><IconButton icon="close" size="s" label={`Take ${a.name} out`} onClick={() => remove(a)} /></>} /> : <p className="set-none">Nothing here. Add apps from the list below.</p>}
    </Group>
    <Group title="All other apps" tools={<SearchField value={q} onChange={setQ} placeholder="Filter apps" className="set-filter" />}>
      <ul className="set-plain">{rest.map((a) => <li key={a.id}><Chip app={a} /><span className="set-sort-text"><b>{a.name}</b><small>{a.blurb}</small></span><Button size="s" icon="plus" aria-label={`Keep ${a.name} within reach`} onClick={() => put([...ids, a.id])}>Keep</Button></li>)}</ul>
      {!rest.length && <p className="set-none">{q ? `No other app matches “${q}”.` : 'Every app is within reach already.'}</p>}
    </Group>
  </>;
}

export function Drawers() {
  const d = D.useDesk(); const [fresh, setFresh] = useState<string | null>(null);
  const remove = (x: D.Drawer) => { const at = d.drawers.indexOf(x); const own = d.wins.filter((w) => w.drawer === x.id).map((w) => w.id); D.removeDrawer(x.id); os.toast(own.length ? `“${x.name}” is gone. ${own.length === 1 ? 'Its window is' : `Its ${own.length} windows are`} in another drawer now.` : `“${x.name}” is gone.`, { action: { label: 'Undo', run: () => { const s = D.get(); const l = [...s.drawers]; l.splice(at, 0, x); D.set({ drawers: l, wins: s.wins.map((w) => (own.includes(w.id) ? { ...w, drawer: x.id } : w)) }); } } }); };
  return <Group id="drawers" title="Your drawers" tools={<Button size="s" icon="plus" onClick={() => { const cur = D.get().current; const n = D.addDrawer(); D.goDrawer(cur); setFresh(n.id); }}>Add a drawer</Button>}>
    <p className="set-note">Each drawer keeps its own windows. They stand along the front edge of the desk; Alt and a number opens one.</p>
    <Sortable label="Drawers" items={d.drawers} id={(x) => x.id} name={(x) => x.name} onMove={D.moveDrawer} render={(x, i) => { const n = d.wins.filter((w) => w.drawer === x.id).length; return <>
      <DrawerName key={x.id} drawer={x} focus={fresh === x.id} /><span className="set-count">{x.id === d.current ? 'Open now' : n ? plural(n, 'window') : 'Empty'}</span>{i < 9 && <kbd className="set-kbd">Alt {i + 1}</kbd>}
      <IconButton icon="more" size="s" label={`More for ${x.name}`} onClick={(e) => openMenu(e, [{ label: 'Go to this drawer', icon: 'drawer', disabled: x.id === d.current, run: () => D.goDrawer(x.id) }, { label: `Close ${n === 1 ? 'its window' : 'all its windows'}`, icon: 'close', disabled: !n, run: () => { D.closeAll(D.get().wins.filter((w) => w.drawer === x.id)); } }, '-', { label: 'Remove', icon: 'trash', danger: true, disabled: d.drawers.length < 2, run: () => remove(x) }])} /></>; }} />
  </Group>;
}
function DrawerName({ drawer, focus }: { drawer: D.Drawer; focus: boolean }) {
  const [v, setV] = useState(drawer.name); const box = useRef<HTMLInputElement>(null); const typing = useRef(false);
  useEffect(() => { if (!typing.current) setV(drawer.name); }, [drawer.name]); useEffect(() => { if (focus) { box.current?.focus(); box.current?.select(); } }, []);
  const keep = () => { typing.current = false; if (v.trim()) D.renameDrawer(drawer.id, v); else setV(drawer.name); };
  return <input ref={box} className="set-name" aria-label="Name of the drawer" value={v} maxLength={40} onChange={(e) => { typing.current = true; setV(e.target.value); }} onBlur={keep} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); } }} />;
}

export function Notices() {
  const [quiet, setQuiet] = useSetting('desk.quiet', false); const [muted, setMuted] = useSetting<string[]>('desk.muted', []); const [seen, setSeen] = useState<Record<string, number>>({}); const [q, setQ] = useState('');
  useEffect(() => { api.get('notices').then((r) => { const n: Record<string, number> = {}; for (const x of r.notices) if (x.app) n[x.app] = (n[x.app] || 0) + 1; setSeen(n); }).catch(() => {}); }, []);
  const list = D.allApps().slice().sort((a, b) => (seen[b.id] ? 1 : 0) - (seen[a.id] ? 1 : 0) || byName(a, b)).filter((a) => !q || a.name.toLowerCase().includes(q.toLowerCase()));
  const test = async () => { try { await os.notify({ title: 'This is how a notice looks', body: 'It also stays in the bell until you clear it.', app: 'settings', args: { page: 'notices' } }); if (quiet || muted.includes('settings')) os.toast('It went to the bell without popping up.'); } catch (e) { os.fail(e); } };
  return <>
    <Group><Row id="quiet" title="Quiet" hint="Nothing pops up. Notices still wait for you in the bell, and reminders are not lost."><Toggle label="Quiet" hideLabel checked={quiet} onChange={setQuiet} /></Row>
      <Row title="Try it" hint="Sends one notice to yourself."><Button icon="bell" onClick={test}>Send a notice</Button></Row></Group>
    <Group id="muted" title="May pop up" tools={<SearchField value={q} onChange={setQ} placeholder="Filter apps" className="set-filter" />}>
      <ul className="set-plain">{list.map((a) => <li key={a.id}><Chip app={a} /><span className="set-sort-text"><b>{a.name}</b>{seen[a.id] ? <small>{plural(seen[a.id], 'notice')} in the bell</small> : null}</span><Toggle label={`${a.name} may pop up`} hideLabel disabled={quiet} checked={!muted.includes(a.id)} onChange={(v) => setMuted(v ? muted.filter((x) => x !== a.id) : [...muted, a.id])} /></li>)}</ul>
      {!list.length && <p className="set-none">No app matches “{q}”.</p>}
    </Group>
  </>;
}

export function Opening() {
  const [own, setOwn] = useSetting<Record<string, string>>('desk.defaults', {}); const [q, setQ] = useState('');
  const rows = useMemo(() => { const m = new Map<string, Manifest[]>(); for (const a of D.allApps()) for (const e of a.opens || []) { if (!m.has(e)) m.set(e, []); m.get(e)!.push(a); } return [...m].sort((a, b) => (b[1].length > 1 ? 1 : 0) - (a[1].length > 1 ? 1 : 0) || a[0].localeCompare(b[0])); }, []);
  const choice = rows.filter(([, l]) => l.length > 1); const t = q.trim().toLowerCase().replace(/^\*/, ''); const hit = (list: typeof rows) => list.filter(([e, l]) => !t || e.includes(t) || l.some((a) => a.name.toLowerCase().includes(t)));
  const node = (e: string) => ({ name: `x${e}`, kind: 'file', mime: null }); const set = (e: string, id: string, usual: string) => { const n = { ...own }; if (id === usual) delete n[e]; else n[e] = id; setOwn(n); };
  const reset = () => { const was = own; setOwn({}); os.toast('Every file opens with its usual app again.', { action: { label: 'Undo', run: () => setOwn(was) } }); };
  if (!rows.length) return <div data-set="defaults"><EmptyState icon="file" title="No app on this desk opens files" /></div>;
  return <Group id="defaults" title="Double-click opens" tools={<><SearchField value={q} onChange={setQ} placeholder="Filter, for example .csv" className="set-filter" />{Object.keys(own).length > 0 && <Button size="s" variant="quiet" icon="undo" onClick={reset}>Usual apps</Button>}</>}>
    {choice.length > 0 && <p className="set-note">Several apps can open these. The others stay under “Open with” in Files.</p>}
    <ul className="set-plain set-ends">{hit(choice).map(([e, l]) => { const now = D.appsFor(node(e))[0]; const usual = D.usualApp(e)?.id || l[0].id; return <li key={e}><code>{e}</code><Select label={`Files ending in ${e} open with`} hideLabel value={now?.id || null} onChange={(id) => set(e, id, usual)} options={l.slice().sort(byName).map((a) => ({ value: a.id, label: a.name, icon: a.icon, hint: a.id === usual ? 'Usual' : undefined }))} /></li>; })}</ul>
    {hit(rows.filter(([, l]) => l.length === 1)).length > 0 && <><h3 className="set-sub">Only one app opens these</h3><ul className="set-plain set-ends">{hit(rows.filter(([, l]) => l.length === 1)).map(([e, l]) => <li key={e}><code>{e}</code><span className="set-only"><Chip app={l[0]} size={14} />{l[0].name}</span></li>)}</ul></>}
    {!hit(rows).length && <p className="set-none">Nothing matches “{q}”.</p>}
  </Group>;
}

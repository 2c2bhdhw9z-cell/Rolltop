import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as KE, MouseEvent as ME, PointerEvent as PE, ReactNode } from 'react';
import { Button, EmptyState, Icon, Popover, cx } from '@rt/kit';
import { nextSlot } from '@rt/sdk';
import { R, defaultLength, here, sayDay, sayTime, sayWhen } from './model';
import type { Item } from './model';

export type Target = { start: number; end: number } | { day: string; endDay: string };
export interface NewAt { start?: number; end?: number; day?: string; endDay?: string; allDay?: boolean }
export interface ViewProps {
  items: Item[]; today: string; now: number; onOpen: (i: Item) => void; onNew: (p: NewAt) => void; onMove: (i: Item, to: Target) => void; onMenu: (e: ME, i: Item) => void; onEmptyMenu: (e: ME, p: NewAt) => void; onDay: (day: string) => void; busy: () => boolean;
}
export const tone = (i: { tone: string }) => ({ '--c': `var(--tone-${i.tone})`, '--on-c': `var(--on-tone-${i.tone})` }) as CSSProperties;
const DAYMIN = 1440; const long = (i: Item) => i.allDay || i.end - i.start >= R.DAY;
const local = (k: string) => new Date(R.midnight(k, here()) + 43200000);
export const nameDay = (k: string, o: Intl.DateTimeFormatOptions) => local(k).toLocaleDateString(undefined, o);
const label = (i: Item) => `${i.kind === 'task' ? `Task: ${i.title}${i.done ? ', done' : ''}` : i.title || 'New event'}, ${sayWhen(i, i.allDay)}${i.place ? `, ${i.place}` : ''}${i.repeats ? ', repeats' : ''}`;

/** One drag with the mouse, a pen or (after holding) a finger. Escape gives up. */
export function startDrag(e: PE, h: { move: (x: number, y: number) => void; end: (ok: boolean) => void; tap?: () => void; scroller?: HTMLElement | null }) {
  if (e.button !== 0) return; const touch = e.pointerType === 'touch'; const x0 = e.clientX; const y0 = e.clientY; let live = false; let x = x0; let y = y0; let timer: any = 0;
  const still = (t: TouchEvent) => { if (live && t.cancelable) t.preventDefault(); };
  const roll = setInterval(() => { const s = h.scroller; if (!live || !s) return; const r = s.getBoundingClientRect(); const by = y < r.top + 28 && y > r.top - 60 ? -10 : y > r.bottom - 28 ? 10 : 0; if (by) { s.scrollTop += by; h.move(x, y); } }, 30);
  const off = () => { clearTimeout(timer); clearInterval(roll); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', stop); window.removeEventListener('keydown', key, true); document.removeEventListener('touchmove', still); };
  const move = (v: PointerEvent) => { if (v.pointerId !== e.pointerId) return; x = v.clientX; y = v.clientY; if (!live) { if (Math.hypot(x - x0, y - y0) < 5) return; if (touch) { off(); return; } live = true; } h.move(x, y); };
  const up = () => { off(); if (live) h.end(true); else h.tap?.(); }; const stop = () => { off(); if (live) h.end(false); };
  const key = (k: KeyboardEvent) => { if (live && k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); stop(); } };
  if (touch) timer = setTimeout(() => { live = true; h.move(x, y); }, 380);
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', stop); window.addEventListener('keydown', key, true); document.addEventListener('touchmove', still, { passive: false });
}

/** Puts things that last whole days into lanes. */
function lanes(items: Item[], days: string[]) {
  const first = days[0]; const last = days[days.length - 1]; const free: boolean[][] = []; const out: { item: Item; a: number; b: number; lane: number }[] = [];
  const list = items.map((item) => { const from = days.findIndex((d) => d >= item.day); let to = -1; days.forEach((d, i) => { if (d <= item.endDay) to = i; }); return { item, a: from, b: long(item) ? to : from }; }).filter((x) => x.item.day <= last && x.item.endDay >= first && x.a >= 0 && x.b >= x.a);
  list.sort((x, y) => x.a - y.a || Number(long(y.item)) - Number(long(x.item)) || (long(x.item) && long(y.item) ? y.b - x.b : 0) || Number(x.item.kind === 'task') - Number(y.item.kind === 'task') || x.item.start - y.item.start);
  for (const x of list) { let lane = 0; while (free[lane]?.slice(x.a, x.b + 1).some(Boolean)) lane++; free[lane] ??= days.map(() => false); for (let i = x.a; i <= x.b; i++) free[lane][i] = true; out.push({ ...x, lane }); }
  return { list: out, count: free.length };
}

function Chip({ item, className, style, children, p, onPointerDown, first = true }: { item: Item; className?: string; style?: CSSProperties; children: ReactNode; p: Omit<ViewProps, 'items'>; onPointerDown?: (e: PE) => void; first?: boolean }) {
  const past = item.end <= p.now && item.kind !== 'draft';
  return (
    <button
      type="button" className={cx('cal-chip', className, item.kind === 'draft' && 'is-draft', item.kind === 'task' && 'is-task', item.done && 'is-done', past && 'is-past')} style={{ ...tone(item), ...style }} aria-label={label(item)} title={item.kind === 'draft' ? undefined : label(item)}
      data-draft={item.kind === 'draft' && first ? '' : undefined} data-key={item.key} onPointerDown={(e) => { e.stopPropagation(); onPointerDown?.(e); }} onClick={(e) => { e.stopPropagation(); if (e.detail === 0 || !onPointerDown) p.onOpen(item); }} onDoubleClick={(e) => e.stopPropagation()} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); p.onMenu(e, item); }}
      onKeyDown={(e: KE) => {
        if (item.kind !== 'event') return; const by = { ArrowUp: -15, ArrowDown: 15, ArrowLeft: -DAYMIN, ArrowRight: DAYMIN }[e.key]; if (!e.altKey || !by) return; e.preventDefault(); e.stopPropagation(); const z = here();
        if (item.allDay) { if (Math.abs(by) === DAYMIN) p.onMove(item, { day: R.shiftDay(item.day, by / DAYMIN), endDay: R.shiftDay(item.endDay, by / DAYMIN) }); return; } const go = (ms: number) => { const w = R.wallOf(ms, z); const m = w.n * DAYMIN + w.min + by; return R.momentOf(Math.floor(m / DAYMIN), ((m % DAYMIN) + DAYMIN) % DAYMIN, z); }; const start = go(item.start); p.onMove(item, { start, end: Math.max(start, go(item.end)) });
      }}
    >{children}</button>
  );
}
const TaskBox = ({ item }: { item: Item }) => (item.kind === 'task' ? <Icon name={item.done ? 'check' : 'tasks'} size={14} /> : null);

// ---- month
const LANE = 22;
export function MonthView({ days, month, selected, compact, weekNumbers, ...p }: ViewProps & { days: string[]; month: string; selected: string; compact: boolean; weekNumbers: boolean }) {
  const grid = useRef<HTMLDivElement>(null); const [h, setH] = useState(500); const weeks = days.length / 7; const [ghost, setGhost] = useState<{ item: Item | null; day: string; endDay: string } | null>(null);
  useLayoutEffect(() => { const el = grid.current!; const o = new ResizeObserver(() => setH(el.clientHeight)); o.observe(el); setH(el.clientHeight); return () => o.disconnect(); }, []);
  const at = (x: number, y: number) => { const r = grid.current!.getBoundingClientRect(); const c = Math.max(0, Math.min(6, Math.floor(((x - r.left) / r.width) * 7))); const w = Math.max(0, Math.min(weeks - 1, Math.floor(((y - r.top) / r.height) * weeks))); return days[w * 7 + c]; };
  const cell = useRef<HTMLDivElement>(null); const focusDay = (k: string) => { p.onDay(k); requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-day="${k}"]`)?.focus()); };
  const shown = ghost ? [...p.items.filter((i) => i.key !== ghost.item?.key), { ...(ghost.item ?? { id: '', on: '', title: '', start: 0, end: 0, tone: 'sky' as const }), key: 'ghost', kind: 'draft' as const, allDay: ghost.item?.allDay ?? true, day: ghost.day, endDay: ghost.endDay, start: ghost.item?.start ?? 0, end: ghost.item?.end ?? p.now + 1 }] : p.items;
  const create = (e: PE) => {
    if (compact || e.button !== 0 || p.busy()) return; const a = at(e.clientX, e.clientY); let b = a;
    startDrag(e, { move: (x, y) => { b = at(x, y); setGhost({ item: null, day: a < b ? a : b, endDay: a < b ? b : a }); }, end: (ok) => { setGhost(null); if (ok) p.onNew(a === b ? { day: a } : { allDay: true, day: a < b ? a : b, endDay: a < b ? b : a }); }, tap: () => p.onNew({ day: a }) });
  };
  const drag = (i: Item) => (e: PE) => {
    const from = at(e.clientX, e.clientY); let by = 0; const span = (n: number) => ({ day: R.shiftDay(i.day, n), endDay: R.shiftDay(i.endDay, n) }); if (i.kind !== 'event') { startDrag(e, { move: () => {}, end: () => {}, tap: () => p.onOpen(i) }); return; }
    startDrag(e, { move: (x, y) => { by = R.daysBetween(from, at(x, y)); setGhost({ item: i, ...span(by) }); }, end: (ok) => { setGhost(null); if (!ok || !by) return; if (i.allDay) p.onMove(i, span(by)); else { const z = here(); const a = R.wallOf(i.start, z); const b = R.wallOf(i.end, z); p.onMove(i, { start: R.momentOf(a.n + by, a.min, z), end: R.momentOf(b.n + by, b.min, z) }); } }, tap: () => p.onOpen(i) });
  };
  const rowH = h / weeks; const fit = Math.max(1, Math.floor((rowH - 30) / LANE)); const dayItems = (d: string) => p.items.filter((i) => i.day <= d && (long(i) ? i.endDay >= d : i.day === d));
  const row = (w: number) => {
    const week = days.slice(w * 7, w * 7 + 7); const { list } = lanes(shown, week); const per = week.map((_, c) => list.filter((x) => x.a <= c && x.b >= c)); const over = per.map((l) => Math.max(-1, ...l.map((x) => x.lane)) >= fit);
    const hidden = (x: (typeof list)[number]) => x.lane >= fit || (x.lane === fit - 1 && over.slice(x.a, x.b + 1).some(Boolean));
    return (
      <div key={week[0]} className="cal-mrow" role="row">
        {week.map((d, c) => {
          const n = per[c].filter(hidden).length; const mine = compact ? dayItems(d) : [];
          return (
            <div key={d} ref={d === selected ? cell : undefined} role="gridcell" data-day={d} tabIndex={d === selected ? 0 : -1} aria-label={`${nameDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}, ${per[c].length ? `${per[c].length} planned` : 'nothing planned'}`} aria-selected={d === selected}
              className={cx('cal-cell', d.slice(0, 7) !== month && 'is-other', d === p.today && 'is-today', d < p.today && 'is-past', [0, 6].includes(R.weekdayOf(R.dayNum(d))) && 'is-weekend', d === selected && 'is-selected')} style={{ left: `${(c / 7) * 100}%` }}
              onClick={() => { if (compact) p.onDay(d); }} onContextMenu={(e) => { e.preventDefault(); p.onEmptyMenu(e, { day: d }); }}
              onKeyDown={(e) => { if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return; const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]; if (by) { e.preventDefault(); e.stopPropagation(); focusDay(R.shiftDay(d, by)); } else if (e.key === 'Enter') { e.preventDefault(); p.onNew({ day: d }); } }}>
              {weekNumbers && c === 0 && !compact ? <span className="cal-weekno" title={`Week ${weekNo(d)}`}>{weekNo(d)}</span> : null}
              <button type="button" className="cal-num" tabIndex={-1} aria-label={`Open ${nameDay(d, { day: 'numeric', month: 'long' })}`} onPointerDown={(e) => { if (!compact) e.stopPropagation(); }} onClick={(e) => { if (compact) return; e.stopPropagation(); p.onDay(`open:${d}`); }}>{d.endsWith('-01') && !compact ? nameDay(d, { day: 'numeric', month: 'short' }) : Number(d.slice(8))}</button>
              {compact && mine.length ? <span className="cal-dots">{mine.slice(0, 4).map((i) => <i key={i.key} style={tone(i)} />)}</span> : null}
              {!compact && n > 0 ? <span className="cal-more" style={{ top: 28 + (fit - 1) * LANE }} onPointerDown={(e) => e.stopPropagation()}><Popover width={280} label={nameDay(d, { weekday: 'long', day: 'numeric', month: 'long' })} className="app-calendar cal-daypop" trigger={<button type="button">{n} more</button>}>{(close) => <><h3>{nameDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}</h3><DayList {...p} day={d} items={dayItems(d)} onOpen={(i) => { close(); p.onOpen(i); }} /></>}</Popover></span> : null}
            </div>
          );
        })}
        {compact ? null : list.filter((x) => !hidden(x)).map((x) => {
          const i = x.item; const bar = long(i); const t = !i.allDay && i.kind !== 'task';
          return <Chip key={i.key} item={i} p={p} onPointerDown={drag(i)} className={cx(bar ? 'is-bar' : 'is-line', i.day < week[x.a] && 'goes-left', i.endDay > week[x.b] && 'goes-right')} style={{ left: `calc(${(x.a / 7) * 100}% + 3px)`, width: `calc(${((x.b - x.a + 1) / 7) * 100}% - 7px)`, top: 28 + x.lane * LANE }}>
            <TaskBox item={i} />{t && !bar ? <time>{sayTime(i.start)}</time> : null}<b>{i.title || 'New event'}</b>{i.repeats && bar ? <Icon name="repeat" size={12} /> : null}
          </Chip>;
        })}
      </div>
    );
  };
  return (
    <div className={cx('cal-month', compact && 'is-compact')}>
      <div className="cal-heads" aria-hidden="true">{days.slice(0, 7).map((d) => <span key={d}>{nameDay(d, { weekday: compact ? 'narrow' : 'short' })}</span>)}</div>
      <div ref={grid} className="cal-mgrid" role="grid" aria-label="Month" onPointerDown={create} style={compact ? { height: weeks * 46 } : undefined}>{Array.from({ length: weeks }, (_, w) => row(w))}</div>
      {compact ? <div className="cal-below"><header><h3>{nameDay(selected, { weekday: 'long', day: 'numeric', month: 'long' })}</h3><Button size="s" icon="plus" onClick={() => p.onNew({ day: selected })}>New event</Button></header><DayList {...p} day={selected} items={dayItems(selected)} /></div> : null}
    </div>
  );
}
export function DayList({ day, items, ...p }: ViewProps & { day: string }) {
  if (!items.length) return <p className="cal-none">Nothing planned on this day.</p>;
  return <ul className="cal-list">{items.map((i) => <li key={i.key}><Row item={i} day={day} p={p} /></li>)}</ul>;
}
function Row({ item: i, day, p }: { item: Item; day: string; p: Omit<ViewProps, 'items'> }) {
  const time = i.kind === 'task' ? 'Task' : i.allDay ? (i.day === i.endDay ? 'All day' : `Until ${sayDay(i.endDay)}`) : i.day < day ? `Until ${sayTime(i.end)}` : i.end === i.start ? sayTime(i.start) : `${sayTime(i.start)} to ${sayTime(i.end)}`;
  return <Chip item={i} p={p} className="is-row"><i className="cal-swatch" /><time>{time}</time><span><b>{i.title || 'New event'}</b>{i.place ? <small>{i.place}</small> : null}</span>{i.repeats ? <Icon name="repeat" size={14} /> : null}<TaskBox item={i} /></Chip>;
}
/** ISO week number of the week this day begins (Thursday decides). */
export const weekNo = (k: string) => { const n = R.dayNum(k); const th = n + 4 - (R.weekdayOf(n) || 7); const y = R.dayKeyOf(th).slice(0, 4); return Math.floor((th - R.dayNum(`${y}-01-01`)) / 7) + 1; };

// ---- days with hours
const HOUR = 50; const px = (min: number) => (min / 60) * HOUR; const snap = (m: number, by = 15) => Math.round(m / by) * by;
interface Seg { item: Item; top: number; bottom: number; col: number; cols: number; span: number; first: boolean; last: boolean }
/** Overlapping events stand next to each other, and each takes all the room that is free to its right. */
function dayLayout(items: Item[], day: string): Seg[] {
  const z = here(); const a = R.midnight(day, z); const b = R.midnight(R.shiftDay(day, 1), z);
  const segs: Seg[] = items.filter((i) => !long(i) && i.start < b && (i.end > a || (i.end === i.start && i.start >= a))).map((i) => { const top = i.start < a ? 0 : R.wallOf(i.start, z).min; let bottom = i.end >= b ? DAYMIN : R.wallOf(i.end, z).min; if (bottom <= top) bottom = Math.min(DAYMIN, top + (i.end - i.start) / 60000); return { item: i, top: Math.min(top, DAYMIN - 26), bottom: Math.max(bottom, Math.min(top, DAYMIN - 26) + 26), col: 0, cols: 1, span: 1, first: i.start >= a, last: i.end <= b }; }).sort((x, y) => x.top - y.top || y.bottom - x.bottom);
  let group: Seg[] = []; let end = -1; const close = () => { const cols = Math.max(0, ...group.map((s) => s.col)) + 1; for (const s of group) { s.cols = cols; let span = 1; while (s.col + span < cols && !group.some((o) => o.col === s.col + span && o.top < s.bottom && o.bottom > s.top)) span++; s.span = span; } group = []; };
  for (const s of segs) { if (s.top >= end) { close(); end = -1; } let c = 0; while (group.some((o) => o.col === c && o.top < s.bottom && o.bottom > s.top)) c++; s.col = c; group.push(s); end = Math.max(end, s.bottom); } close(); return segs;
}
export function WeekView({ days, zone2, workDay, ...p }: ViewProps & { days: string[]; zone2: string; workDay: [number, number] }) {
  const cols = useRef<HTMLDivElement>(null); const strip = useRef<HTMLDivElement>(null); const scroll = useRef<HTMLDivElement>(null); const [ghost, setGhost] = useState<Item | null>(null); const z = here(); const n = days.length;
  const shown = ghost ? [...p.items.filter((i) => i.key !== ghost.key), { ...ghost, kind: 'draft' as const }] : p.items; const top = lanes(shown.filter(long), days); const rows = Math.max(1, top.count, ghost ? lanes(p.items.filter(long), days).count : 0); const nowWall = R.wallOf(p.now, z); const first = days[0];
  useLayoutEffect(() => { const s = scroll.current!; const today = days.includes(p.today); s.scrollTop = px(today && nowWall.min > 14 * 60 ? Math.min(nowWall.min - 180, DAYMIN) : 7.4 * 60); }, []);
  useEffect(() => { scroll.current?.querySelector<HTMLElement>('[data-draft]')?.scrollIntoView({ block: 'nearest' }); }, [p.items.find((i) => i.kind === 'draft')?.start]);
  /** Minutes since 1970 on the wall clock under the pointer. */
  const at = (x: number, y: number) => { const r = cols.current!.getBoundingClientRect(); const c = Math.max(0, Math.min(n - 1, Math.floor(((x - r.left) / r.width) * n))); return { n: R.dayNum(days[c]), min: Math.max(0, Math.min(DAYMIN, ((y - r.top) / r.height) * DAYMIN)), up: y < scroll.current!.getBoundingClientRect().top }; };
  const abs = (ms: number) => { const w = R.wallOf(ms, z); return w.n * DAYMIN + w.min; }; const ms = (m: number) => R.momentOf(Math.floor(m / DAYMIN), ((m % DAYMIN) + DAYMIN) % DAYMIN, z); const timed = (a: number, b: number) => { const start = ms(a); return { start, end: Math.max(start + 60000, ms(b)) }; };
  const show = (i: Item, t: Target): Item => ('day' in t ? { ...i, allDay: true, day: t.day, endDay: t.endDay, start: R.midnight(t.day, z), end: R.midnight(R.shiftDay(t.endDay, 1), z) } : { ...i, allDay: false, start: t.start, end: t.end, day: R.wallOf(t.start, z).day, endDay: R.wallOf(t.end - 1, z).day });
  const blank: Item = { key: 'ghost', kind: 'draft', id: '', on: '', title: '', start: 0, end: 0, allDay: false, day: first, endDay: first, tone: 'sky' };
  const slot = (m: number) => { const a = Math.floor(m / 30) * 30; const s = ms(a); return s < p.now && p.now < s + 1800000 ? abs(+nextSlot()) : a; };
  const create = (e: PE) => {
    if (e.button !== 0 || p.busy()) return; const s = at(e.clientX, e.clientY); const a = s.n * DAYMIN + Math.floor(Math.min(s.min, DAYMIN - 1) / 15) * 15; let t: { start: number; end: number } | null = null;
    startDrag(e, { scroller: scroll.current, move: (_x, y) => { const m = s.n * DAYMIN + snap(at(e.clientX, y).min); t = m > a ? timed(a, Math.max(a + 15, m)) : timed(Math.min(m, a), a + 15); setGhost(show(blank, t)); }, end: (ok) => { setGhost(null); if (ok && t) p.onNew(t); }, tap: () => { const b = slot(s.n * DAYMIN + s.min); p.onNew(timed(b, b + defaultLength())); } });
  };
  const createDay = (e: PE) => { if (e.button !== 0 || p.busy()) return; const d = (x: number) => R.dayKeyOf(at(x, 0).n); const a = d(e.clientX); let b = a; const span = () => ({ day: a < b ? a : b, endDay: a < b ? b : a }); startDrag(e, { move: (x) => { b = d(x); setGhost(show(blank, span())); }, end: (ok) => { setGhost(null); if (ok) p.onNew({ allDay: true, ...span() }); }, tap: () => p.onNew({ allDay: true, day: a, endDay: a }) }); };
  const drag = (i: Item, how: 'move' | 'start' | 'end' = 'move') => (e: PE) => {
    e.stopPropagation(); if (i.kind !== 'event') { startDrag(e, { move: () => {}, end: () => {}, tap: () => p.onOpen(i) }); return; }
    const s = at(e.clientX, e.clientY); const p0 = s.n * DAYMIN + s.min; const a = abs(i.start); const b = abs(i.end); let t: Target | null = null; const span = R.daysBetween(i.day, i.endDay); const grabbed = s.n - R.dayNum(i.day);
    startDrag(e, { scroller: long(i) ? null : scroll.current, tap: () => p.onOpen(i), end: (ok) => { setGhost(null); if (ok && t) p.onMove(i, t); }, move: (x, y) => {
      const q = at(x, y); const m = q.n * DAYMIN + q.min;
      if (how === 'end') t = timed(a, Math.max(a + 15, snap(m))); else if (how === 'start') t = timed(Math.min(b - 15, snap(m)), b);
      else if (long(i) ? q.up : q.up && y < scroll.current!.getBoundingClientRect().top - 6) { if (i.allDay || !long(i)) { const day = R.dayKeyOf(q.n - (long(i) ? grabbed : 0)); t = { day, endDay: R.shiftDay(day, i.allDay ? span : 0) }; } else { const by = (q.n - s.n) * DAYMIN; t = timed(a + by, b + by); } }
      else if (long(i)) { const c = q.n * DAYMIN + Math.floor(q.min / 30) * 30; t = timed(c, c + defaultLength()); } else { const c = snap(m - (p0 - a)); t = timed(c, c + b - a); }
      setGhost(show(i, t));
    } });
  };
  const hours = useMemo(() => Array.from({ length: 23 }, (_, h) => h + 1), []); const hourName = (h: number) => new Date(2024, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).replace(/:00(?=\s?[ap]m)/i, ''); const other = R.isZone(zone2) ? zone2 : '';
  const today = days.indexOf(p.today); const grid = { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` };
  return (
    <div className={cx('cal-week', other && 'has-two')}>
      <div className="cal-whead"><div className="cal-gutter">{other ? <><small>{zoneName(other)}</small><small>{zoneName(z)}</small></> : null}</div><div className="cal-days" style={grid}>{days.map((d) => <button type="button" key={d} className={cx(d === p.today && 'is-today', d < p.today && 'is-past')} aria-label={`Open ${nameDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}`} onClick={() => p.onDay(`open:${d}`)}><span>{nameDay(d, { weekday: n === 1 ? 'long' : 'short' })}</span><b>{Number(d.slice(8))}</b></button>)}</div></div>
      <div className="cal-allday"><div className="cal-gutter"><small>All day</small></div><div ref={strip} className="cal-strip" style={{ height: rows * 24 + 6 }} onPointerDown={createDay} onContextMenu={(e) => { e.preventDefault(); const d = R.dayKeyOf(at(e.clientX, 0).n); p.onEmptyMenu(e, { allDay: true, day: d }); }}>
        {days.map((d, c) => <i key={d} style={{ left: `${(c / n) * 100}%` }} />)}
        {top.list.map((x) => <Chip key={x.item.key} item={x.item} p={p} onPointerDown={drag(x.item)} className={cx('is-bar', x.item.day < days[x.a] && 'goes-left', x.item.endDay > days[x.b] && 'goes-right')} style={{ left: `calc(${(x.a / n) * 100}% + 2px)`, width: `calc(${((x.b - x.a + 1) / n) * 100}% - 5px)`, top: 3 + x.lane * 24 }}><TaskBox item={x.item} /><b>{x.item.title || 'New event'}</b>{x.item.repeats ? <Icon name="repeat" size={12} /> : null}</Chip>)}
      </div></div>
      <div ref={scroll} className="cal-scroll" tabIndex={-1}>
        <div className="cal-gutter" style={{ height: px(DAYMIN) }}>{hours.map((h) => <span key={h} style={{ top: px(h * 60) }} className={cx(today >= 0 && Math.abs(nowWall.min - h * 60) < 11 && 'is-under')}>{other ? <small>{new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: other }).format(R.momentOf(R.dayNum(first), h * 60, z))}</small> : null}<small>{hourName(h)}</small></span>)}{today >= 0 ? <em style={{ top: px(nowWall.min) }}>{sayTime(p.now)}</em> : null}</div>
        <div ref={cols} className="cal-cols" style={{ ...grid, height: px(DAYMIN), '--hour': `${HOUR}px` } as CSSProperties} onPointerDown={create} onContextMenu={(e) => { e.preventDefault(); const s = at(e.clientX, e.clientY); const a = slot(s.n * DAYMIN + s.min); p.onEmptyMenu(e, timed(a, a + defaultLength())); }}>
          {days.map((d, c) => (
            <div key={d} className={cx('cal-col', d === p.today && 'is-today', [0, 6].includes(R.weekdayOf(R.dayNum(d))) && 'is-weekend')} role="group" aria-label={nameDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}>
              <span className="cal-off" style={{ top: 0, height: px(workDay[0]) }} /><span className="cal-off" style={{ top: px(workDay[1]), bottom: 0 }} />
              {dayLayout(shown, d).map((s) => {
                const tall = px(s.bottom - s.top); const i = s.item;
                return <Chip key={i.key} item={i} p={p} first={s.first} onPointerDown={drag(i)} className={cx('is-block', !s.first && 'goes-up', !s.last && 'goes-down', tall < 38 && 'is-short', i.key === ghost?.key && 'is-ghost')} style={{ top: px(s.top), height: tall - 2, left: `calc(${(s.col / s.cols) * 100}% + 1px)`, width: `calc(${(s.span / s.cols) * 100}% - ${s.col + s.span === s.cols ? 7 : 3}px)` }}>
                  {s.first && tall >= 38 && i.kind === 'event' ? <span className="cal-grip is-top" onPointerDown={drag(i, 'start')} /> : null}<b style={tall < 38 ? undefined : { WebkitLineClamp: Math.max(1, Math.floor((tall - 26 - (i.place && tall > 56 ? 17 : 0)) / 17)) }}>{i.title || 'New event'}</b><time>{sayTime(i.start)}{tall < 38 || (s.cols > 1 && n > 1) ? null : <span className="cal-till"> to {sayTime(i.end)}</span>}</time>{i.place && tall > 56 ? <small>{i.place}</small> : null}{i.repeats && tall > 30 && s.cols < 3 ? <Icon name="repeat" size={12} /> : null}{s.last && i.kind === 'event' ? <span className="cal-grip" onPointerDown={drag(i, 'end')} /> : null}
                </Chip>;
              })}
              {c === today ? <span className="cal-now" style={{ top: px(nowWall.min) }} /> : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
export const zoneName = (z: string) => (z === 'UTC' ? 'UTC' : z.split('/').pop()!.replace(/_/g, ' '));

// ---- agenda
export function AgendaView({ from, items, onMore, until, ...p }: ViewProps & { from: string; until: string; onMore: () => void }) {
  const groups = useMemo(() => { const m = new Map<string, Item[]>(); for (const i of items) { const d = i.day < from ? from : i.day; m.set(d, [...(m.get(d) ?? []), i]); } return [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1)); }, [items, from]);
  if (!groups.length) return <EmptyState icon="calendar" title="Nothing planned" body={`Between ${sayDay(from)} and ${sayDay(until)} there is nothing in your calendar.`} action={<><Button variant="primary" icon="plus" onClick={() => p.onNew({ day: from })}>New event</Button> <Button onClick={onMore}>Look further ahead</Button></>} />;
  return <div className="cal-agenda">{groups.map(([d, l]) => <section key={d} className={cx(d === p.today && 'is-today')}><header><button type="button" onClick={() => p.onDay(`open:${d}`)} aria-label={`Open ${nameDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}`}><b>{Number(d.slice(8))}</b><span>{nameDay(d, { weekday: 'long' })}<small>{nameDay(d, { month: 'long', year: 'numeric' })}{d === p.today ? ', today' : ''}</small></span></button></header><DayList {...p} day={d} items={l} /></section>)}<Button onClick={onMore} className="cal-further">Look further ahead</Button></div>;
}

// ---- year
export function YearView({ year, items, weekStart, onMonth, ...p }: ViewProps & { year: number; weekStart: 0 | 1; onMonth: (day: string) => void }) {
  const count = useMemo(() => { const m = new Map<string, number>(); for (const i of items) if (i.kind === 'event') for (let d = i.day, k = 0; d <= i.endDay && k < 400; d = R.shiftDay(d, 1), k++) { m.set(d, (m.get(d) ?? 0) + 1); if (!long(i)) break; } return m; }, [items]);
  return <div className="cal-year">{Array.from({ length: 12 }, (_, m) => { const first = `${String(year).padStart(4, '0')}-${String(m + 1).padStart(2, '0')}-01`; const n = R.dayNum(first); const lead = (R.weekdayOf(n) - weekStart + 7) % 7; const len = R.daysInMonth(year, m + 1); return (
    <section key={m} className={cx(p.today.slice(0, 7) === first.slice(0, 7) && 'is-now')}><h3><button type="button" onClick={() => onMonth(first)}>{nameDay(first, { month: 'long' })}</button></h3><div>{Array.from({ length: 7 }, (_, i) => <i key={i}>{nameDay(R.dayKeyOf(4 + weekStart + i - 1), { weekday: 'narrow' })}</i>)}{Array.from({ length: lead }, (_, i) => <span key={`l${i}`} />)}{Array.from({ length: len }, (_, i) => { const d = R.dayKeyOf(n + i); const c = count.get(d) ?? 0; return <button type="button" key={d} className={cx(d === p.today && 'is-today', c > 0 && `has-${Math.min(3, c)}`)} onClick={() => p.onDay(`open:${d}`)} aria-label={`${nameDay(d, { day: 'numeric', month: 'long' })}, ${c ? `${c} planned` : 'nothing planned'}`} title={c ? `${c} planned` : undefined}>{i + 1}</button>; })}</div></section>); })}</div>;
}

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { plural } from '@rt/sdk';
import { Checkbox, clamp, cx, Icon } from '@rt/kit';
import { longDay, monthOf, readyThumb, timeOf, wantThumb, type Photo } from './lib';

export interface Group { id: string; title: string; note?: string; photos: Photo[]; tools?: ReactNode }
export const byMonth = (photos: Photo[]): Group[] => { const out: Group[] = []; for (const p of photos) { const k = p.when.slice(0, 7); let g = out[out.length - 1]; if (!g || g.id !== k) out.push((g = { id: k, title: monthOf(k), photos: [] })); g.photos.push(p); } return out; };

export function Thumb({ photo, fit = 'cover', onSize }: { photo: Photo; fit?: 'cover' | 'contain'; onSize?: () => void }) {
  const [src, set] = useState<string | null | undefined>(() => readyThumb(photo) || undefined); const key = `${photo.hash}`; const last = useRef(key); const tried = useRef(false);
  useEffect(() => { if (last.current !== key) { last.current = key; tried.current = false; } const now = readyThumb(photo); if (now) { set(now); return; } return wantThumb(photo, (u) => { set(u); if (u) onSize?.(); }); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (src === null) return <span className="ph-broken"><Icon name="file-image" size={26} /><small>Cannot be shown</small></span>;
  return src ? <img src={src} alt="" draggable={false} style={{ objectFit: fit }} onError={() => { if (tried.current) { set(null); return; } tried.current = true; photo.thumb = false; wantThumb(photo, set); }} /> : <span className="ph-wait" />;
}

type Cell = { p: Photo; i: number; x: number; w: number };
type Line = { y: number; h: number; group: Group; cells?: Cell[] };
const HEAD = 52; const GAP = 4;
function arrange(groups: Group[], width: number, target: number): { lines: Line[]; height: number } {
  const lines: Line[] = []; let y = 0; let i = 0; if (width < 60) return { lines, height: 0 };
  for (const group of groups) {
    lines.push({ y, h: HEAD, group }); y += HEAD; let row: Photo[] = []; let sum = 0;
    const flush = (full: boolean) => { if (!row.length) return; const room = width - GAP * (row.length - 1); const h = full ? room / sum : Math.min(target, room / sum); let x = 0; const cells = row.map((p) => { const w = ratio(p) * h; const c = { p, i: i++, x, w }; x += w + GAP; return c; }); lines.push({ y, h, group, cells }); y += h + GAP; row = []; sum = 0; };
    for (const p of group.photos) { row.push(p); sum += ratio(p); if (sum * target + GAP * (row.length - 1) >= width) flush(true); }
    flush(false); y += 14;
  }
  return { lines, height: y };
}
const ratio = (p: Photo) => clamp(p.w && p.h ? p.w / p.h : 1, 0.5, 3);

export interface GridProps {
  groups: Group[]; size: number; selected: Set<string>; onSelect: (ids: Set<string>) => void; onOpen: (p: Photo) => void; onMenu: (e: MouseEvent, p: Photo) => void; focusId?: string | null;
  rail?: boolean; top?: ReactNode; onKey?: (e: KeyboardEvent, p: Photo) => void; onDragStart?: (e: React.DragEvent, p: Photo) => void; onReorder?: (ids: string[], before: string | null) => void; label: string; scrollTo?: string | null;
}
export function Grid({ groups, size, selected, onSelect, onOpen, onMenu, focusId, rail, top, onKey, onDragStart, onReorder, label, scrollTo }: GridProps) {
  const box = useRef<HTMLDivElement>(null); const head = useRef<HTMLDivElement>(null); const [view, setView] = useState({ w: 0, h: 0, y: 0, top: 0 }); const [at, setAt] = useState<string | null>(focusId ?? null); const last = useRef<string | null>(null); const press = useRef<any>(0); const held = useRef(false);
  const [mark, setMark] = useState<{ x: number; y: number; w: number; h: number } | null>(null); const [over, setOver] = useState<string | null>(null); const [bubble, setBubble] = useState<string | null>(null);
  useLayoutEffect(() => {
    const el = box.current!; const read = () => setView((v) => { const n = { w: el.clientWidth, h: el.clientHeight, y: el.scrollTop, top: head.current?.offsetHeight || 0 }; return n.w === v.w && n.h === v.h && n.y === v.y && n.top === v.top ? v : n; });
    read(); const o = new ResizeObserver(read); o.observe(el); if (head.current) o.observe(head.current); el.addEventListener('scroll', read, { passive: true }); return () => { o.disconnect(); el.removeEventListener('scroll', read); };
  }, []);
  const withRail = !!rail && view.w > 620; const inner = Math.max(0, view.w - (view.w < 480 ? 16 : 32) - (withRail ? 44 : 0)); const target = Math.min(size, inner < 480 ? Math.max(92, inner / 2.6) : size);
  const { lines, height } = useMemo(() => arrange(groups, inner, target), [groups, inner, target]);
  const all = useMemo(() => groups.flatMap((g) => g.photos), [groups]);
  const from = view.y - view.top - 500; const to = view.y - view.top + view.h + 500; const shown = lines.filter((l) => l.y + l.h > from && l.y < to);
  const lineOf = (id: string) => lines.find((l) => l.cells?.some((c) => c.p.id === id));
  const reveal = (id: string, centre = false) => { const l = lineOf(id); const el = box.current; if (!l || !el) return; const a = l.y + view.top; if (centre && (a < el.scrollTop || a + l.h > el.scrollTop + el.clientHeight)) el.scrollTop = a - (el.clientHeight - l.h) / 2; else if (a < el.scrollTop + 8) el.scrollTop = a - HEAD; else if (a + l.h > el.scrollTop + el.clientHeight) el.scrollTop = a + l.h - el.clientHeight + 12; };
  useEffect(() => { if (scrollTo && view.w) { reveal(scrollTo, true); setAt(scrollTo); } }, [scrollTo, view.w > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (p: Photo, e: { shiftKey: boolean }) => {
    const next = new Set(selected);
    if (e.shiftKey && last.current) { const a = all.findIndex((x) => x.id === last.current); const b = all.indexOf(p); if (a >= 0) { for (let i = Math.min(a, b); i <= Math.max(a, b); i++) next.add(all[i].id); onSelect(next); return; } }
    if (next.has(p.id)) next.delete(p.id); else next.add(p.id); last.current = p.id; onSelect(next);
  };
  const click = (e: MouseEvent, p: Photo) => { setAt(p.id); if (held.current) { held.current = false; return; } if (e.ctrlKey || e.metaKey || e.shiftKey || selected.size) { if (e.shiftKey && !last.current) last.current = at; pick(p, e); } else { last.current = p.id; onOpen(p); } };
  const key = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget && !(e.target as HTMLElement).classList.contains('ph-cell')) return;
    const cur = all.find((p) => p.id === at) || all[0]; if (!cur) return; const i = all.indexOf(cur); let to = -1;
    if (e.key === 'ArrowRight') to = i + 1; else if (e.key === 'ArrowLeft') to = i - 1; else if (e.key === 'Home') to = 0; else if (e.key === 'End') to = all.length - 1;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const l = lineOf(cur.id); const c = l?.cells?.find((x) => x.p === cur); if (l && c) { const rows = lines.filter((x) => x.cells); const r = rows[rows.indexOf(l) + (e.key === 'ArrowDown' ? 1 : -1)]; if (r) to = all.indexOf(r.cells!.reduce((a, b) => (Math.abs(b.x + b.w / 2 - c.x - c.w / 2) < Math.abs(a.x + a.w / 2 - c.x - c.w / 2) ? b : a)).p); } }
    else if (e.key === 'Enter' && !e.ctrlKey) { e.preventDefault(); onOpen(cur); return; } else if (e.key === ' ') { e.preventDefault(); pick(cur, e); setAt(cur.id); return; }
    else { onKey?.(e, cur); return; }
    e.preventDefault(); if (to < 0 || to >= all.length) return; const p = all[to]; if (e.shiftKey) { const next = new Set(selected); next.add(cur.id); next.add(p.id); onSelect(next); last.current = p.id; } setAt(p.id); reveal(p.id); requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-id="${p.id}"]`)?.focus({ preventScroll: true }));
  };
  // A rubber band over the empty parts selects what it touches.
  const band = (e: PointerEvent) => {
    if (e.button !== 0 || e.pointerType === 'touch' || (e.target as HTMLElement).closest('.ph-cell, button, input, a, .ph-top, .ph-rail')) return; const el = box.current!; const r = el.getBoundingClientRect(); if (e.clientX - r.left > el.clientWidth) return;
    const sheet = el.querySelector('.ph-sheet')!; const pos = (v: { clientX: number; clientY: number }) => { const s = sheet.getBoundingClientRect(); return { x: v.clientX - s.left, y: v.clientY - s.top }; }; const a = pos(e); const base = e.ctrlKey || e.metaKey || e.shiftKey ? new Set(selected) : new Set<string>(); let live = false;
    const move = (v: globalThis.PointerEvent) => { const b = pos(v); if (!live && Math.hypot(b.x - a.x, b.y - a.y) < 5) return; live = true; const m = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }; setMark(m); const next = new Set(base); for (const l of lines) if (l.cells && l.y < m.y + m.h && l.y + l.h > m.y) for (const c of l.cells) if (c.x < m.x + m.w && c.x + c.w > m.x) next.add(c.p.id); onSelect(next); const q = el.getBoundingClientRect(); if (v.clientY > q.bottom - 24) el.scrollTop += 14; else if (v.clientY < q.top + 24) el.scrollTop -= 14; };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); setMark(null); if (!live && selected.size) onSelect(new Set()); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const months = useMemo(() => (withRail ? groups.map((g, i) => ({ id: g.id, y: lines.find((l) => l.group === g)?.y || 0, year: g.id.slice(0, 4), first: !i || groups[i - 1].id.slice(0, 4) !== g.id.slice(0, 4) })) : []), [withRail, groups, lines]);
  const scrub = (e: PointerEvent) => { const el = e.currentTarget as HTMLElement; if (e.type === 'pointerdown') { e.preventDefault(); el.setPointerCapture(e.pointerId); } else if (!el.hasPointerCapture(e.pointerId)) return; const r = el.getBoundingClientRect(); const f = clamp((e.clientY - r.top) / r.height, 0, 1); const y = f * height; box.current!.scrollTop = view.top + y - 20; const l = [...lines].reverse().find((x) => x.y <= y) || lines[0]; setBubble(l ? l.group.title : null); };
  const long = height > view.h * 1.6;
  return (
    <div className="ph-gridwrap">
      <div ref={box} className={cx('ph-grid', selected.size > 0 && 'is-picking')} onPointerDown={band} onKeyDown={key}>
        <div ref={head} className="ph-top">{top}</div>
        <div className="ph-sheet" role="listbox" aria-multiselectable aria-label={label} style={{ height, width: inner, marginLeft: view.w < 480 ? 8 : 16 }}>
          {shown.map((l) => l.cells ? l.cells.map((c) => {
            const p = c.p; const on = selected.has(p.id);
            return (
              <div
                key={p.id} data-id={p.id} role="option" aria-selected={on} aria-label={`${p.meta.caption || p.name}, ${longDay(p.when)}`} title={`${p.name}\n${longDay(p.when)}, ${timeOf(p.when)}`} tabIndex={p.id === (at && all.some((x) => x.id === at) ? at : all[0]?.id) ? 0 : -1}
                className={cx('ph-cell', on && 'is-on', over === p.id && 'is-over')} style={{ transform: `translate(${c.x}px, ${l.y}px)`, width: c.w, height: l.h }} draggable={!!onDragStart}
                onClick={(e) => click(e, p)} onContextMenu={(e) => { setAt(p.id); onMenu(e, p); }} onFocus={() => setAt(p.id)}
                onPointerDown={(e) => { if (e.pointerType !== 'touch') return; held.current = false; clearTimeout(press.current); press.current = setTimeout(() => { held.current = true; pick(p, { shiftKey: false }); }, 450); }} onPointerUp={() => clearTimeout(press.current)} onPointerMove={(e) => { if (Math.abs(e.movementY) + Math.abs(e.movementX) > 4) clearTimeout(press.current); }} onPointerCancel={() => clearTimeout(press.current)}
                onDragStart={(e) => onDragStart?.(e, p)} onDragEnd={() => setOver(null)}
                onDragOver={onReorder ? (e) => { if (!e.dataTransfer.types.includes(DRAG)) return; e.preventDefault(); e.stopPropagation(); setOver(p.id); } : undefined} onDragLeave={onReorder ? () => setOver((o) => (o === p.id ? null : o)) : undefined}
                onDrop={onReorder ? (e) => { e.preventDefault(); e.stopPropagation(); setOver(null); onReorder(JSON.parse(e.dataTransfer.getData(DRAG) || '[]').map((x: any) => x.id), p.id); } : undefined}
              >
                <Thumb photo={p} />
                <button type="button" tabIndex={-1} className="ph-tick" aria-label={on ? `Unselect ${p.name}` : `Select ${p.name}`} onClick={(e) => { e.stopPropagation(); pick(p, e); }}><Icon name="check" size={14} /></button>
                {p.starred ? <span className="ph-star" title="Favourite"><Icon name="heart-filled" size={16} /></span> : null}
                {/gif$/.test(p.mime || '') ? <span className="ph-kind">GIF</span> : null}
              </div>);
          }) : (
            <div key={`h-${l.group.id}`} className="ph-head" style={{ transform: `translateY(${l.y}px)`, height: l.h }}>
              <h2>{l.group.title}</h2><span>{l.group.note || plural(l.group.photos.length, 'picture')}</span>{l.group.tools}
              <span className="ph-headtick"><Checkbox aria-label={`Select all of ${l.group.title}`} checked={l.group.photos.every((p) => selected.has(p.id)) ? true : l.group.photos.some((p) => selected.has(p.id)) ? 'mixed' : false} onChange={(v) => { const next = new Set(selected); l.group.photos.forEach((p) => (v ? next.add(p.id) : next.delete(p.id))); onSelect(next); }} /></span>
            </div>))}
          {mark ? <div className="ph-band" style={{ transform: `translate(${mark.x}px, ${mark.y}px)`, width: mark.w, height: mark.h }} /> : null}
        </div>
      </div>
      {withRail && long && months.length > 1 ? (
        <div className="ph-rail" role="slider" aria-label="Go to a month" aria-valuemin={0} aria-valuemax={months.length - 1} aria-valuenow={Math.max(0, months.findIndex((m, i) => (months[i + 1]?.y ?? Infinity) > view.y - view.top + 20))} aria-valuetext={bubble || undefined} tabIndex={0} onPointerDown={scrub} onPointerMove={scrub} onPointerUp={() => setBubble(null)} onPointerCancel={() => setBubble(null)}
          onKeyDown={(e) => { const i = months.findIndex((m, k) => (months[k + 1]?.y ?? Infinity) > view.y - view.top + 20); const n = months[i + (e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0)]; if (/^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); e.stopPropagation(); if (n) box.current!.scrollTop = view.top + n.y; } }}>
          <Rail months={months} height={height} room={view.h} />
          <b className="ph-railat" style={{ top: `${clamp((view.y - view.top + 20) / Math.max(1, height), 0, 1) * 100}%` }}>{bubble ? <span>{bubble}</span> : null}</b>
        </div>) : null}
    </div>);
}
export const DRAG = 'application/x-rolltop-files';
const Rail = memo(function Rail({ months, height, room }: { months: { id: string; y: number; year: string; first: boolean }[]; height: number; room: number }) {
  let free = -99; return <>{months.map((m) => { const y = (m.y / height) * room; const label = m.first && y - free > 18; if (label) free = y; return <i key={m.id} className={label ? 'is-year' : ''} style={{ top: `${(m.y / height) * 100}%` }}>{label ? m.year : ''}</i>; })}</>;
});

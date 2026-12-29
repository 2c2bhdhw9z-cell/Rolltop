import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { clamp, cx, fileIcon, Icon, useSize, useVirtual } from '@rt/kit';
import { files, formatAgo, formatSize, formatWhen, modKey, plural, type FileNode } from '@rt/sdk';
import { isPicture, kindName, kindOf, type SortBy, type SortKey } from './lib';
import { dropOn, endDrag, overFolder, startDrag } from './ops';

export type PaneMode = 'list' | 'grid' | 'column';
export type ColumnId = 'name' | 'in' | 'modifiedAt' | 'size' | 'kind' | 'trashedAt';
export interface PaneProps {
  items: FileNode[]; mode: PaneMode; label: string; columns?: ColumnId[]; sort?: SortBy; onSort?: (s: SortBy) => void;
  sel: ReadonlySet<string>; onSel: (ids: string[]) => void; onOpen: (n: FileNode, far?: boolean) => void; onMenu: (e: any, nodes: FileNode[]) => void; onLook?: () => void;
  renaming?: string | null; draft?: string; onRename?: (n: FileNode, name: string | null) => void; cut?: ReadonlySet<string>;
  /** Where things land that are dropped next to the items. */
  folderId?: string | null; onDropped?: (n: FileNode[]) => void;
  /** Bring this item into view; `n` grows for every new wish. */
  reveal?: { id: string; n: number } | null; empty?: ReactNode; onSide?: (by: -1 | 1) => void; autoFocus?: boolean; className?: string; tile?: number; onNear?: () => void; dim?: boolean;
}
const LABELS: Record<ColumnId, string> = { name: 'Name', in: 'Folder', modifiedAt: 'Changed', size: 'Size', kind: 'Kind', trashedAt: 'Thrown away' };
const WIDTH: Record<ColumnId, string> = { name: 'minmax(150px, 1fr)', in: 'minmax(90px, .45fr)', modifiedAt: '136px', trashedAt: '136px', size: '84px', kind: '132px' };
const coarse = matchMedia('(pointer: coarse)').matches;
export const parentName = (path: string | undefined) => (path || '').split('/').slice(1, -1).join(' / ') || 'Cabinet';
export const TONE_OF: Record<string, string> = { folder: 'moss', document: 'ink', picture: 'plum', sound: 'rust', video: 'rose', code: 'teal', archive: 'brass', other: 'ink' };
export const TAG_TONES = ['sky', 'rust', 'plum', 'moss', 'rose', 'teal', 'brass', 'ink'];
export const tagTone = (t: string) => { let h = 7; for (const c of t.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0; return TAG_TONES[h % TAG_TONES.length]; };
export const sizeText = (n: FileNode) => (n.kind === 'folder' ? (n.count === undefined ? '' : plural(n.count, 'item')) : formatSize(n.size));

/** Text of a search hit with the found words marked. */
export function Snippet({ text }: { text: string }) { const parts = text.replace(/\s+/g, ' ').split(/(\u0001[^\u0002]*\u0002)/); return <>{parts.map((p, i) => (p[0] === '\u0001' ? <mark key={i}>{p.slice(1, -1)}</mark> : p))}</>; }
export function NodeIcon({ node, size, thumb }: { node: FileNode; size: number; thumb?: boolean }) {
  const [bad, setBad] = useState(false); useEffect(() => setBad(false), [node.id, node.rev]);
  if (thumb && !bad && isPicture(node) && node.size > 0 && node.size < 25e6) return <img className="fi-thumb" src={files.thumb(node)} alt="" loading="lazy" decoding="async" draggable={false} style={{ width: size, height: size }} onError={() => setBad(true)} />;
  return <Icon name={fileIcon(node)} size={size} className="fi-icon" style={{ color: `var(--tone-${TONE_OF[kindOf(node)]})` }} />;
}
function Rename({ node, draft, done }: { node: FileNode; draft?: string; done: (name: string | null) => void }) {
  const [v, set] = useState(draft || node.name); const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null); const over = useRef(false); const end = (name: string | null) => { if (over.current) return; over.current = true; done(name); };
  useLayoutEffect(() => { const i = ref.current!; i.focus({ preventScroll: true }); const dot = node.kind === 'file' ? i.value.lastIndexOf('.') : -1; i.setSelectionRange(0, dot > 0 ? dot : i.value.length); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <input ref={ref} className="fi-rename" aria-label={`New name for ${node.name}`} value={v} spellCheck={false} onChange={(e) => set(e.target.value)} onBlur={() => end(v)} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}
    onKeyDown={(e) => { e.stopPropagation(); if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); end(v); } if (e.key === 'Escape') { e.preventDefault(); end(v === node.name ? null : `\u0000${v}`); } }} />;
}

export function Pane(p: PaneProps) {
  const uid = useId(); const { items, mode, sel, onSel } = p; const ref = useRef<HTMLDivElement>(null); const { width, height } = useSize(ref); const [at, setAt] = useState<string | null>(null); const anchor = useRef<string | null>(null); const typed = useRef({ text: '', at: 0 });
  const [over, setOverState] = useState<string | null>(null); const overNow = useRef<string | null>(null); const setOver = (v: string | null) => { overNow.current = v; setOverState(v); }; const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null); const swallow = useRef(false); const spring = useRef<{ id: string; t: any } | null>(null);
  const small = mode === 'list' && width > 0 && width < 470; const snippets = mode === 'list' && items.some((n) => n.snippet?.includes('\u0001'));
  const HEAD = mode === 'list' && !small ? (coarse ? 40 : 32) : 0; const PAD = mode === 'grid' ? 16 : mode === 'column' ? 4 : 0; const tile = p.tile || 116;
  const cols = mode === 'grid' ? Math.max(1, Math.floor((width - PAD * 2) / tile)) : 1; const cw = mode === 'grid' ? (width - PAD * 2) / cols : width;
  const rowH = mode === 'grid' ? tile + 22 : mode === 'column' ? (coarse ? 44 : 30) : small ? 52 : snippets ? 50 : coarse ? 46 : 34; const rows = Math.ceil(items.length / cols); const v = useVirtual(ref, rows, rowH, HEAD);
  const index = useMemo(() => new Map(items.map((n, i) => [n.id, i])), [items]); const cur = at !== null && index.has(at) ? index.get(at)! : -1;
  const show = useCallback((i: number) => v.reveal(Math.floor(i / cols)), [v.reveal, cols]);
  useEffect(() => { if (p.reveal && index.has(p.reveal.id)) { setAt(p.reveal.id); anchor.current = p.reveal.id; show(index.get(p.reveal.id)!); } }, [p.reveal?.n, index.has(p.reveal?.id || ''), cols]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (p.autoFocus) ref.current?.focus({ preventScroll: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const range = (a: number, b: number) => items.slice(Math.min(a, b), Math.max(a, b) + 1).map((n) => n.id);
  const pick = (i: number, how: { shift?: boolean; mod?: boolean } = {}) => {
    const id = items[i]?.id; if (!id) return; setAt(id); const from = anchor.current !== null && index.has(anchor.current) ? index.get(anchor.current)! : -1;
    if (how.shift) { const r = range(from < 0 ? 0 : from, i); onSel(how.mod ? [...new Set([...sel, ...r])] : r); return; }
    anchor.current = id; if (how.mod) onSel(sel.has(id) ? [...sel].filter((x) => x !== id) : [...sel, id]); else onSel([id]);
  };
  const chosen = () => items.filter((n) => sel.has(n.id));
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return; const mod = e.ctrlKey || e.metaKey; if (e.altKey) return;
    if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); onSel(items.map((n) => n.id)); return; }
    if (e.key === 'Escape' && sel.size) { e.preventDefault(); onSel([]); return; }
    if (p.onSide && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !mod && !e.shiftKey) { e.preventDefault(); p.onSide(e.key === 'ArrowLeft' ? -1 : 1); return; }
    if (!items.length) return; const page = Math.max(1, Math.floor((height - HEAD) / rowH) - 1) * cols;
    const to = ({ ArrowDown: cur < 0 ? 0 : cur + cols, ArrowUp: cur < 0 ? items.length - 1 : cur - cols, Home: 0, End: items.length - 1, PageDown: cur + page, PageUp: cur - page, ...(mode === 'grid' ? { ArrowRight: cur + 1, ArrowLeft: cur < 0 ? 0 : cur - 1 } : {}) } as Record<string, number>)[e.key];
    if (to !== undefined) {
      e.preventDefault(); if (mode === 'grid' && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && (to < 0 || (to >= items.length && Math.floor(cur / cols) === rows - 1))) return;
      const i = clamp(to, 0, items.length - 1); show(i); if (mod && !e.shiftKey) setAt(items[i].id); else pick(i, { shift: e.shiftKey }); return;
    }
    if (e.key === 'Enter') { e.preventDefault(); if (cur >= 0 && !sel.has(items[cur].id)) p.onOpen(items[cur], mod); else { const c = chosen(); if (c.length === 1) p.onOpen(c[0], mod); else c.filter((n) => n.kind === 'file').slice(0, 8).forEach((n) => p.onOpen(n)); } return; }
    if (e.key === ' ' && mod && cur >= 0) { e.preventDefault(); pick(cur, { mod: true }); return; }
    if (e.key === ' ' && performance.now() - typed.current.at > 700) { e.preventDefault(); if (cur >= 0 && !sel.size) pick(cur); p.onLook?.(); return; }
    if (e.key.length === 1 && !mod) {
      const now = performance.now(); const text = (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase(); if (text === '/') return; typed.current = { text, at: now }; const start = text.length === 1 ? cur + 1 : Math.max(cur, 0);
      for (let k = 0; k < items.length; k++) { const i = (start + k) % items.length; if (items[i].name.toLowerCase().startsWith(text)) { show(i); pick(i); break; } } e.preventDefault(); e.stopPropagation();
    }
  };
  // Rubber band: start on empty paper (or on the blank part of a row that is not chosen).
  const onPointerDown = (e: React.PointerEvent) => {
    swallow.current = false; if (e.button !== 0 || e.pointerType !== 'mouse') return; const t = e.target as HTMLElement; if (t.closest('[draggable=true],button,input,.fi-head')) return; const el = ref.current!; const r = el.getBoundingClientRect(); if (e.clientX - r.left > el.clientWidth || e.clientY - r.top > el.clientHeight) return;
    const base = e.ctrlKey || e.metaKey || e.shiftKey ? new Set(sel) : new Set<string>(); const x0 = e.clientX - r.left; const y0 = e.clientY - r.top + el.scrollTop; let px = e.clientX; let py = e.clientY; let live = false; let raf = 0; let last = '';
    const draw = () => {
      const x1 = clamp(px - r.left, 0, el.clientWidth); const y1 = clamp(py - r.top + el.scrollTop, 0, Math.max(el.scrollHeight, el.clientHeight)); const b = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }; setBox(b); const hit: string[] = [];
      const r0 = Math.max(0, Math.floor((b.y - HEAD - PAD) / rowH)); const r1 = Math.min(rows - 1, Math.floor((b.y + b.h - HEAD - PAD) / rowH));
      for (let i = r0; i <= r1; i++) for (let c = 0; c < cols; c++) { const n = items[i * cols + c]; if (!n) continue; if (mode === 'grid') { const left = PAD + c * cw + 8; const top = PAD + i * rowH + 6; if (left > b.x + b.w || left + cw - 16 < b.x || top > b.y + b.h || top + rowH - 14 < b.y) continue; } hit.push(n.id); }
      const next = [...new Set([...base, ...hit])]; const k = next.join(); if (k !== last) { last = k; onSel(next); if (hit.length) { anchor.current = hit[0]; setAt(hit[hit.length - 1]); } }
    };
    const tick = () => { raf = 0; if (!live) return; const by = py < r.top + HEAD + 18 ? -12 : py > r.bottom - 18 ? 12 : 0; if (by) { const b = el.scrollTop; el.scrollTop += by; if (el.scrollTop !== b) { draw(); raf = requestAnimationFrame(tick); } } };
    const move = (m: PointerEvent) => { px = m.clientX; py = m.clientY; if (!live) { if (Math.hypot(px - e.clientX, py - e.clientY) < 5) return; live = true; el.focus({ preventScroll: true }); document.documentElement.classList.add('fi-banding'); } draw(); if (!raf) raf = requestAnimationFrame(tick); };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); document.documentElement.classList.remove('fi-banding'); cancelAnimationFrame(raf); setBox(null); if (live) { swallow.current = true; setTimeout(() => { swallow.current = false; }, 50); } live = false; };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  const letGo = () => { clearTimeout(spring.current?.t); spring.current = null; setOver(null); };
  const target = (e: React.DragEvent) => { const id = (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id; const n = id ? items[index.get(id) ?? -1] : null; return n?.kind === 'folder' && !n.trashedAt ? n : null; };
  const drag = {
    onDragOver: (e: React.DragEvent) => {
      const n = target(e); if (n && overFolder(e, n.id)) { e.stopPropagation(); setOver(n.id); if (spring.current?.id !== n.id) { clearTimeout(spring.current?.t); spring.current = { id: n.id, t: setTimeout(() => { letGo(); p.onOpen(n); }, 1100) }; } return; }
      clearTimeout(spring.current?.t); spring.current = null; if (p.folderId && overFolder(e, p.folderId)) { e.stopPropagation(); setOver('self'); } else setOver(null);
    },
    onDragLeave: (e: React.DragEvent) => { if (!ref.current?.contains(e.relatedTarget as Node)) letGo(); },
    onDrop: async (e: React.DragEvent) => { const n = target(e); const at = overNow.current; const to = n && at === n.id ? n.id : at === 'self' ? p.folderId : null; letGo(); if (!to) return; const r = await dropOn(e, to); if (r.length && to === p.folderId) p.onDropped?.(r); },
  };
  const itemProps = (n: FileNode, i: number) => ({
    'data-id': n.id, 'aria-selected': sel.has(n.id), id: `${uid}-${n.id}`,
    onClick: (e: React.MouseEvent) => {
      if (swallow.current) return; const touch = (e.nativeEvent as PointerEvent).pointerType === 'touch'; if (touch && !sel.size && mode !== 'column') { p.onOpen(n); return; }
      pick(i, { shift: e.shiftKey, mod: e.ctrlKey || e.metaKey || (touch && mode !== 'column') });
    },
    onDoubleClick: (e: React.MouseEvent) => { if (!e.ctrlKey && !e.metaKey && !e.shiftKey) p.onOpen(n); }, onAuxClick: (e: React.MouseEvent) => { if (e.button === 1) { e.preventDefault(); p.onOpen(n, true); } },
    onContextMenu: (e: React.MouseEvent) => { e.stopPropagation(); if (!sel.has(n.id)) { pick(i); p.onMenu(e, [n]); } else { setAt(n.id); p.onMenu(e, chosen()); } },
  });
  const grab = (n: FileNode) => ({ draggable: !n.trashedAt && p.renaming !== n.id, onDragStart: (e: React.DragEvent) => { e.stopPropagation(); if (n.trashedAt) return; const all = sel.has(n.id) ? chosen() : [n]; if (!sel.has(n.id)) onSel([n.id]); startDrag(e, all); }, onDragEnd: endDrag });
  const marks = (n: FileNode) => <>{n.starred ? <Icon name="star-filled" size={14} className="fi-star" aria-label="Starred" /> : null}{n.tags.slice(0, 3).map((t) => <i key={t} className="fi-tag" title={t} style={{ '--tone': `var(--tone-${tagTone(t)})` } as CSSProperties}>{mode === 'list' && !small ? t : ''}</i>)}</>;
  const drawn: ReactNode[] = []; const cs = (p.columns || ['name', 'modifiedAt', 'size', 'kind']).filter((c) => c === 'name' || !width || width >= (c === 'kind' ? 700 : c === 'in' ? 560 : 0)); const grid = cs.map((c) => WIDTH[c]).join(' ');
  for (let r = v.from; r < v.to; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c; const n = items[i]; if (!n) break; const cls = cx(sel.has(n.id) && 'is-chosen', i === cur && 'is-at', over === n.id && 'is-over', p.cut?.has(n.id) && 'is-cut');
    const name = p.renaming === n.id && p.onRename ? <Rename node={n} draft={p.draft} done={(x) => p.onRename!(n, x)} /> : <span className="fi-name" title={n.name}>{n.name}</span>;
    if (mode === 'grid') { const s = tile - 44; drawn.push(<div key={n.id} role="option" className={cx('fi-tile', cls)} style={{ left: PAD + c * cw, top: PAD + r * rowH, width: cw, height: rowH }} {...itemProps(n, i)}><div className="fi-grab" {...grab(n)}><span className="fi-art" style={{ height: s }}><NodeIcon node={n} size={isPicture(n) ? s : Math.round(s * 0.72)} thumb /></span>{name}<span className="fi-marks">{marks(n)}</span></div></div>); continue; }
    if (mode === 'column') { drawn.push(<div key={n.id} role="option" className={cx('fi-crow', cls)} style={{ top: PAD + r * rowH, height: rowH }} {...itemProps(n, i)}><span className="fi-grab" {...grab(n)}><NodeIcon node={n} size={18} />{name}{marks(n)}</span>{n.kind === 'folder' ? <Icon name="chevron-right" size={14} className="fi-into" /> : null}</div>); continue; }
    const whole = sel.has(n.id) ? grab(n) : {};
    const when = p.columns?.includes('trashedAt') ? n.trashedAt! : n.modifiedAt; const where = parentName(n.trashPath || n.path);
    drawn.push(<div key={n.id} role="row" aria-rowindex={i + 2} className={cx('fi-row', small && 'is-small', cls)} style={{ top: HEAD + r * rowH, height: rowH, gridTemplateColumns: small ? '1fr' : grid }} {...itemProps(n, i)} {...whole}>{small
      ? <div role="gridcell" className="fi-cell fi-first"><span className="fi-grab" {...grab(n)}><NodeIcon node={n} size={26} thumb /><span className="fi-two">{name}<small>{n.snippet?.includes('\u0001') ? <Snippet text={n.snippet} /> : `${sizeText(n)}${sizeText(n) ? ', ' : ''}${p.columns?.includes('in') ? `in ${where}` : formatAgo(when)}`}</small></span></span>{marks(n)}<button type="button" className="fi-dots" aria-label={`What to do with ${n.name}`} onClick={(e) => { e.stopPropagation(); if (!sel.has(n.id)) onSel([n.id]); p.onMenu(e, sel.has(n.id) ? chosen() : [n]); }}><Icon name="more-vertical" size={18} /></button></div>
      : cs.map((k) => <div key={k} role="gridcell" className={cx('fi-cell', k === 'name' && 'fi-first', k === 'size' && 'is-end')}>{k === 'name' ? <><span className="fi-grab" {...grab(n)}><NodeIcon node={n} size={snippets ? 24 : 20} thumb />{snippets ? <span className="fi-two">{name}{n.snippet?.includes('\u0001') ? <small><Snippet text={n.snippet} /></small> : null}</span> : name}</span>{marks(n)}</> : k === 'size' ? sizeText(n) : k === 'kind' ? kindName(n) : k === 'in' ? <span className="fi-in" title={n.trashPath || n.path}>{where}</span> : <span title={new Date(when).toLocaleString()}>{formatWhen(when)}</span>}</div>)}</div>);
  }
  const by = (k: ColumnId) => { if (!p.onSort || k === 'in') return; const key = k as SortKey; p.onSort({ key, dir: p.sort?.key === key ? (p.sort.dir === 'asc' ? 'desc' : 'asc') : key === 'name' || key === 'kind' ? 'asc' : 'desc' }); };
  return (
    <div ref={ref} className={cx('fi-pane', `is-${mode}`, over === 'self' && 'is-target', p.dim && 'is-dim', p.className)} role={mode === 'list' ? 'grid' : 'listbox'} aria-label={p.label} aria-multiselectable tabIndex={0} aria-activedescendant={cur >= 0 ? `${uid}-${items[cur].id}` : undefined}
      onKeyDown={onKeyDown} onPointerDown={onPointerDown} {...drag} onClick={(e) => { if (!swallow.current && !(e.target as HTMLElement).closest('[data-id],.fi-head') && sel.size && !e.ctrlKey && !e.metaKey && !e.shiftKey) onSel([]); }}
      onContextMenu={(e) => { if ((e.target as HTMLElement).closest('.fi-head,input')) return; const c = chosen(); if (e.clientX === 0 && e.clientY === 0 && c.length) { p.onMenu(e, c); return; } onSel([]); p.onMenu(e, []); }} onFocus={(e) => { if (e.target === e.currentTarget && cur < 0 && items.length && e.currentTarget.matches(':focus-visible')) setAt(chosen()[0]?.id || items[0].id); }}>
      <div className="fi-all" style={{ height: HEAD + PAD * 2 + v.total }}>
        {HEAD ? <div className="fi-head" role="row" style={{ height: HEAD, gridTemplateColumns: grid }}>{cs.map((k) => { const on = p.sort?.key === k; return <div key={k} role="columnheader" aria-sort={on ? (p.sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined} className={cx('fi-th', k === 'size' && 'is-end', on && 'is-on')}>{k === 'in' || !p.onSort ? <span>{LABELS[k]}</span> : <button type="button" onClick={() => by(k)}>{LABELS[k]}{on ? <Icon name={p.sort!.dir === 'asc' ? 'chevron-up' : 'chevron-down'} size={14} /> : null}</button>}</div>; })}</div> : null}
        {drawn}{box ? <div className="fi-band" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} /> : null}
      </div>
      {!items.length && p.empty ? <div className="fi-none">{p.empty}</div> : null}
    </div>
  );
}
export const HINT = `${modKey}+click adds, Shift+click takes everything between`;

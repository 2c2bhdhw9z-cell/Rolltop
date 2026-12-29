// The live board: items, selection, undo, the camera, the pointer, and a canvas that repaints only what changed.
import { getSetting, setSetting } from '@rt/sdk';
import { DAY, inkOn, paint, readLook, type Look } from './colours';
import { alignOf, CELL, drawItem, fitTable, relayout, wordsAt, wordsLaid, type Env } from './draw';
import { guess, Steady, thin, centreInto, outlineInto } from './ink';
import {
  boxOf, canTurn, canType, clamp, corners, dist, distToSegment, grow, holds, id as newItemId, inBox, isBox, mid, NAMES, straightBox, textBox, touch, turn, union, wordsOf,
  type BoardDoc, type Box, type End, type Frame, type Ink, type Item, type Link, type Paper, type Pt, type Shape, type ShapeKind, type Side, type TableItem,
} from './model';
import { CanvasPainter } from './painter';
import { SIDES, sidePoint, steps, wayOf, type Way } from './route';
import { fontOf, forgetWidths, lay, widthOf, cssFont } from './text';

export type Tool = 'select' | 'hand' | 'pen' | 'marker' | 'eraser' | 'note' | 'text' | 'shape' | 'link' | 'frame' | 'table';
export interface Cam { x: number; y: number; z: number }
export interface Edit { id: string; cell?: [number, number]; all?: boolean; fresh?: boolean }
export interface Prefs { pen: string; penW: number; steady: number; marker: string; markerW: number; erase: 'whole' | 'part'; note: string; shape: ShapeKind; fill: string; line: string; route: Link['route']; snap: boolean; grid: boolean; map: boolean }
const PREFS: Prefs = { pen: 'ink', penW: 4, steady: 0.45, marker: 'm-yellow', markerW: 18, erase: 'whole', note: 'p-straw', shape: 'rect', fill: 'p-white', line: 'ink', route: 'curve', snap: true, grid: false, map: true };
type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'turn';
interface Guide { x0: number; y0: number; x1: number; y1: number; gap?: boolean }
interface Step { before: Map<string, Item | null>; after: Map<string, Item | null>; selB: string[]; selA: string[]; paper?: [Paper, Paper] }
type Gesture =
  | { k: 'pan'; x: number; y: number; cam: Cam }
  | { k: 'marquee'; from: Pt; to: Pt; had: string[] }
  | { k: 'move'; from: Pt; orig: Item[]; box: Box; near: Box[]; live: boolean; copy: boolean; hit: string }
  | { k: 'size'; h: Handle; orig: Item[]; box: Box & { r?: number }; near: Box[] }
  | { k: 'turn'; orig: Item[]; c: Pt; start: number }
  | { k: 'end'; id: string; which: 'a' | 'b'; over: string | null; fresh: boolean; from: Pt; plug?: Side; moved: boolean }
  | { k: 'ink'; pen: Steady; hl: boolean; still: any; shape: Item | null; last: Pt }
  | { k: 'erase'; last: Pt }
  | { k: 'make'; tool: Tool; from: Pt; to: Pt }
  | { k: 'col'; id: string; axis: 'x' | 'y'; i: number; from: Pt; orig: TableItem }
  | { k: 'pinch'; d: number; mid: Pt; cam: Cam };

export const cellAt = (t: TableItem, p: Pt): [number, number] => {
  let c = 0, r = 0, x = t.x, y = t.y;
  while (c < t.cols.length - 1 && p.x > x + t.cols[c]) x += t.cols[c++];
  while (r < t.rows.length - 1 && p.y > y + t.rows[r]) y += t.rows[r++];
  return [r, c];
};
export const cellBox = (t: TableItem, r: number, c: number): Box => ({ x: t.cols.slice(0, c).reduce((a, b) => a + b, 0), y: t.rows.slice(0, r).reduce((a, b) => a + b, 0), w: t.cols[c], h: t.rows[r] });
export const makeTable = (at: Pt, rows: number, cols: number, cells?: string[][]): TableItem => fitTable({ id: newItemId(), type: 'table', x: at.x, y: at.y, w: cols * 140, h: rows * 34, z: 0, cols: Array(cols).fill(140), rows: Array(rows).fill(34), cells: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_c, c) => ({ t: cells?.[r]?.[c] ?? '' }))), head: true, fill: 'p-lilac' });

/** Makes an item high enough for its words. `least` is the height it had before the typing began. */
export function grown(it: Item, least = 0): Item {
  if (it.type === 'table') return fitTable(it);
  if (it.type === 'text') {
    const l = wordsLaid(it)!;
    if (!it.auto) return Math.abs(it.h - l.h) < 0.5 ? it : { ...it, h: l.h };
    const w = Math.max(10, l.w + 2), a = alignOf(it), x = a === 'center' ? it.x + (it.w - w) / 2 : a === 'right' ? it.x + it.w - w : it.x;
    return Math.abs(it.w - w) < 0.5 && Math.abs(it.h - l.h) < 0.5 ? it : { ...it, x, w, h: l.h };
  }
  if (it.type !== 'note' && it.type !== 'shape') return it;
  let cur: Item = least && it.h > least ? { ...it, h: least } : it;
  for (let i = 0; i < 8; i++) {
    const l = wordsLaid(cur)!, b = textBox(cur);
    if (l.h <= b.h + 0.5) break;
    cur = { ...cur, h: Math.ceil(cur.h + (l.h - b.h) * (cur.h / Math.max(8, b.h)) * 0.75 + 2) } as Item;
  }
  return cur.h === it.h ? it : cur;
}
const scaled = (it: Item, from: Box, sx: number, sy: number, to: Pt): Item => {
  const x = to.x + (it.x - from.x) * sx, y = to.y + (it.y - from.y) * sy;
  if (it.type === 'link') { const e = (p: End): End => (p.id ? p : { ...p, x: to.x + (p.x - from.x) * sx, y: to.y + (p.y - from.y) * sy }); return { ...it, a: e(it.a), b: e(it.b) }; }
  const n: any = { ...it, x, y, w: Math.max(4, it.w * sx), h: Math.max(4, it.h * sy) };
  if (it.type === 'ink') { n.pts = it.pts.map((v, i) => (i % 3 === 0 ? v * sx : i % 3 === 1 ? v * sy : v)); if (Math.abs(sx - sy) < 0.01) n.sw = it.sw * sx; }
  if (it.type === 'text') { if (Math.abs(sx - sy) < 0.01) n.size = clamp((it.size ?? 20) * sx, 6, 400); else n.auto = false; return grown(n); }
  if (it.type === 'table') { n.cols = it.cols.map((c) => Math.max(30, c * sx)); n.rows = it.rows.map((r) => Math.max(20, r * sy)); return fitTable(n); }
  return n;
};
const shifted = (it: Item, dx: number, dy: number): Item => {
  if (it.type === 'link') { const e = (p: End): End => (p.id ? p : { ...p, x: p.x + dx, y: p.y + dy }); return { ...it, a: e(it.a), b: e(it.b) }; }
  return { ...it, x: it.x + dx, y: it.y + dy };
};

export class Engine {
  items = new Map<string, Item>();
  paper: Paper = 'dots';
  cam: Cam = { x: -400, y: -300, z: 1 };
  sel = new Set<string>();
  tool: Tool = 'select';
  edit: Edit | null = null;
  /** The group one has stepped into with a double click. */
  inside: string | null = null;
  prefs: Prefs = { ...PREFS, ...getSetting('board.prefs', {}) };
  /** Showing frames one by one. */
  show: { at: number } | null = null;
  found: Set<string> = new Set();
  version = 0;
  look: Look = DAY;
  onDoc: (d: BoardDoc) => void = () => {};
  onCam: (c: Cam) => void = () => {};
  onContext: (e: MouseEvent, hit: Item | null) => void = () => {};
  onOpenCard: (it: Item) => void = () => {};
  private subs = new Set<() => void>();
  private frameSubs = new Set<() => void>();
  private undoList: Step[] = [];
  private redoList: Step[] = [];
  private txn: { before: Map<string, Item | null>; sel: string[] } | null = null;
  private sorted: Item[] | null = null;
  private ways = new Map<string, Way>();
  private ends = new Map<string, Set<string>>();
  private stale = new Set<string>();
  private moved: Box[] = [];
  private boxes = new WeakMap<Item, Box>();
  private dirty: Box | null = null;
  private all = true;
  private drawnCam: Cam | null = null;
  private raf = 0;
  private g: Gesture | null = null;
  private guides: Guide[] = [];
  /** Something is being dragged. */
  get busy() { return !!this.g && this.g.k !== 'pan' && this.g.k !== 'pinch' && !(this.g.k === 'move' && !this.g.live); }
  private hover: string | null = null;
  private pointers = new Map<number, Pt>();
  private space = false;
  private pics = new Map<string, { el: HTMLImageElement; url: string; state: 'waiting' | 'ok' | 'gone' }>();
  private anim = 0;
  private flushCam: any = 0;
  private offs: (() => void)[] = [];
  /** Where the pointer was last, on the board. */
  at: Pt | null = null;
  W = 0; H = 0; private dpr = 1;
  stage!: HTMLElement; private base!: HTMLCanvasElement; private over!: HTMLCanvasElement;
  stats = { frames: 0, ms: 0, worst: 0 };
  constructor(public pictureUrl: (file: string) => string) {}

  /* ---- React ---- */
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  getVersion = () => this.version;
  onFrame(f: () => void) { this.frameSubs.add(f); f(); return () => { this.frameSubs.delete(f); }; }
  tell() { this.version++; this.subs.forEach((f) => f()); this.wake(); }
  setPref(p: Partial<Prefs>) { this.prefs = { ...this.prefs, ...p }; setSetting('board.prefs', this.prefs); this.tell(); }
  setTool(t: Tool) { if (this.edit) this.stopEdit(); this.tool = t; if (t !== 'select') { this.sel = new Set(); this.inside = null; } this.cursor(); this.tell(); }

  /* ---- document in and out ---- */
  private doc(): BoardDoc { return { app: 'rolltop-board', v: 1, paper: this.paper, items: [...this.items.values()].sort((a, b) => a.z - b.z) }; }
  sent: BoardDoc | null = null;
  private send() { this.sent = this.doc(); this.onDoc(this.sent); }
  /** Takes over a board that was read, or that another window saved. What is being typed or dragged here stays as it is here. */
  adopt(d: BoardDoc) {
    if (d === this.sent) return;
    const keep = new Map<string, Item>();
    this.txn?.before.forEach((_v, k) => { const it = this.items.get(k); if (it) keep.set(k, it); });
    if (this.edit) { const it = this.items.get(this.edit.id); if (it) keep.set(it.id, it); }
    this.items = new Map(d.items.map((i) => [i.id, i])); keep.forEach((v, k) => this.items.set(k, v)); this.paper = d.paper; this.sent = d;
    this.sel = new Set([...this.sel].filter((i) => this.items.has(i)));
    this.ends.clear(); this.items.forEach((i) => i.type === 'link' && this.index(i, true));
    this.ways.clear(); this.sorted = null; this.all = true; this.tell();
  }
  private index(l: Link, on: boolean) { for (const e of [l.a, l.b]) if (e.id) { let s = this.ends.get(e.id); if (!s) this.ends.set(e.id, (s = new Set())); if (on) s.add(l.id); else s.delete(l.id); } }
  list(): Item[] { return (this.sorted ??= [...this.items.values()].sort((a, b) => (a.type === 'frame' ? 0 : 1) - (b.type === 'frame' ? 0 : 1) || a.z - b.z)); }
  get = (id: string) => this.items.get(id);
  picked(): Item[] { return this.list().filter((i) => this.sel.has(i.id)); }
  frames(): Frame[] { return (this.list().filter((i) => i.type === 'frame') as Frame[]).sort((a, b) => a.n - b.n || a.y - b.y || a.x - b.x); }
  topZ() { let z = 0; this.items.forEach((i) => { if (i.z > z) z = i.z; }); return z + 1; }

  /* ---- changing things ---- */
  private set(id: string, next: Item | null) {
    const old = this.items.get(id);
    if (old === next || (!old && !next)) return;
    if (this.txn && !this.txn.before.has(id)) this.txn.before.set(id, old ?? null);
    const near = (l: string) => { const it = this.items.get(l) as Link | undefined; if (it) { const w = this.ways.get(l); if (w) this.mark(this.boxOf(it)); this.ways.delete(l); this.stale.add(l); } };
    if (old) { this.mark(this.boxOf(old)); if (old.type === 'link') { this.index(old, false); this.ways.delete(id); } else this.moved.push(straightBox(old)); }
    this.ends.get(id)?.forEach(near);
    if (next) { this.items.set(id, next); if (next.type === 'link') { this.index(next, true); this.stale.add(id); } else { this.mark(this.boxOf(next)); this.moved.push(straightBox(next)); } } else { this.items.delete(id); this.sel.delete(id); }
    this.sorted = null;
    this.wake();
  }
  private begin() { if (!this.txn) this.txn = { before: new Map(), sel: [...this.sel] }; }
  private end(quiet = false) {
    const t = this.txn;
    this.txn = null;
    if (!t) return;
    const before = new Map<string, Item | null>(), after = new Map<string, Item | null>();
    t.before.forEach((b, k) => { const a = this.items.get(k) ?? null; if (a !== b) { before.set(k, b); after.set(k, a); } });
    if (before.size) { this.undoList.push({ before, after, selB: t.sel, selA: [...this.sel] }); if (this.undoList.length > 300) this.undoList.shift(); this.redoList = []; this.send(); }
    if (!quiet) this.tell();
  }
  private cancel() { const t = this.txn; this.txn = null; if (t) { t.before.forEach((b, k) => this.set(k, b)); this.sel = new Set(t.sel.filter((i) => this.items.has(i))); } this.tell(); }
  /** One change, one step of undo. */
  change(fn: (put: (it: Item) => void, del: (id: string) => void) => void) {
    if (this.edit && !this.txn) this.begin();
    const mine = !this.txn;
    this.begin();
    fn((it) => this.set(it.id, it), (id) => this.set(id, null));
    if (mine) this.end(); else { this.send(); this.tell(); }
  }
  /** The same patch for everything selected that wants it. */
  style(fn: (it: Item) => Partial<any> | null) {
    this.change((put) => { for (const it of this.picked()) { const p = fn(it); if (p) put(grown({ ...it, ...p } as Item)); } });
  }
  setPaper(p: Paper) { const was = this.paper; if (p === was) return; this.paper = p; this.undoList.push({ before: new Map(), after: new Map(), selB: [], selA: [], paper: [was, p] }); this.redoList = []; this.all = true; this.send(); this.tell(); }
  get canUndo() { return this.undoList.length > 0 || !!this.edit; }
  get canRedo() { return this.redoList.length > 0; }
  private play(s: Step, back: boolean) {
    const m = back ? s.before : s.after, boxes: Box[] = [];
    m.forEach((v, k) => { const was = this.items.get(k); if (was && !v) boxes.push(this.boxOf(was)); this.set(k, v); });
    m.forEach((v) => { if (v) boxes.push(this.boxOf(v)); });
    if (s.paper) { this.paper = s.paper[back ? 0 : 1]; this.all = true; }
    this.sel = new Set((back ? s.selB : s.selA).filter((i) => this.items.has(i)));
    this.inside = null; this.send(); this.tell();
    // Never change something out of sight.
    const u = union(boxes);
    if (u && !touch(this.view(), u)) this.goTo(u, false);
  }
  undo() { if (this.g) return; if (this.edit) this.stopEdit(); const s = this.undoList.pop(); if (s) { this.redoList.push(s); this.play(s, true); } }
  redo() { if (this.g || this.edit) return; const s = this.redoList.pop(); if (s) { this.undoList.push(s); this.play(s, false); } }

  select(ids: string[], add = false) { this.sel = new Set(add ? [...this.sel, ...ids] : ids); this.tell(); }
  selectAll() { this.select([...this.items.values()].filter((i) => !i.lock).map((i) => i.id)); }
  /** Everything in the same outer group. */
  private kin(it: Item): string[] {
    const g = it.g;
    if (!g?.length) return [it.id];
    const at = this.inside ? g.indexOf(this.inside) : -1;
    const want = this.inside && at >= 0 ? (at === 0 ? null : g[at - 1]) : g[g.length - 1];
    if (!want) return [it.id];
    return [...this.items.values()].filter((i) => i.g?.includes(want)).map((i) => i.id);
  }
  remove() {
    const ids = this.picked().filter((i) => !i.lock).map((i) => i.id);
    if (!ids.length) return 0;
    this.change((_p, del) => { const gone = new Set(ids); ids.forEach((i) => this.ends.get(i)?.forEach((l) => gone.add(l))); gone.forEach(del); });
    return ids.length;
  }
  /** Puts items on the board under new names, on top, in the same places to each other. */
  insert(list: Item[], at?: Pt, o: { edit?: boolean; keepSel?: boolean } = {}): Item[] {
    if (!list.length) return [];
    const ids = new Map(list.map((i) => [i.id, newItemId()])), groups = new Map<string, string>();
    const box = union(list.map((i) => (i.type === 'link' ? this.looseBox(i, list) : straightBox(i))))!;
    const dx = at ? at.x - (box.x + box.w / 2) : 0, dy = at ? at.y - (box.y + box.h / 2) : 0;
    let z = this.topZ();
    const out = list.slice().sort((a, b) => a.z - b.z).map((i) => {
      let n: any = { ...i, id: ids.get(i.id), z: z++ };
      if (i.g) n.g = i.g.map((g) => { if (!groups.has(g)) groups.set(g, newItemId()); return groups.get(g); });
      if (i.type === 'link') { const e = (p: End): End => (p.id ? (ids.has(p.id) ? { ...p, id: ids.get(p.id) } : { x: p.x, y: p.y }) : p); n.a = e(i.a); n.b = e(i.b); }
      if (i.type === 'frame') n.n = this.frames().length + 1 + (z / 1e6);
      return shifted(n, dx, dy);
    });
    if (this.edit) this.stopEdit();
    this.begin(); out.forEach((i) => this.set(i.id, i)); this.sel = new Set(o.keepSel ? this.sel : out.map((i) => i.id)); this.tool = 'select'; this.end();
    return out;
  }
  private looseBox(l: Link, list: Item[]): Box { const p = (e: End) => { const it = e.id ? list.find((i) => i.id === e.id) : null; return it ? mid(it) : { x: e.x, y: e.y }; }; return boxOf([p(l.a), p(l.b)]); }
  /** The selection as it would be pasted; connectors that hold on to something not copied get loose ends. */
  copied(): Item[] {
    const ids = new Set(this.sel);
    return this.picked().map((i) => { if (i.type !== 'link') return i; const w = this.way(i); const e = (p: End, q: Pt): End => (p.id && !ids.has(p.id) ? { x: q.x, y: q.y } : { ...p, x: q.x, y: q.y }); return { ...i, a: e(i.a, w.pts[0]), b: e(i.b, w.pts[w.pts.length - 1]) }; });
  }
  duplicate() { const c = this.copied(); if (c.length) { const b = union(c.map((i) => (i.type === 'link' ? this.looseBox(i, c) : straightBox(i))))!; this.insert(c, { x: b.x + b.w / 2 + 24, y: b.y + b.h / 2 + 24 }); } }
  group() { const p = this.picked(); if (p.length < 2) return; const g = newItemId(); this.change((put) => p.forEach((i) => put({ ...i, g: [...(i.g ?? []), g] }))); }
  ungroup() { const p = this.picked().filter((i) => i.g?.length); if (p.length) this.change((put) => p.forEach((i) => { const g = i.g!.slice(0, -1); put({ ...i, g: g.length ? g : undefined }); })); }
  lock(on: boolean) { this.change((put) => this.picked().forEach((i) => put({ ...i, lock: on || undefined }))); }
  layer(way: 'front' | 'back' | 'up' | 'down') {
    const pick = this.picked(), ids = new Set(pick.map((i) => i.id));
    if (!pick.length) return;
    const rest = this.list().filter((i) => !ids.has(i.id));
    let zs: number[];
    if (way === 'front') { const t = this.topZ(); zs = pick.map((_, i) => t + i); }
    else if (way === 'back') { const b = Math.min(0, ...rest.map((i) => i.z)); zs = pick.map((_, i) => b - pick.length + i); }
    else {
      const box = union(pick.map((i) => this.boxOf(i)))!, over = rest.filter((i) => (i.type === 'frame') === (pick[0].type === 'frame') && touch(this.boxOf(i), box));
      const edge = way === 'up' ? Math.max(...pick.map((i) => i.z)) : Math.min(...pick.map((i) => i.z));
      const next = way === 'up' ? over.find((i) => i.z > edge) : over.filter((i) => i.z < edge).pop();
      if (!next) return;
      const all = rest.map((i) => i.z).sort((a, b) => a - b), at = all.indexOf(next.z), lo = way === 'up' ? next.z : all[at - 1] ?? next.z - 1, hi = way === 'up' ? all[at + 1] ?? next.z + 1 : next.z;
      zs = pick.map((_, i) => lo + ((hi - lo) * (i + 1)) / (pick.length + 1));
    }
    this.change((put) => pick.forEach((i, k) => put({ ...i, z: zs[k] })));
  }
  /** Things that move as one: groups together, the rest alone. Connectors follow by themselves. */
  private units(): { items: Item[]; box: Box }[] {
    const m = new Map<string, Item[]>();
    for (const i of this.picked()) { if (i.type === 'link' || i.lock) continue; const k = i.g?.length ? i.g[i.g.length - 1] : i.id; m.set(k, [...(m.get(k) ?? []), i]); }
    return [...m.values()].map((items) => ({ items, box: union(items.map(straightBox))! }));
  }
  private place(list: { items: Item[]; dx: number; dy: number }[]) { this.change((put) => list.forEach((u) => { if (u.dx || u.dy) this.withInside(u.items).forEach((i) => put(shifted(i, u.dx, u.dy))); })); }
  align(how: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom') {
    const u = this.units(); if (u.length < 2) return;
    const b = union(u.map((x) => x.box))!;
    this.place(u.map(({ items, box: k }) => ({ items, dx: how === 'left' ? b.x - k.x : how === 'right' ? b.x + b.w - k.x - k.w : how === 'center' ? b.x + b.w / 2 - k.x - k.w / 2 : 0, dy: how === 'top' ? b.y - k.y : how === 'bottom' ? b.y + b.h - k.y - k.h : how === 'middle' ? b.y + b.h / 2 - k.y - k.h / 2 : 0 })));
  }
  spread(axis: 'x' | 'y') {
    const s = axis === 'x' ? 'w' : 'h', u = this.units().sort((a, b) => a.box[axis] - b.box[axis]); if (u.length < 3) return;
    const first = u[0].box[axis], last = Math.max(...u.map((k) => k.box[axis] + k.box[s])), gap = (last - first - u.reduce((a, k) => a + k.box[s], 0)) / (u.length - 1);
    let at = first;
    this.place(u.map((k) => { const d = at - k.box[axis]; at += k.box[s] + gap; return { items: k.items, dx: axis === 'x' ? d : 0, dy: axis === 'y' ? d : 0 }; }));
  }
  /** Rows and columns with the same gaps, in reading order. */
  tidy() {
    const u = this.units(); if (u.length < 2) return;
    const b = union(u.map((k) => k.box))!, w = Math.max(...u.map((k) => k.box.w)), h = Math.max(...u.map((k) => k.box.h)), gap = 24;
    const cols = clamp(Math.round((b.w + gap) / (w + gap)), 1, u.length), row = (k: { box: Box }) => Math.round((k.box.y - b.y) / (h * 0.7));
    u.sort((p, q) => row(p) - row(q) || p.box.x - q.box.x);
    const colW = Array(cols).fill(0), rowH: number[] = [];
    u.forEach((k, i) => { colW[i % cols] = Math.max(colW[i % cols], k.box.w); rowH[(i / cols) | 0] = Math.max(rowH[(i / cols) | 0] ?? 0, k.box.h); });
    const sum = (a: number[], n: number) => a.slice(0, n).reduce((x, y) => x + y + gap, 0);
    this.place(u.map((k, i) => ({ items: k.items, dx: b.x + sum(colW, i % cols) - k.box.x, dy: b.y + sum(rowH, (i / cols) | 0) - k.box.y })));
  }
  /** Frames take along what lies in them. */
  private withInside(items: Item[]): Item[] {
    const out = new Map(items.map((i) => [i.id, i]));
    for (const f of items) if (f.type === 'frame') for (const it of this.items.values()) {
      if (out.has(it.id) || it.lock || it.type === 'frame') continue;
      const c = it.type === 'link' ? this.way(it).mid : mid(it);
      if (inBox(c, f)) out.set(it.id, it);
    }
    return [...out.values()];
  }
  nudge(dx: number, dy: number) { const p = this.withInside(this.picked().filter((i) => !i.lock)); if (p.length) this.change((put) => p.forEach((i) => put(shifted(i, dx, dy)))); }
  /** The next item in a direction, for the keyboard. */
  walk(side: Side) {
    const from = this.picked()[0], all = this.list().filter((i) => i.type !== 'link');
    if (!all.length) return;
    if (!from) { const c = { x: this.cam.x + this.W / 2 / this.cam.z, y: this.cam.y + this.H / 2 / this.cam.z }; const n = all.reduce((a, b) => (dist(mid(a), c) <= dist(mid(b), c) ? a : b)); this.select([n.id]); this.reveal(n); return; }
    const a = mid(from), d = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[side];
    let best: Item | null = null, score = Infinity;
    for (const i of all) { if (i.id === from.id) continue; const c = mid(i), on = (c.x - a.x) * d[0] + (c.y - a.y) * d[1], off = Math.abs((c.x - a.x) * d[1]) + Math.abs((c.y - a.y) * d[0]); if (on <= 1) continue; const s = on + off * 2.2; if (s < score) { score = s; best = i; } }
    if (best) { this.select([best.id]); this.reveal(best); }
  }

  /** Another one beside this one. Shapes get a connector, so that a tree grows by keys alone. */
  beside(from: Item, side: Side, link: boolean) {
    if (this.edit) this.stopEdit();
    const gap = link ? 72 : 20, step = side === 'e' || side === 'w' ? from.w + gap : from.h + gap;
    let x = from.x + (side === 'e' ? step : side === 'w' ? -step : 0), y = from.y + (side === 's' ? step : side === 'n' ? -step : 0);
    // Step aside until the place is free.
    const others = [...this.items.values()].filter((i) => isBox(i) && i.type !== 'frame' && i.id !== from.id).map(straightBox);
    for (let k = 1; k < 40 && others.some((o) => touch(o, { x: x + 4, y: y + 4, w: from.w - 8, h: from.h - 8 })); k++) {
      const n = Math.ceil(k / 2) * (k % 2 ? 1 : -1);
      if (side === 'e' || side === 'w') { if (link) y = from.y + n * (from.h + 20); else x = from.x + (side === 'e' ? 1 : -1) * step * (k + 1); } else if (link) x = from.x + n * (from.w + 20); else y = from.y + (side === 's' ? 1 : -1) * step * (k + 1);
    }
    const n: any = { ...from, id: newItemId(), x, y, z: this.topZ(), r: undefined, g: undefined };
    if ('text' in n) n.text = '';
    this.begin(); this.set(n.id, n);
    if (link) { const back = { n: 's', s: 'n', e: 'w', w: 'e' }[side] as Side; const had = [...(this.ends.get(from.id) ?? [])].map((i) => this.items.get(i) as Link)[0]; const l: Link = { ...this.newLink({ id: from.id, side, x: 0, y: 0 }, { id: n.id, side: back, x: 0, y: 0 }), ...(had ? { route: had.route, line: had.line, sw: had.sw, dash: had.dash, capA: had.capA, capB: had.capB } : {}) }; this.set(l.id, l); }
    this.sel = new Set([n.id]); this.end(); this.reveal(n);
    if (canType(n)) this.startEdit(n.id);
  }
  newLink(a: End, b: End): Link { return { id: newItemId(), type: 'link', x: 0, y: 0, w: 1, h: 1, z: this.topZ(), a, b, route: this.prefs.route, line: 'ink', sw: 2, capA: 'none', capB: 'arrow', text: '' }; }

  /* ---- typing ---- */
  private least = 0;
  startEdit(id: string, cell?: [number, number], o: { all?: boolean } = {}) {
    const it = this.items.get(id);
    if (!it || it.lock || !canType(it)) return;
    if (this.edit) this.stopEdit();
    this.begin();
    this.edit = { id, cell: it.type === 'table' ? cell ?? [0, 0] : undefined, all: o.all };
    this.least = it.h; this.sel = new Set([id]); this.tool = 'select';
    this.mark(this.boxOf(it)); this.all = true; this.tell();
  }
  /** The words that are in the text box now. */
  typedText(): string {
    const it = this.edit && this.items.get(this.edit.id);
    if (!it) return '';
    if (it.type === 'table') return it.cells[this.edit!.cell![0]]?.[this.edit!.cell![1]]?.t ?? '';
    return it.type === 'frame' ? it.title : 'text' in it ? it.text : '';
  }
  typed(text: string) {
    const e = this.edit, it = e && this.items.get(e.id);
    if (!it || !e) return;
    let n: Item;
    if (it.type === 'table') { const [r, c] = e.cell!; n = { ...it, cells: it.cells.map((row, i) => (i === r ? row.map((k, j) => (j === c ? { ...k, t: text } : k)) : row)) }; }
    else if (it.type === 'frame') n = { ...it, title: text };
    else n = { ...it, text } as Item;
    this.set(it.id, grown(n, this.least)); this.send(); this.tell();
  }
  stopEdit() {
    const e = this.edit;
    if (!e) return;
    this.edit = null; this.all = true;
    const it = this.items.get(e.id);
    // A text without words cannot be seen or clicked, so it is not kept.
    if (it?.type === 'text' && !it.text.trim()) this.set(it.id, null);
    this.end();
  }
  /** Tab and Enter in a table. */
  moveCell(dr: number, dc: number) {
    const e = this.edit, t = e && this.items.get(e.id);
    if (!e?.cell || t?.type !== 'table') return;
    let [r, c] = e.cell; c += dc; r += dr;
    if (c >= t.cols.length) { c = 0; r++; }
    if (c < 0) { if (r === 0) return; c = t.cols.length - 1; r--; }
    if (r < 0) return;
    if (r >= t.rows.length) { if (!t.cells[t.rows.length - 1].some((k) => k.t)) { this.stopEdit(); return; } this.set(t.id, this.tableWith(t, 'row', t.rows.length)); }
    this.startEdit(t.id, [r, c], { all: true });
  }
  tableWith(t: TableItem, what: 'row' | 'col', at: number): TableItem {
    if (what === 'row') return fitTable({ ...t, rows: [...t.rows.slice(0, at), 34, ...t.rows.slice(at)], cells: [...t.cells.slice(0, at), t.cols.map(() => ({ t: '' })), ...t.cells.slice(at)] });
    return fitTable({ ...t, cols: [...t.cols.slice(0, at), 140, ...t.cols.slice(at)], cells: t.cells.map((r) => [...r.slice(0, at), { t: '' }, ...r.slice(at)]) });
  }
  tableWithout(t: TableItem, what: 'row' | 'col', at: number): TableItem {
    if (what === 'row') return fitTable({ ...t, rows: t.rows.filter((_, i) => i !== at), cells: t.cells.filter((_, i) => i !== at) });
    return fitTable({ ...t, cols: t.cols.filter((_, i) => i !== at), cells: t.cells.map((r) => r.filter((_, i) => i !== at)) });
  }

  /* ---- connectors ---- */
  way = (l: Link): Way => {
    let w = this.ways.get(l.id);
    if (!w) { w = wayOf(l, this.get, (near) => { const out: Box[] = []; for (const i of this.items.values()) if (i.id !== l.a.id && i.id !== l.b.id && isBox(i) && i.type !== 'frame' && i.type !== 'text') { const b = straightBox(i); if (touch(b, near)) out.push(b); } return out; }); this.ways.set(l.id, w); }
    return w;
  };
  /** All that is painted of an item, shadow and heads included. */
  boxOf(it: Item): Box {
    if (it.type === 'link') { const w = this.way(it), l = wordsLaid(it), b = grow(w.box, 12 + it.sw * 2.6); return l ? union([b, { x: w.mid.x - l.w / 2 - 8, y: w.mid.y - l.h / 2 - 6, w: l.w + 16, h: l.h + 12 }])! : b; }
    if (it.type === 'frame') return { x: it.x - 4, y: it.y - 30 / this.cam.z, w: it.w + 8, h: it.h + 8 + 30 / this.cam.z };
    let b = this.boxes.get(it);
    if (!b) this.boxes.set(it, (b = grow(straightBox(it), 7 + ('sw' in it ? it.sw : 0))));
    return b;
  }
  /** The tight box, for fitting and exporting. */
  bounds(list: Item[] = [...this.items.values()]): Box | null { return union(list.map((i) => (i.type === 'link' ? this.way(i).box : straightBox(i)))); }

  /* ---- camera ---- */
  view(): Box { return { x: this.cam.x, y: this.cam.y, w: this.W / this.cam.z, h: this.H / this.cam.z }; }
  toBoard = (p: Pt): Pt => ({ x: this.cam.x + p.x / this.cam.z, y: this.cam.y + p.y / this.cam.z });
  toScreen = (p: Pt): Pt => ({ x: (p.x - this.cam.x) * this.cam.z, y: (p.y - this.cam.y) * this.cam.z });
  setCam(c: Cam) {
    const z = clamp(c.z, 0.05, 8), d = this.dpr * z;
    // Whole device pixels keep words sharp and let the canvas be shifted instead of painted again.
    this.cam = { x: Math.round(c.x * d) / d, y: Math.round(c.y * d) / d, z };
    this.wake(); clearTimeout(this.flushCam); if (!this.show) this.flushCam = setTimeout(() => this.onCam(this.cam), 400);
  }
  zoomAt(p: Pt, z: number) { z = clamp(z, 0.05, 8); const b = this.toBoard(p); this.setCam({ x: b.x - p.x / z, y: b.y - p.y / z, z }); this.zoomed(); }
  private zoomed() { this.version++; this.subs.forEach((f) => f()); }
  zoomBy(k: number) { this.zoomAt({ x: this.W / 2, y: this.H / 2 }, this.cam.z * k); }
  fitCam(b: Box, pad = 48, most = 1.5): Cam { const z = clamp(Math.min((this.W - 2 * pad) / Math.max(1, b.w), (this.H - 2 * pad) / Math.max(1, b.h)), 0.05, most); return { x: b.x + b.w / 2 - this.W / 2 / z, y: b.y + b.h / 2 - this.H / 2 / z, z }; }
  glide(to: Cam, ms = 200) {
    cancelAnimationFrame(this.anim);
    const calm = document.documentElement.dataset.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (calm || !this.W) { this.setCam(to); this.zoomed(); return; }
    const from = this.cam, t0 = performance.now();
    const cx = (c: Cam) => c.x + this.W / 2 / c.z, cy = (c: Cam) => c.y + this.H / 2 / c.z;
    const go = () => { const t = Math.min(1, (performance.now() - t0) / ms), k = 1 - (1 - t) ** 3, z = from.z * (to.z / from.z) ** k; const f = from.z === to.z ? k : (1 / z - 1 / from.z) / (1 / to.z - 1 / from.z); const x = cx(from) + (cx(to) - cx(from)) * f, y = cy(from) + (cy(to) - cy(from)) * f; this.setCam(t === 1 ? to : { x: x - this.W / 2 / z, y: y - this.H / 2 / z, z }); if (t < 1) this.anim = requestAnimationFrame(go); else this.zoomed(); };
    go();
  }
  goTo(b: Box, zoom = true) { this.glide(zoom ? this.fitCam(b, 60) : { x: b.x + b.w / 2 - this.W / 2 / this.cam.z, y: b.y + b.h / 2 - this.H / 2 / this.cam.z, z: this.cam.z }); }
  reveal(it: Item) { const b = grow(this.boxOf(it), 40 / this.cam.z); if (!holds(this.view(), b)) this.goTo(b, false); }
  fitAll() { const b = this.bounds(); if (b) this.goTo(b); else this.glide({ x: -this.W / 2, y: -this.H / 2, z: 1 }); }
  centre(): Pt { return this.toBoard({ x: this.W / 2, y: this.H / 2 }); }

  /* ---- mounting ---- */
  mount(stage: HTMLElement, base: HTMLCanvasElement, over: HTMLCanvasElement) {
    this.stage = stage; this.base = base; this.over = over;
    const on = <K extends keyof HTMLElementEventMap>(n: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => { stage.addEventListener(n, f as any, o); this.offs.push(() => stage.removeEventListener(n, f as any, o)); };
    on('pointerdown', (e) => this.down(e)); on('pointermove', (e) => this.move(e)); on('pointerup', (e) => this.up(e)); on('pointercancel', (e) => { this.pointers.delete(e.pointerId); if (this.g) { this.g = null; this.cancel(); } });
    on('pointerleave', () => { if (!this.g) { this.hover = null; this.at = null; this.wake(); } });
    on('dblclick', (e) => this.twice(e)); on('wheel', (e) => this.wheel(e), { passive: false });
    on('contextmenu', (e) => { e.preventDefault(); if (this.show) return; const it = this.hit(this.local(e)); if (it && !this.sel.has(it.id)) this.select(this.kin(it)); if (!it) this.select([]); this.onContext(e, it); });
    const ro = new ResizeObserver(() => this.resize()); ro.observe(stage);
    const mo = new MutationObserver(() => { setTimeout(() => { this.look = readLook(stage); this.all = true; this.wake(); }, 0); }); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-light', 'style'] });
    const key = (e: KeyboardEvent) => { if (e.code !== 'Space') return; const t = e.target as HTMLElement; const mine = stage.contains(t) && t.tagName !== 'TEXTAREA' && t.tagName !== 'INPUT'; const s = e.type === 'keydown' && mine; if (mine) e.preventDefault(); if (s !== this.space) { this.space = s; this.cursor(); } };
    window.addEventListener('keydown', key); window.addEventListener('keyup', key);
    this.offs.push(() => ro.disconnect(), () => mo.disconnect(), () => { window.removeEventListener('keydown', key); window.removeEventListener('keyup', key); });
    this.look = readLook(stage); this.resize();
    const fonts = (['ui', 'slab', 'mono'] as const).flatMap((font) => [cssFont(fontOf({ font }, 16)), cssFont(fontOf({ font, bold: true }, 16))]).concat(cssFont(fontOf({ italic: true }, 16)));
    Promise.all(fonts.map((f) => document.fonts.load(f, 'Hg').catch(() => null))).then(() => { forgetWidths(); relayout(); this.ways.clear(); this.all = true; this.wake(); });
  }
  unmount() { this.offs.forEach((f) => f()); this.offs = []; cancelAnimationFrame(this.raf); cancelAnimationFrame(this.anim); clearTimeout(this.flushCam); this.raf = 0; if (this.edit) this.stopEdit(); }
  private resize() {
    const w = this.stage.clientWidth, h = this.stage.clientHeight, d = Math.min(2.5, window.devicePixelRatio || 1);
    if (!w || !h || (w === this.W && h === this.H && d === this.dpr)) return;
    this.W = w; this.H = h; this.dpr = d;
    for (const c of [this.base, this.over]) { c.width = Math.round(w * d); c.height = Math.round(h * d); c.style.width = `${w}px`; c.style.height = `${h}px`; }
    this.all = true; this.setCam(this.cam);
    if (this.show) this.setCam(this.showCam()); else this.zoomed();
    cancelAnimationFrame(this.raf); this.raf = 0; this.frame();
  }

  /* ---- painting ---- */
  mark(b: Box) { this.dirty = this.dirty ? union([this.dirty, b]) : b; }
  repaint() { this.all = true; this.wake(); }
  wake() { if (!this.raf && this.stage) this.raf = requestAnimationFrame(() => { this.raf = 0; this.frame(); }); }
  picture = (it: { file: string }) => {
    let p = this.pics.get(it.file);
    if (!p) {
      const el = new Image(), url = this.pictureUrl(it.file); p = { el, url, state: 'waiting' }; this.pics.set(it.file, p);
      el.onload = () => { p!.state = 'ok'; this.repaint(); }; el.onerror = () => { p!.state = 'gone'; this.repaint(); }; el.src = url;
    }
    return p.state === 'ok' ? p : p.state;
  };
  private frame() {
    if (!this.W) return;
    const t0 = performance.now();
    // Elbows find a new way when something was put into theirs.
    if (this.moved.length) {
      const m = union(this.moved)!;
      for (const i of this.items.values()) if (i.type === 'link' && i.route === 'elbow' && !this.stale.has(i.id)) { const w = this.ways.get(i.id); if (w && touch(grow(w.box, 70), m)) { this.mark(this.boxOf(i)); this.ways.delete(i.id); this.stale.add(i.id); } }
      this.moved = [];
    }
    this.stale.forEach((l) => { const it = this.items.get(l); if (it) this.mark(this.boxOf(it)); }); this.stale.clear();
    const c = this.base.getContext('2d')!, d = this.dpr, was = this.drawnCam;
    if (!was || was.z !== this.cam.z || this.all) this.region(c, null);
    else {
      const sx = Math.round((was.x - this.cam.x) * was.z * d), sy = Math.round((was.y - this.cam.y) * was.z * d), w = this.base.width, h = this.base.height;
      if (sx || sy) {
        if (Math.abs(sx) > w * 0.7 || Math.abs(sy) > h * 0.7) this.region(c, null);
        else {
          c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'copy'; c.drawImage(this.base, sx, sy); c.globalCompositeOperation = 'source-over';
          const px = (x: number, y: number, ww: number, hh: number): Box => ({ x: this.cam.x + x / d / was.z, y: this.cam.y + y / d / was.z, w: ww / d / was.z, h: hh / d / was.z });
          if (sx) this.region(c, sx > 0 ? px(0, 0, sx + 1, h) : px(w + sx - 1, 0, -sx + 1, h));
          if (sy) this.region(c, sy > 0 ? px(0, 0, w, sy + 1) : px(0, h + sy - 1, w, -sy + 1));
          if (this.dirty) this.region(c, this.dirty);
        }
      } else if (this.dirty) this.region(c, this.dirty);
    }
    this.all = false; this.dirty = null; this.drawnCam = this.cam;
    this.front();
    this.frameSubs.forEach((f) => f());
    const ms = performance.now() - t0; this.stats.frames++; this.stats.ms += ms; this.stats.worst = Math.max(this.stats.worst, ms);
  }
  env(): Env { return { look: this.look, way: this.way, picture: this.picture, typing: this.edit, bare: !!this.show }; }
  private region(c: CanvasRenderingContext2D, part: Box | null) {
    const { x, y, z } = this.cam, d = this.dpr, view = this.view();
    c.setTransform(1, 0, 0, 1, 0, 0); c.save();
    let area = view;
    if (part) {
      const x0 = Math.floor((part.x - x) * z * d) - 1, y0 = Math.floor((part.y - y) * z * d) - 1, x1 = Math.ceil((part.x + part.w - x) * z * d) + 1, y1 = Math.ceil((part.y + part.h - y) * z * d) + 1;
      if (x1 < 0 || y1 < 0 || x0 > this.base.width || y0 > this.base.height) { c.restore(); return; }
      c.beginPath(); c.rect(x0, y0, x1 - x0, y1 - y0); c.clip();
      area = { x: x + x0 / z / d, y: y + y0 / z / d, w: (x1 - x0) / z / d, h: (y1 - y0) / z / d };
    }
    const look = this.look;
    c.fillStyle = this.show ? (look.dark ? '#14181B' : '#2B3037') : look.paper; c.fillRect(0, 0, this.base.width, this.base.height);
    if (!this.show) this.ground(c, area);
    c.setTransform(d * z, 0, 0, d * z, -x * z * d, -y * z * d);
    const p = new CanvasPainter(c, z), env = this.env();
    if (this.show) { const f = this.frames()[this.show.at]; if (f) { c.beginPath(); c.rect(f.x, f.y, f.w, f.h); c.clip(); } }
    for (const it of this.list()) {
      if (!touch(this.boxOf(it), area)) continue;
      drawItem(p, it, env);
      if (it.type === 'frame' && !this.show && !(this.edit?.id === it.id)) {
        c.save(); c.setTransform(d, 0, 0, d, 0, 0);
        const s = this.toScreen(it), f = cssFont(fontOf({ font: 'slab' }, 14)); let t = it.title || 'Frame'; const room = Math.max(24, it.w * z);
        if (widthOf(t, f) > room) { while (t.length > 1 && widthOf(`${t}…`, f) > room) t = t.slice(0, -1); t += '…'; }
        c.font = f; c.textBaseline = 'alphabetic'; c.textAlign = 'left'; c.fillStyle = this.sel.has(it.id) ? look.accent : look.ink2; c.fillText(t, s.x + 1, s.y - 8); c.restore();
      }
    }
    c.restore();
  }
  private ground(c: CanvasRenderingContext2D, a: Box) {
    if (this.paper === 'plain') return;
    const { x, y, z } = this.cam, d = this.dpr;
    let step = 24; while (step * z < 15) step *= 4;
    const X0 = Math.floor(a.x / step) * step, Y0 = Math.floor(a.y / step) * step, dark = this.look.dark;
    const sx = (v: number) => Math.round((v - x) * z * d), sy = (v: number) => Math.round((v - y) * z * d);
    if (this.paper === 'dots') {
      c.fillStyle = dark ? '#48525B' : '#C3CBC8'; const r = Math.max(1, Math.round(1.5 * d * Math.min(1.4, Math.max(0.8, z)))), o = Math.floor(r / 2);
      for (let v = Y0; v <= a.y + a.h; v += step) for (let u = X0; u <= a.x + a.w; u += step) c.fillRect(sx(u) - o, sy(v) - o, r, r);
      return;
    }
    const line = Math.max(1, Math.round(d)), W = this.base.width, H = this.base.height;
    for (let v = Y0; v <= a.y + a.h; v += step) { const big = Math.round(v / step) % 5 === 0 && this.paper === 'squares'; c.fillStyle = big ? (dark ? '#3D474F' : '#CFD7D4') : dark ? '#2C343A' : '#E6EBE9'; c.fillRect(0, sy(v), W, line); }
    if (this.paper === 'squares') for (let u = X0; u <= a.x + a.w; u += step) { c.fillStyle = Math.round(u / step) % 5 === 0 ? (dark ? '#3D474F' : '#CFD7D4') : dark ? '#2C343A' : '#E6EBE9'; c.fillRect(sx(u), 0, line, H); }
  }

  /* ---- what lies over the board: outlines, handles, guides ---- */
  selBox(): (Box & { r?: number }) | null {
    const p = this.picked().filter((i) => i.type !== 'link');
    if (!p.length) return null;
    return p.length === 1 ? p[0] : union(p.map(straightBox));
  }
  private handles(): { h: Handle; p: Pt }[] {
    const p = this.picked(), b = this.selBox();
    if (!b || this.tool !== 'select' || this.edit || p.some((i) => i.lock) || this.show) return [];
    const s = corners(b).map(this.toScreen), m = (a: Pt, c: Pt): Pt => ({ x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 });
    const out: { h: Handle; p: Pt }[] = [{ h: 'nw', p: s[0] }, { h: 'ne', p: s[1] }, { h: 'se', p: s[2] }, { h: 'sw', p: s[3] }];
    const w = b.w * this.cam.z, h = b.h * this.cam.z, only = p.length === 1 ? p[0] : null;
    if (w > 44 && !(only?.type === 'image')) out.push({ h: 'n', p: m(s[0], s[1]) }, { h: 's', p: m(s[3], s[2]) });
    if (h > 44 && !(only?.type === 'image')) out.push({ h: 'e', p: m(s[1], s[2]) }, { h: 'w', p: m(s[0], s[3]) });
    if (only?.type === 'text') return [...out.filter((k) => k.h.length === 2 || ((k.h === 'e' || k.h === 'w') && true)), ...(h <= 44 ? [{ h: 'e' as Handle, p: m(s[1], s[2]) }, { h: 'w' as Handle, p: m(s[0], s[3]) }] : []), this.turner(b)];
    if (p.every(canTurn)) out.push(this.turner(b));
    return out;
  }
  private turner(b: Box & { r?: number }): { h: Handle; p: Pt } { const k = 18 / this.cam.z; return { h: 'turn', p: this.toScreen(turn({ x: b.x + b.w + k, y: b.y - k }, mid(b), b.r)) }; }
  /** Dots beside one item: pull a connector out of them, or click for another one. */
  private plugs(): { side: Side; p: Pt }[] {
    const p = this.picked();
    if (p.length !== 1 || this.tool !== 'select' || this.edit || p[0].lock || !['note', 'shape', 'card', 'image'].includes(p[0].type) || (this.g && this.g.k !== 'end') || this.show || Math.min(p[0].w, p[0].h) * this.cam.z < 28) return [];
    const it = p[0], c = this.toScreen(mid(it));
    return SIDES.map((side) => { const s = this.toScreen(sidePoint({ ...it, type: 'note' } as any, side)), l = dist(s, c) || 1; return { side, p: { x: s.x + ((s.x - c.x) / l) * 20, y: s.y + ((s.y - c.y) / l) * 20 } }; });
  }
  private front() {
    const c = this.over.getContext('2d')!, d = this.dpr, { accent, onAccent, brass } = this.look, z = this.cam.z;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.over.width, this.over.height); c.setTransform(d, 0, 0, d, 0, 0);
    if (this.show) return;
    const g = this.g, quad = (pts: Pt[]) => { c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.closePath(); };
    const outline = (it: Item, w: number, colour: string) => {
      c.strokeStyle = colour; c.lineWidth = w; c.setLineDash([]);
      if (it.type === 'link') { c.beginPath(); steps(this.way(it)).map(this.toScreen).forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.globalAlpha = 0.35; c.lineWidth = it.sw * z + 6; c.lineCap = 'round'; c.stroke(); c.globalAlpha = 1; return; }
      quad(corners(it).map(this.toScreen)); c.stroke();
    };
    this.found.forEach((i) => { const it = this.items.get(i); if (it && !this.sel.has(i)) outline(it, 2.5, brass); });
    const pick = this.picked();
    if (this.edit) { const it = this.items.get(this.edit.id); if (it && it.type !== 'frame' && it.type !== 'link') { let b: Item | Box = it; if (it.type === 'table') { const k = cellBox(it, ...this.edit.cell!); b = { ...k, x: it.x + k.x, y: it.y + k.y }; } c.strokeStyle = accent; c.lineWidth = 2; quad(corners(b as Box).map(this.toScreen)); c.stroke(); } }
    else {
      if (this.hover && !g && !this.sel.has(this.hover)) { const it = this.items.get(this.hover); if (it) outline(it, 1.25, accent); }
      if (pick.length < 200) pick.forEach((it) => outline(it, pick.length > 1 ? 1 : 1.75, accent));
      const b = this.selBox();
      if (b && pick.length > 1) { c.strokeStyle = accent; c.lineWidth = 1.5; if (pick.every((i) => i.g?.length)) c.setLineDash([5, 4]); quad(corners(b).map(this.toScreen)); c.stroke(); c.setLineDash([]); }
      if (pick.length === 1 && pick[0].lock) { const p = this.toScreen(corners(pick[0].type === 'link' ? this.way(pick[0]).box : pick[0])[1]); c.fillStyle = accent; c.beginPath(); c.roundRect(p.x - 9, p.y - 9, 18, 18, 4); c.fill(); c.strokeStyle = onAccent; c.lineWidth = 1.6; c.strokeRect(p.x - 4, p.y - 1, 8, 6); c.beginPath(); c.arc(p.x, p.y - 1.5, 2.6, Math.PI, 0); c.stroke(); }
      const knob = (p: Pt, r: number, round: boolean) => { c.beginPath(); if (round) c.arc(p.x, p.y, r, 0, 7); else c.roundRect(p.x - r, p.y - r, 2 * r, 2 * r, 2); c.fillStyle = this.look.dark ? '#171B1F' : '#FFFFFF'; c.fill(); c.strokeStyle = accent; c.lineWidth = 1.5; c.stroke(); };
      if (!g || g.k === 'size' || g.k === 'turn') for (const { h, p } of this.handles()) if (h === 'turn') { knob(p, 6.5, true); c.beginPath(); c.arc(p.x, p.y, 3, 0.6, 5.4); c.lineWidth = 1.3; c.stroke(); } else knob(p, 4, false);
      if (!g) for (const { p } of this.plugs()) { c.beginPath(); c.arc(p.x, p.y, 6, 0, 7); c.fillStyle = accent; c.globalAlpha = 0.9; c.fill(); c.globalAlpha = 1; c.strokeStyle = onAccent; c.lineWidth = 1.5; c.beginPath(); c.moveTo(p.x - 3, p.y); c.lineTo(p.x + 3, p.y); c.moveTo(p.x, p.y - 3); c.lineTo(p.x, p.y + 3); c.stroke(); }
      if (pick.length === 1 && pick[0].type === 'link' && !pick[0].lock) { const w = this.way(pick[0]); knob(this.toScreen(w.pts[0]), 5.5, true); knob(this.toScreen(w.pts[w.pts.length - 1]), 5.5, true); }
    }
    if (g?.k === 'end' || (this.tool === 'link' && !g)) {
      const id = g?.k === 'end' ? g.over : this.hover, it = id ? this.items.get(id) : null;
      if (it && it.type !== 'link') { outline(it, 2, accent); SIDES.forEach((s) => { const p = this.toScreen(sidePoint(it, s)); c.beginPath(); c.arc(p.x, p.y, 4.5, 0, 7); c.fillStyle = accent; c.fill(); }); }
    }
    if (g?.k === 'marquee') { const a = this.toScreen(g.from), b = this.toScreen(g.to); c.fillStyle = accent; c.globalAlpha = 0.1; c.fillRect(a.x, a.y, b.x - a.x, b.y - a.y); c.globalAlpha = 1; c.strokeStyle = accent; c.lineWidth = 1; c.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y); }
    if (g?.k === 'make') { const b = this.dragBox(g.from, g.to, false), a = this.toScreen(b); c.strokeStyle = accent; c.lineWidth = 1.5; c.setLineDash([5, 4]); c.strokeRect(a.x, a.y, b.w * z, b.h * z); c.setLineDash([]); }
    if (g?.k === 'ink' && g.pen.pts.length) {
      c.setTransform(d * z, 0, 0, d * z, -this.cam.x * z * d, -this.cam.y * z * d);
      if (g.shape) drawItem(new CanvasPainter(c, z), g.shape, this.env());
      else { const p = new CanvasPainter(c, z); if (g.hl) p.path((s) => centreInto(s, g.pen.pts), { line: paint(this.prefs.marker, this.look), w: this.prefs.markerW, alpha: this.look.dark ? 0.38 : 0.5 }); else p.path((s) => outlineInto(s, g.pen.pts, this.prefs.penW), { fill: paint(this.prefs.pen, this.look) }); }
      c.setTransform(d, 0, 0, d, 0, 0);
    }
    if ((this.tool === 'eraser') && this.at) { const p = this.toScreen(this.at); c.strokeStyle = this.look.ink2; c.lineWidth = 1.5; c.beginPath(); c.arc(p.x, p.y, 10, 0, 7); c.stroke(); }
    c.strokeStyle = this.look.dark ? '#FF8F85' : '#C0302A'; c.lineWidth = 1;
    for (const q of this.guides) { const a = this.toScreen({ x: q.x0, y: q.y0 }), b = this.toScreen({ x: q.x1, y: q.y1 }); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); if (q.gap) { const v = Math.abs(a.x - b.x) < 1; for (const e of [a, b]) { c.moveTo(e.x - (v ? 4 : 0), e.y - (v ? 0 : 4)); c.lineTo(e.x + (v ? 4 : 0), e.y + (v ? 0 : 4)); } } c.stroke(); }
  }

  /* ---- what is under the pointer ---- */
  local(e: { clientX: number; clientY: number }): Pt { const r = this.stage.getBoundingClientRect(); const k = r.width / (this.W || 1) || 1; return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k }; }
  private onItem(it: Item, p: Pt): 'yes' | 'weak' | null {
    const near = 5 / this.cam.z;
    if (it.type === 'link') { const w = this.way(it), l = wordsLaid(it); if (l && inBox(p, { x: w.mid.x - l.w / 2 - 6, y: w.mid.y - l.h / 2 - 2, w: l.w + 12, h: l.h + 4 })) return 'yes'; if (!inBox(p, w.box, near + it.sw + 4)) return null; const s = steps(w); for (let i = 1; i < s.length; i++) if (distToSegment(p, s[i - 1], s[i]) < near + it.sw / 2 + 2) return 'yes'; return null; }
    const q = turn(p, mid(it), -(it.r ?? 0));
    if (it.type === 'frame') { const t = this.toScreen(it), s = this.toScreen(q), wide = Math.min(Math.max(24, it.w * this.cam.z), widthOf(it.title || 'Frame', cssFont(fontOf({ font: 'slab' }, 14))) + 8); if (s.x >= t.x - 3 && s.x <= t.x + wide && s.y >= t.y - 26 && s.y <= t.y) return 'yes'; return inBox(q, it, near) && !inBox(q, grow(it, -near)) ? 'yes' : inBox(q, it) && this.sel.has(it.id) ? 'weak' : null; }
    if (!inBox(q, it, near)) return null;
    if (it.type === 'ink') { const r = near + it.sw / 2, x = q.x - it.x, y = q.y - it.y, n = it.pts.length; if (n < 6) return 'yes'; for (let i = 3; i < n; i += 3) if (distToSegment({ x, y }, { x: it.pts[i - 3], y: it.pts[i - 2] }, { x: it.pts[i], y: it.pts[i + 1] }) < r) return 'yes'; return null; }
    if (it.type === 'shape' && it.fill === 'none' && !it.text) return inBox(q, grow(it, -near * 1.6)) ? 'weak' : 'yes';
    return 'yes';
  }
  hit(screen: Pt, skip?: string): Item | null {
    const p = this.toBoard(screen), l = this.list();
    let weak: Item | null = null;
    for (let i = l.length - 1; i >= 0; i--) { if (l[i].id === skip) continue; const h = this.onItem(l[i], p); if (h === 'yes') return l[i]; if (h && !weak) weak = l[i]; }
    return weak;
  }
  private handleAt(s: Pt, touchy: boolean): Handle | null { const r = touchy ? 18 : 9; const h = this.handles().filter((k) => dist(k.p, s) < r).sort((a, b) => dist(a.p, s) - dist(b.p, s))[0]; return h?.h ?? null; }
  private edgeOf(s: Pt): { t: TableItem; axis: 'x' | 'y'; i: number } | null {
    const p = this.picked(), t = p.length === 1 && p[0].type === 'table' && !p[0].lock ? p[0] : null;
    if (!t) return null;
    const b = this.toBoard(s), near = 5 / this.cam.z;
    if (!inBox(b, t, 0)) return null;
    let at = t.x; for (let i = 0; i < t.cols.length - 1; i++) { at += t.cols[i]; if (Math.abs(b.x - at) < near) return { t, axis: 'x', i }; }
    at = t.y; for (let i = 0; i < t.rows.length - 1; i++) { at += t.rows[i]; if (Math.abs(b.y - at) < near) return { t, axis: 'y', i }; }
    return null;
  }
  private cursor(s?: Pt) {
    if (!this.stage) return;
    let c = 'default';
    if (this.show) c = 'pointer'; else if (this.g?.k === 'pan') c = 'grabbing'; else if (this.space || this.tool === 'hand') c = 'grab'; else if (this.tool === 'eraser') c = 'none'; else if (this.tool === 'text') c = 'text'; else if (this.tool !== 'select') c = 'crosshair';
    else if (s) {
      const h = this.handleAt(s, false);
      if (h === 'turn') c = 'grab';
      else if (h) { const b = this.selBox()!, a = (({ n: 90, s: 90, e: 0, w: 0, nw: 45, se: 45, ne: 135, sw: 135 }[h] + (b.r ?? 0)) % 180 + 180) % 180; c = a < 22.5 || a >= 157.5 ? 'ew-resize' : a < 67.5 ? 'nwse-resize' : a < 112.5 ? 'ns-resize' : 'nesw-resize'; }
      else if (this.plugs().some((k) => dist(k.p, s) < 10)) c = 'crosshair';
      else { const e = this.edgeOf(s); if (e) c = e.axis === 'x' ? 'col-resize' : 'row-resize'; else if (this.hover) c = 'move'; }
    }
    if (this.stage.style.cursor !== c) this.stage.style.cursor = c;
  }

  /* ---- the pointer ---- */
  private down(e: PointerEvent) {
    const t = e.target as HTMLElement;
    if (t.closest('textarea, input, button')) return;
    const s = this.local(e);
    this.pointers.set(e.pointerId, s);
    if (this.show) return;
    cancelAnimationFrame(this.anim);
    this.stage.focus({ preventScroll: true });
    if (this.edit) this.stopEdit();
    try { this.stage.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    const finger = e.pointerType === 'touch', p = this.toBoard(s);
    this.at = p;
    if (finger && this.pointers.size === 2) { if (this.g) { this.g = null; this.cancel(); } const [a, b] = [...this.pointers.values()]; this.g = { k: 'pinch', d: dist(a, b), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, cam: this.cam }; return; }
    if (e.button === 1 || (e.button === 0 && (this.space || this.tool === 'hand'))) { e.preventDefault(); this.g = { k: 'pan', x: s.x, y: s.y, cam: this.cam }; this.cursor(); return; }
    if (e.button !== 0 || this.g) return;
    const T = this.tool;
    if (T === 'pen' || T === 'marker') { const pen = new Steady(T === 'pen' ? this.prefs.steady : 0.5, e.pointerType === 'pen'); pen.add(p.x, p.y, e.pressure, e.timeStamp, this.cam.z); this.g = { k: 'ink', pen, hl: T === 'marker', still: 0, shape: null, last: s }; this.wake(); return; }
    if (T === 'eraser') { this.begin(); this.g = { k: 'erase', last: p }; this.wipe(p, p); return; }
    if (T === 'link') { const it = this.hit(s); this.pull(it && it.type !== 'link' && it.type !== 'ink' ? this.holdOn(it, s) : { x: p.x, y: p.y }, p); return; }
    if (T !== 'select') { this.g = { k: 'make', tool: T, from: p, to: p }; return; }
    // Select: handles first, then what is under the pointer, then the empty board.
    const h = this.handleAt(s, finger), pick = this.picked();
    if (h) {
      const b = { ...this.selBox()! }, orig = pick.filter((i) => !i.lock); this.begin();
      if (h === 'turn') { const c = mid(b); this.g = { k: 'turn', orig, c, start: Math.atan2(p.y - c.y, p.x - c.x) }; } else this.g = { k: 'size', h, orig, box: { x: b.x, y: b.y, w: b.w, h: b.h, r: (b as any).r }, near: this.neighbours(new Set(this.sel)) };
      return;
    }
    if (pick.length === 1 && pick[0].type === 'link' && !pick[0].lock) { const w = this.way(pick[0]); for (const which of ['b', 'a'] as const) if (dist(this.toScreen(which === 'a' ? w.pts[0] : w.pts[w.pts.length - 1]), s) < (finger ? 18 : 10)) { this.begin(); this.g = { k: 'end', id: pick[0].id, which, over: null, fresh: false, from: p, moved: false }; return; } }
    const plug = this.plugs().find((k) => dist(k.p, s) < (finger ? 16 : 10));
    if (plug) { this.pull({ id: pick[0].id, side: plug.side, x: 0, y: 0 }, p, plug.side); return; }
    const edge = this.edgeOf(s);
    if (edge) { this.begin(); this.g = { k: 'col', id: edge.t.id, axis: edge.axis, i: edge.i, from: p, orig: edge.t }; return; }
    const it = this.hit(s);
    if (!it) { if (finger) { this.select([]); this.g = { k: 'pan', x: s.x, y: s.y, cam: this.cam }; return; } if (!e.shiftKey) { this.inside = null; this.select([]); } this.g = { k: 'marquee', from: p, to: p, had: [...this.sel] }; return; }
    if (this.inside && !it.g?.includes(this.inside)) this.inside = null;
    const kin = this.kin(it);
    if (e.shiftKey) { if (this.sel.has(it.id)) this.sel = new Set([...this.sel].filter((i) => !kin.includes(i))); else kin.forEach((i) => this.sel.add(i)); this.tell(); if (!this.sel.has(it.id)) return; }
    else if (!this.sel.has(it.id)) this.select(kin);
    const moving = this.withInside(this.picked().filter((i) => !i.lock));
    if (!moving.length) return;
    this.g = { k: 'move', from: p, orig: moving, box: union(moving.map((i) => (i.type === 'link' ? this.way(i).box : straightBox(i))))!, near: [], live: false, copy: e.altKey, hit: it.id };
  }
  private pull(a: End, p: Pt, plug?: Side) { this.begin(); const l = this.newLink(a, { x: p.x, y: p.y }); this.set(l.id, l); this.g = { k: 'end', id: l.id, which: 'b', over: null, fresh: true, from: p, plug, moved: false }; }
  /** An end on this item: at a side when the pointer is close to its middle, and free to choose otherwise. */
  private holdOn(it: Item, s: Pt): End { const side = SIDES.find((k) => dist(this.toScreen(sidePoint(it, k)), s) < 14); return { id: it.id, side, x: 0, y: 0 }; }
  private neighbours(not: Set<string>): Box[] { const v = this.view(), out: Box[] = []; for (const i of this.items.values()) if (isBox(i) && !not.has(i.id)) { const b = straightBox(i); if (touch(b, v)) out.push(b); if (out.length > 250) break; } return out; }
  /** Moves a box a little so that it lines up with its neighbours, and remembers the lines to show. */
  private snap(b: Box, near: Box[], free: boolean): Pt {
    this.guides = [];
    if (free) return { x: 0, y: 0 };
    const by = 6 / this.cam.z, out = { x: 0, y: 0 };
    if (this.prefs.snap) {
      for (const [a, s, o, t] of [['x', 'w', 'y', 'h'], ['y', 'h', 'x', 'w']] as const) {
        let best = by, d = 0, with_: { at: number; k: Box } | null = null;
        for (const k of near) for (const m of [0, 0.5, 1]) for (const n of [0, 0.5, 1]) { if ((m === 0.5) !== (n === 0.5)) continue; const v = k[a] + k[s] * n, off = v - (b[a] + b[s] * m); if (Math.abs(off) < best) { best = Math.abs(off); d = off; with_ = { at: v, k }; } }
        // The same gap as between the neighbours.
        const row = near.filter((k) => k[o] < b[o] + b[t] && k[o] + k[t] > b[o]).sort((p, q) => p[a] - q[a]);
        let L: Box | null = null, R: Box | null = null;
        for (const k of row) { if (k[a] + k[s] <= b[a] + by) { if (!L || k[a] + k[s] > L[a] + L[s]) L = k; } else if (k[a] >= b[a] + b[s] - by && (!R || k[a] < R[a])) R = k; }
        const gaps: { off: number; g: [number, number][] }[] = [];
        if (L && R) { const g = (R[a] - L[a] - L[s] - b[s]) / 2; if (g > 0) gaps.push({ off: L[a] + L[s] + g - b[a], g: [[L[a] + L[s], L[a] + L[s] + g], [R[a] - g, R[a]]] }); }
        if (L) { const l = L, LL = row.filter((k) => k[a] + k[s] <= l[a]).pop(); if (LL) { const g = l[a] - LL[a] - LL[s]; gaps.push({ off: l[a] + l[s] + g - b[a], g: [[LL[a] + LL[s], l[a]], [l[a] + l[s], l[a] + l[s] + g]] }); } }
        if (R) { const r = R, RR = row.find((k) => k[a] >= r[a] + r[s]); if (RR) { const g = RR[a] - r[a] - r[s]; gaps.push({ off: r[a] - g - b[s] - b[a], g: [[r[a] - g, r[a]], [r[a] + r[s], RR[a]]] }); } }
        const gap = gaps.filter((g) => Math.abs(g.off) < Math.min(best, by)).sort((p, q) => Math.abs(p.off) - Math.abs(q.off))[0];
        if (gap) { d = gap.off; with_ = null; const c = b[o] + b[t] / 2; for (const [p, q] of gap.g) this.guides.push(a === 'x' ? { x0: p, x1: q, y0: c, y1: c, gap: true } : { x0: c, x1: c, y0: p, y1: q, gap: true }); }
        out[a] = d;
        if (with_) { const lo = Math.min(with_.k[o], b[o]) - 8, hi = Math.max(with_.k[o] + with_.k[t], b[o] + b[t]) + 8; this.guides.push(a === 'x' ? { x0: with_.at, x1: with_.at, y0: lo, y1: hi } : { x0: lo, x1: hi, y0: with_.at, y1: with_.at }); }
      }
    }
    if (this.prefs.grid) { const st = 12; if (!out.x) out.x = Math.round(b.x / st) * st - b.x; if (!out.y) out.y = Math.round(b.y / st) * st - b.y; }
    return out;
  }
  private move(e: PointerEvent) {
    const s = this.local(e), p = this.toBoard(s);
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, s);
    this.at = p;
    const g = this.g;
    if (!g) {
      if (this.show) return;
      const over = this.tool === 'select' || this.tool === 'link' ? this.hit(s)?.id ?? null : null;
      if (over !== this.hover) { this.hover = over; this.wake(); }
      if (this.tool === 'eraser') this.wake();
      this.cursor(s); return;
    }
    const free = e.ctrlKey || e.metaKey;
    switch (g.k) {
      case 'pinch': { const [a, b] = [...this.pointers.values()]; if (!b) return; const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, z = clamp(g.cam.z * (dist(a, b) / (g.d || 1)), 0.05, 8); this.setCam({ x: g.cam.x + g.mid.x / g.cam.z - m.x / z, y: g.cam.y + g.mid.y / g.cam.z - m.y / z, z }); this.zoomed(); return; }
      case 'pan': this.setCam({ x: g.cam.x - (s.x - g.x) / g.cam.z, y: g.cam.y - (s.y - g.y) / g.cam.z, z: g.cam.z }); return;
      case 'marquee': {
        g.to = p; const b = this.dragBox(g.from, p, false), ids = new Set(g.had);
        for (const it of this.items.values()) if (!it.lock && (it.type === 'frame' ? holds(b, it) : it.type === 'link' ? steps(this.way(it)).some((k) => inBox(k, b)) : touch(b, straightBox(it)))) this.kin(it).forEach((i) => ids.add(i));
        if (ids.size !== this.sel.size || [...ids].some((i) => !this.sel.has(i))) { this.sel = ids; this.tell(); } else this.wake();
        return;
      }
      case 'move': {
        if (!g.live) {
          if (dist(g.from, p) * this.cam.z < 4) return;
          g.live = true; this.begin();
          if (g.copy) { const ids = new Map(g.orig.map((i) => [i.id, newItemId()])); let z = this.topZ(); const twins = g.orig.map((i) => { const n: any = { ...i, id: ids.get(i.id), z: z++ }; if (i.type === 'link') { n.a = i.a.id && ids.has(i.a.id) ? { ...i.a, id: ids.get(i.a.id) } : i.a; n.b = i.b.id && ids.has(i.b.id) ? { ...i.b, id: ids.get(i.b.id) } : i.b; } return n as Item; }); twins.forEach((i) => this.set(i.id, i)); g.orig = twins; this.sel = new Set(twins.map((i) => i.id)); }
          g.near = this.neighbours(new Set(g.orig.map((i) => i.id)));
        }
        let dx = p.x - g.from.x, dy = p.y - g.from.y;
        if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        const k = this.snap({ ...g.box, x: g.box.x + dx, y: g.box.y + dy }, g.near, free); dx += k.x; dy += k.y;
        g.orig.forEach((i) => this.set(i.id, shifted(i, dx, dy)));
        return;
      }
      case 'size': this.sizeTo(g, p, e.shiftKey, e.altKey, free); return;
      case 'turn': {
        let a = ((Math.atan2(p.y - g.c.y, p.x - g.c.x) - g.start) * 180) / Math.PI;
        const base = g.orig.length === 1 ? g.orig[0].r ?? 0 : 0, to = base + a, step = e.shiftKey ? 15 : 90, near = Math.round(to / step) * step;
        if (e.shiftKey || (!free && Math.abs(near - to) < 4)) a = near - base;
        g.orig.forEach((i) => { const c = mid(i), n = turn(c, g.c, a); let r = Math.round(((i.r ?? 0) + a) * 10) / 10; r = ((r % 360) + 360) % 360; this.set(i.id, { ...i, x: n.x - i.w / 2, y: n.y - i.h / 2, r: r || undefined }); });
        return;
      }
      case 'end': {
        if (!g.moved && dist(g.from, p) * this.cam.z < 5) return;
        g.moved = true;
        const l = this.items.get(g.id) as Link, it = this.hit(s, g.id), other = g.which === 'a' ? l.b : l.a, ok = it && it.type !== 'link' && it.type !== 'ink' && it.id !== other.id ? it : null;
        g.over = ok?.id ?? null;
        this.set(l.id, { ...l, [g.which]: ok ? this.holdOn(ok, s) : { x: p.x, y: p.y } });
        return;
      }
      case 'ink': {
        const many = e.getCoalescedEvents?.() ?? []; for (const q of many.length ? many : [e]) { const b = this.toBoard(this.local(q)); g.pen.add(b.x, b.y, q.pressure, q.timeStamp, this.cam.z); }
        if (dist(s, g.last) > 3) { g.last = s; if (g.shape) g.shape = null; clearTimeout(g.still); if (!g.hl) g.still = setTimeout(() => this.clean(g), 600); }
        this.wake(); return;
      }
      case 'erase': this.wipe(g.last, p); g.last = p; this.wake(); return;
      case 'make': g.to = p; this.wake(); return;
      case 'col': { const o = g.orig, d = g.axis === 'x' ? p.x - g.from.x : p.y - g.from.y; const next = g.axis === 'x' ? { ...o, cols: o.cols.map((w, i) => (i === g.i ? Math.max(36, w + d) : w)) } : { ...o, rows: o.rows.map((h, i) => (i === g.i ? Math.max(24, h + d) : h)) }; this.set(g.id, fitTable({ ...next })); return; }
    }
  }
  /** The pen was held still at the end of a stroke: make it the shape it was meant to be. */
  private clean(g: Extract<Gesture, { k: 'ink' }>) {
    if (this.g !== g) return;
    const s = guess(g.pen.pts);
    if (!s) return;
    const z = this.topZ(), line = this.prefs.pen, sw = Math.max(1.5, this.prefs.penW * 0.7);
    if (s.kind === 'line') g.shape = { ...this.newLink({ x: s.a!.x, y: s.a!.y }, { x: s.b!.x, y: s.b!.y }), route: 'straight', capB: 'none', line, sw };
    else g.shape = { id: newItemId(), type: 'shape', kind: s.kind, ...s.box, z, text: '', fill: 'none', line, sw } as Shape;
    this.wake();
  }
  private sizeTo(g: Extract<Gesture, { k: 'size' }>, p: Pt, shift: boolean, alt: boolean, free: boolean) {
    const b = g.box, c = mid(b), one = g.orig.length === 1 ? g.orig[0] : null, r = b.r ?? 0;
    let q = turn(p, c, -r);
    const L = g.h.includes('w'), R = g.h.includes('e'), T = g.h.includes('n'), B = g.h.includes('s'), corner = (L || R) && (T || B);
    const keep = corner && (shift !== (g.orig.some((i) => i.type === 'image' || i.type === 'text' || i.type === 'ink') || g.orig.length > 1));
    if (!r && !keep) { const k = this.snap({ x: L || R ? q.x : b.x, y: T || B ? q.y : b.y, w: 0, h: 0 }, g.near, free); if (L || R) q = { ...q, x: q.x + k.x }; if (T || B) q = { ...q, y: q.y + k.y }; this.guides = this.guides.filter((x) => (x.x0 === x.x1 ? L || R : T || B) && !x.gap); } else this.guides = [];
    const min = one?.type === 'text' ? 12 : 16;
    let x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h;
    if (L) x0 = Math.min(q.x, x1 - min); if (R) x1 = Math.max(q.x, x0 + min); if (T) y0 = Math.min(q.y, y1 - min); if (B) y1 = Math.max(q.y, y0 + min);
    if (keep) { const k = Math.max((x1 - x0) / b.w, (y1 - y0) / b.h); if (L) x0 = x1 - b.w * k; else x1 = x0 + b.w * k; if (T) y0 = y1 - b.h * k; else y1 = y0 + b.h * k; }
    if (alt) { const dx = L ? b.x - x0 : x1 - b.x - b.w, dy = T ? b.y - y0 : y1 - b.y - b.h; if (L || R) { x0 = b.x - dx; x1 = b.x + b.w + dx; } if (T || B) { y0 = b.y - dy; y1 = b.y + b.h + dy; } if (x1 - x0 < min || y1 - y0 < min) return; }
    const w = x1 - x0, h = y1 - y0, sx = w / Math.max(1, b.w), sy = h / Math.max(1, b.h);
    if (r) { // keep the opposite corner where it is on the board
      const n = turn({ x: x0 + w / 2, y: y0 + h / 2 }, c, r); x0 = n.x - w / 2; y0 = n.y - h / 2;
    }
    g.orig.forEach((i) => { let n = scaled(i, b, sx, sy, { x: x0, y: y0 }); if (n.type === 'note' || n.type === 'shape') n = grown(n); this.set(i.id, n); });
  }
  private wipe(a: Pt, b: Pt) {
    const r = 10 / this.cam.z;
    for (const it of [...this.items.values()]) {
      if (it.type !== 'ink' || it.lock || !touch(grow(straightBox(it), r + it.sw / 2), boxOf([a, b]))) continue;
      const c = mid(it), A = turn(a, c, -(it.r ?? 0)), B = turn(b, c, -(it.r ?? 0)), n = it.pts.length / 3;
      const near = (i: number) => distToSegment({ x: it.pts[i * 3] + it.x, y: it.pts[i * 3 + 1] + it.y }, A, B) < r + it.sw / 2;
      if (this.prefs.erase === 'whole') {
        let hit = n === 1 && near(0);
        for (let i = 1; i < n && !hit; i++) { const p = { x: it.pts[i * 3 - 3] + it.x, y: it.pts[i * 3 - 2] + it.y }, q = { x: it.pts[i * 3] + it.x, y: it.pts[i * 3 + 1] + it.y }; hit = distToSegment(A, p, q) < r + it.sw / 2 || distToSegment(B, p, q) < r + it.sw / 2 || distToSegment(p, A, B) < r + it.sw / 2; }
        if (hit) this.set(it.id, null);
        continue;
      }
      // Rub out a part: fill in points so that long straight pieces can be cut anywhere.
      const pts: number[] = []; for (let i = 0; i < n; i++) { if (i) { const dx = it.pts[i * 3] - it.pts[i * 3 - 3], dy = it.pts[i * 3 + 1] - it.pts[i * 3 - 2], k = Math.floor(Math.hypot(dx, dy) / (r * 0.7)); for (let j = 1; j <= k; j++) { const t = j / (k + 1); pts.push(it.pts[i * 3 - 3] + dx * t, it.pts[i * 3 - 2] + dy * t, it.pts[i * 3 + 2]); } } pts.push(it.pts[i * 3], it.pts[i * 3 + 1], it.pts[i * 3 + 2]); }
      const runs: number[][] = []; let run: number[] = [], cut = false;
      for (let i = 0; i < pts.length; i += 3) { if (distToSegment({ x: pts[i] + it.x, y: pts[i + 1] + it.y }, A, B) < r + it.sw / 2) { cut = true; if (run.length > 3) runs.push(run); run = []; } else run.push(pts[i], pts[i + 1], pts[i + 2]); }
      if (run.length > 3) runs.push(run);
      if (!cut) continue;
      this.set(it.id, null);
      runs.forEach((k, i) => { const n2 = this.inkFrom(k.map((v, j) => (j % 3 === 0 ? v + it.x : j % 3 === 1 ? v + it.y : v)), it.line, it.sw, it.hl, 0); if (it.r) { const m = mid(n2), t = turn(m, c, it.r); n2.x += t.x - m.x; n2.y += t.y - m.y; n2.r = it.r; } this.set(n2.id, { ...n2, z: it.z + i * 1e-4 }); });
    }
  }
  private inkFrom(abs: number[], line: string, sw: number, hl: boolean | undefined, tolerance: number): Ink {
    const pts = tolerance ? thin(abs, tolerance) : abs, ps: Pt[] = []; for (let i = 0; i < pts.length; i += 3) ps.push({ x: pts[i], y: pts[i + 1] });
    const b = boxOf(ps);
    return { id: newItemId(), type: 'ink', x: b.x, y: b.y, w: Math.max(1, b.w), h: Math.max(1, b.h), z: this.topZ(), pts: pts.map((v, i) => (i % 3 === 0 ? v - b.x : i % 3 === 1 ? v - b.y : v)), line, sw, ...(hl ? { hl } : {}) };
  }
  private dragBox(a: Pt, b: Pt, even: boolean): Box { let w = Math.abs(a.x - b.x), h = Math.abs(a.y - b.y); if (even) w = h = Math.max(w, h); return { x: b.x < a.x ? a.x - w : a.x, y: b.y < a.y ? a.y - h : a.y, w, h }; }
  private up(e: PointerEvent) {
    this.pointers.delete(e.pointerId);
    if (this.show) { if (e.button === 0) this.showStep(this.local(e).x < this.W * 0.25 ? -1 : 1); return; }
    const g = this.g, s = this.local(e), p = this.toBoard(s);
    this.g = null; this.guides = [];
    if (!g) return;
    switch (g.k) {
      case 'pan': case 'pinch': this.cursor(s); this.wake(); return;
      case 'marquee': this.tell(); return;
      case 'move': if (g.live) this.end(); else if (!e.shiftKey && this.sel.size > 1 && !this.items.get(g.hit)?.g?.length) this.select([g.hit]); else this.tell(); return;
      case 'end': {
        const l = this.items.get(g.id) as Link;
        if (g.fresh && !g.moved) { this.cancel(); const from = l.a.id && this.items.get(l.a.id); if (g.plug && from) this.beside(from, g.plug, true); return; }
        if (g.fresh && g.plug && !g.over) { // pulled into the open: another one there
          const from = this.items.get(l.a.id!)!; if (from.type === 'note' || from.type === 'shape') { const n: any = { ...from, id: newItemId(), x: p.x - from.w / 2, y: p.y - from.h / 2, z: this.topZ(), r: undefined, g: undefined, text: '' }; this.set(n.id, n); this.set(l.id, { ...l, b: { id: n.id, x: 0, y: 0 } }); this.sel = new Set([n.id]); this.end(); this.startEdit(n.id); return; }
        }
        this.sel = new Set([g.id]); this.tool = 'select'; this.end(); this.cursor(s); return;
      }
      case 'ink': {
        clearTimeout(g.still);
        this.begin();
        if (g.shape) this.set(g.shape.id, g.shape);
        else { if (!e.shiftKey) g.pen.end(p.x, p.y); const it = this.inkFrom(g.pen.pts, g.hl ? this.prefs.marker : this.prefs.pen, g.hl ? this.prefs.markerW : this.prefs.penW, g.hl, 0.35 / this.cam.z); this.set(it.id, it); }
        this.end(); return;
      }
      case 'make': this.make(g.tool, g.from, p, e.shiftKey); return;
      default: this.end();
    }
  }
  private make(tool: Tool, a: Pt, b: Pt, even: boolean) {
    const drag = dist(a, b) * this.cam.z > 8, box = this.dragBox(a, b, even), z = this.topZ(), id = newItemId(), P = this.prefs;
    let it: Item;
    if (tool === 'note') it = { id, type: 'note', z, text: '', fill: P.note, ...(drag ? { ...box, w: Math.max(60, box.w), h: Math.max(60, box.h) } : { x: a.x - 84, y: a.y - 84, w: 168, h: 168 }) };
    else if (tool === 'text') it = drag && box.w > 30 ? { id, type: 'text', z, text: '', size: 20, x: box.x, y: box.y, w: box.w, h: 26 } : { id, type: 'text', z, text: '', size: 20, auto: true, x: a.x, y: a.y - 13, w: 12, h: 26 };
    else if (tool === 'shape') { const sq = ['star', 'ellipse', 'diamond', 'triangle'].includes(P.shape); const w = sq ? 128 : 160, h = sq ? 112 : 84; it = { id, type: 'shape', kind: P.shape, z, text: '', fill: P.fill, line: P.line, sw: 2, ...(drag ? { ...box, w: Math.max(12, box.w), h: Math.max(12, box.h) } : { x: a.x - w / 2, y: a.y - h / 2, w, h }) }; }
    else if (tool === 'frame') { const n = this.frames().length + 1; it = { id, type: 'frame', z, title: `Frame ${n}`, fill: 'none', n, ...(drag ? { ...box, w: Math.max(80, box.w), h: Math.max(60, box.h) } : { x: a.x - 320, y: a.y - 180, w: 640, h: 360 }) }; }
    else { const cols = drag ? clamp(Math.round(box.w / 140), 1, 12) : 3, rows = drag ? clamp(Math.round(box.h / 34), 2, 30) : 3; it = { ...makeTable(drag ? box : { x: a.x - 210, y: a.y - 51 }, rows, cols), id, z }; }
    this.begin(); this.set(id, it); this.sel = new Set([id]); this.tool = 'select';
    // Text and its words are one step of undo; a note is there first and is then written on.
    if (tool !== 'text') this.end(true);
    this.cursor();
    if (tool === 'frame') this.startEdit(id, undefined, { all: true }); else this.startEdit(id, tool === 'table' ? [0, 0] : undefined);
  }
  private twice(e: MouseEvent) {
    if (this.show || this.tool !== 'select' || (e.target as HTMLElement).closest('textarea, input, button')) return;
    const s = this.local(e), it = this.hit(s), p = this.toBoard(s);
    if (this.handleAt(s, false) || this.plugs().some((k) => dist(k.p, s) < 10)) return;
    if (!it) { if (!this.edit) this.make('text', p, p, false); return; }
    if (it.lock) return;
    if (it.type === 'card') { this.onOpenCard(it); return; }
    if (it.g?.length) { const at = this.inside ? it.g.indexOf(this.inside) : it.g.length; if (at > 0) { this.inside = it.g[at - 1]; this.select(this.kin(it)); if (this.sel.size > 1) return; } }
    if (canType(it)) this.startEdit(it.id, it.type === 'table' ? cellAt(it, p) : undefined);
  }
  private wheel(e: WheelEvent) {
    e.preventDefault();
    if (this.show) return;
    cancelAnimationFrame(this.anim);
    const k = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? this.H : 1;
    if (e.ctrlKey || e.metaKey) { this.zoomAt(this.local(e), this.cam.z * Math.exp(-clamp(e.deltaY * k, -120, 120) * 0.0032)); return; }
    let dx = e.deltaX * k, dy = e.deltaY * k; if (e.shiftKey && !dx) { dx = dy; dy = 0; }
    this.setCam({ x: this.cam.x + dx / this.cam.z, y: this.cam.y + dy / this.cam.z, z: this.cam.z });
  }
  /** Escape: the smallest thing first. Says whether there was one. */
  escape(): boolean {
    if (this.g) { const live = this.g.k; if (live === 'ink') clearTimeout((this.g as any).still); this.g = null; this.guides = []; this.cancel(); return true; }
    if (this.edit) { this.stopEdit(); this.stage.focus({ preventScroll: true }); return true; }
    if (this.show) { this.stopShow(); return true; }
    if (this.tool !== 'select') { this.setTool('select'); return true; }
    if (this.sel.size) { this.inside = null; this.select([]); return true; }
    return false;
  }

  /* ---- the show ---- */
  private back: Cam | null = null;
  private showCam(): Cam { const f = this.frames()[this.show!.at]; return f ? this.fitCam(f, Math.min(this.W, this.H) * 0.03, 8) : this.cam; }
  startShow(at = 0) { if (!this.frames().length) return; if (this.edit) this.stopEdit(); this.sel = new Set(); this.tool = 'select'; this.back = this.cam; this.show = { at }; this.hover = null; this.setCam(this.showCam()); this.repaint(); this.cursor(); this.tell(); }
  showStep(by: number) { if (!this.show) return; const n = this.frames().length, to = this.show.at + by; if (to >= n) { this.stopShow(); return; } if (to < 0) return; this.show = { at: to }; this.setCam(this.showCam()); this.repaint(); this.tell(); }
  stopShow() { if (!this.show) return; this.show = null; if (this.back) this.setCam(this.back); this.repaint(); this.cursor(); this.tell(); }
  /** What a screen reader hears of an item. */
  static say(it: Item) { const w = wordsOf(it).trim(); return w ? `${NAMES[it.type]}: ${w}` : NAMES[it.type]; }
}
export { alignOf, CELL, inkOn, lay, wordsAt };

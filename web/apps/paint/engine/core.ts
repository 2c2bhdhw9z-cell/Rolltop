// The painting itself: pixel surfaces, layers, tiles for undo, and putting the layers together.
// Pixels live in typed arrays (straight alpha). Each surface keeps a canvas of the same size in step, for drawing on the screen.

export interface Rect { x: number; y: number; w: number; h: number }
export interface Point { x: number; y: number }
export const TILE = 64;
export const MAX_SIDE = 8000;
export const MAX_PIXELS = 40_000_000;
export const STEPS = 60;
const HISTORY_BYTES = 700e6;

export const clampRect = (r: Rect, w: number, h: number): Rect | null => {
  const x = Math.max(0, Math.floor(r.x)), y = Math.max(0, Math.floor(r.y));
  const x2 = Math.min(w, Math.ceil(r.x + r.w)), y2 = Math.min(h, Math.ceil(r.y + r.h));
  return x2 > x && y2 > y ? { x, y, w: x2 - x, h: y2 - y } : null;
};
export const union = (a: Rect | null, b: Rect | null): Rect | null => {
  if (!a) return b; if (!b) return a;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};
export const newCanvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
export const ctxOf = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;
let ids = 0;
export const layerId = () => `l${Date.now().toString(36)}${(ids++).toString(36)}`;

export class Surface {
  readonly data: Uint8ClampedArray<ArrayBuffer>; readonly px: Uint32Array; readonly image: ImageData; readonly canvas: HTMLCanvasElement; readonly ctx: CanvasRenderingContext2D;
  /** Grows with every change, so that saving knows what is new. */
  version = 0;
  constructor(readonly w: number, readonly h: number, data?: Uint8ClampedArray<ArrayBuffer>) {
    this.data = data ?? new Uint8ClampedArray(w * h * 4); this.px = new Uint32Array(this.data.buffer, this.data.byteOffset, w * h);
    this.image = new ImageData(this.data, w, h); this.canvas = newCanvas(w, h); this.ctx = ctxOf(this.canvas);
    if (data) this.push();
  }
  /** Copy a part of the pixels to the canvas. */
  push(r?: Rect | null) { this.version++; if (r) this.ctx.putImageData(this.image, 0, 0, r.x, r.y, r.w, r.h); else this.ctx.putImageData(this.image, 0, 0); }
  clone() { return new Surface(this.w, this.h, this.data.slice()); }
  fill(rgb: [number, number, number]) { this.px.fill((255 << 24) | (rgb[2] << 16) | (rgb[1] << 8) | rgb[0]); this.push(); return this; }
  /** The smallest box around everything that is not fully clear. */
  bounds(): Rect | null { return pixelBounds(this.px, this.w, this.h); }
}
export function pixelBounds(px: Uint32Array, w: number, h: number): Rect | null {
  let top = -1, bottom = -1, left = w, right = -1;
  for (let y = 0; y < h; y++) {
    const o = y * w; let a = -1;
    for (let x = 0; x < w; x++) if (px[o + x] >>> 24) { a = x; break; }
    if (a < 0) continue;
    if (top < 0) top = y; bottom = y; if (a < left) left = a;
    for (let x = w - 1; x >= Math.max(a, right + 1); x--) if (px[o + x] >>> 24) { right = x; break; }
    if (a > right) right = a;
  }
  return top < 0 ? null : { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}
export function surfaceFrom(canvas: HTMLCanvasElement) {
  const d = ctxOf(canvas).getImageData(0, 0, canvas.width, canvas.height);
  return new Surface(canvas.width, canvas.height, d.data as Uint8ClampedArray<ArrayBuffer>);
}

export interface TextSpec { text: string; font: string; size: number; bold: boolean; italic: boolean; align: 'left' | 'center' | 'right'; colour: string; x: number; y: number; line: number; outline: number; outlineColour: string }
export interface Layer {
  id: string; name: string; visible: boolean; opacity: number; mode: GlobalCompositeOperation; locked: boolean;
  /** Paint only where there is paint already. */ keepAlpha: boolean;
  /** Show only where the layer below has paint. */ clip: boolean;
  s: Surface; text?: TextSpec;
}
export interface Selection { mask: Uint8Array; b: Rect; id: number; outline?: Path2D | null }
export interface State { w: number; h: number; layers: Layer[]; active: string; sel: Selection | null }

export const MODES: { value: GlobalCompositeOperation; label: string }[] = [
  { value: 'source-over', label: 'Normal' }, { value: 'multiply', label: 'Multiply' }, { value: 'darken', label: 'Darken' }, { value: 'color-burn', label: 'Colour burn' },
  { value: 'screen', label: 'Screen' }, { value: 'lighten', label: 'Lighten' }, { value: 'color-dodge', label: 'Colour dodge' }, { value: 'lighter', label: 'Add' },
  { value: 'overlay', label: 'Overlay' }, { value: 'soft-light', label: 'Soft light' }, { value: 'hard-light', label: 'Hard light' },
  { value: 'difference', label: 'Difference' }, { value: 'exclusion', label: 'Exclusion' },
  { value: 'hue', label: 'Hue' }, { value: 'saturation', label: 'Saturation' }, { value: 'color', label: 'Colour' }, { value: 'luminosity', label: 'Brightness' },
];

/* ---- tiles ---- */

type Tile = Uint32Array | number;
const pack = (t: Uint32Array): Tile => { const v = t[0]; for (let i = 1; i < t.length; i++) if (t[i] !== v) return t; return v; };
const sizeOf = (t: Tile) => (typeof t === 'number' ? 16 : t.byteLength + 64);
function readTile(s: Surface, n: number): Uint32Array {
  const cols = Math.ceil(s.w / TILE), tx = (n % cols) * TILE, ty = Math.floor(n / cols) * TILE, tw = Math.min(TILE, s.w - tx), th = Math.min(TILE, s.h - ty);
  const out = new Uint32Array(tw * th);
  for (let y = 0; y < th; y++) { const o = (ty + y) * s.w + tx; out.set(s.px.subarray(o, o + tw), y * tw); }
  return out;
}
function writeTile(s: Surface, n: number, t: Tile): Rect {
  const cols = Math.ceil(s.w / TILE), tx = (n % cols) * TILE, ty = Math.floor(n / cols) * TILE, tw = Math.min(TILE, s.w - tx), th = Math.min(TILE, s.h - ty);
  for (let y = 0; y < th; y++) { const o = (ty + y) * s.w + tx; if (typeof t === 'number') s.px.fill(t, o, o + tw); else s.px.set(t.subarray(y * tw, y * tw + tw), o); }
  return { x: tx, y: ty, w: tw, h: th };
}
/** Remembers the tiles of a surface before they change. */
export class Tiles {
  map = new Map<number, Tile>(); cols: number; rows: number; bytes = 0;
  constructor(readonly s: Surface) { this.cols = Math.ceil(s.w / TILE); this.rows = Math.ceil(s.h / TILE); }
  /** Call before changing pixels in `r`. `onNew` gets each tile that was not kept yet. */
  touch(r: Rect, onNew?: (x: number, y: number, w: number, h: number) => void) {
    const x1 = Math.max(0, Math.floor(r.x / TILE)), y1 = Math.max(0, Math.floor(r.y / TILE)), x2 = Math.min(this.cols - 1, Math.floor((r.x + r.w - 1) / TILE)), y2 = Math.min(this.rows - 1, Math.floor((r.y + r.h - 1) / TILE));
    for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) {
      const n = y * this.cols + x; if (this.map.has(n)) continue;
      this.map.set(n, readTile(this.s, n)); onNew?.(x * TILE, y * TILE, Math.min(TILE, this.s.w - x * TILE), Math.min(TILE, this.s.h - y * TILE));
    }
  }
  all() { this.touch({ x: 0, y: 0, w: this.s.w, h: this.s.h }); return this; }
  /** Drop what did not change, and squeeze plain tiles. True when something is left. */
  finish() {
    this.bytes = 0;
    for (const [n, t] of this.map) {
      const now = readTile(this.s, n); let same = true;
      if (typeof t === 'number') { for (let i = 0; i < now.length; i++) if (now[i] !== t) { same = false; break; } } else for (let i = 0; i < now.length; i++) if (now[i] !== t[i]) { same = false; break; }
      if (same) { this.map.delete(n); continue; }
      const p = typeof t === 'number' ? t : pack(t); this.map.set(n, p); this.bytes += sizeOf(p);
    }
    return this.map.size > 0;
  }
  /** Exchange the kept tiles with the present ones. Used by both undo and redo. */
  swap(): Rect | null {
    let r: Rect | null = null; this.bytes = 0;
    for (const [n, t] of this.map) { const now = pack(readTile(this.s, n)); const b = writeTile(this.s, n, t); this.map.set(n, now); this.bytes += sizeOf(now); r = union(r, b); }
    if (r) this.s.push(r);
    return r;
  }
}

interface Step { label: string; before: State; after: State; tiles: Tiles[]; bytes: number; merge?: string; at: number }

/** Something drawn on top of the active layer that is not part of it yet (a shape being pulled, moved pixels). */
export interface Draft { layer: string; draw: (ctx: CanvasRenderingContext2D) => void; erase?: boolean }

let selIds = 0;
export function selectionFrom(mask: Uint8Array, w: number, h: number): Selection | null {
  let top = -1, bottom = -1, left = w, right = -1;
  for (let y = 0; y < h; y++) {
    const o = y * w; let a = -1; for (let x = 0; x < w; x++) if (mask[o + x]) { a = x; break; }
    if (a < 0) continue; if (top < 0) top = y; bottom = y; if (a < left) left = a;
    for (let x = w - 1; x >= a; x--) if (mask[o + x]) { if (x > right) right = x; break; }
  }
  return top < 0 ? null : { mask, b: { x: left, y: top, w: right - left + 1, h: bottom - top + 1 }, id: ++selIds };
}

export class Painting {
  state: State; past: Step[] = []; next: Step[] = [];
  flat: HTMLCanvasElement; fctx: CanvasRenderingContext2D; draft: Draft | null = null;
  /** Grows with every change of the picture (not of the view). */
  rev = 0;
  private subs = new Set<() => void>(); private paintSubs = new Set<(r: Rect | null) => void>();
  private tmpA = newCanvas(1, 1); private tmpB = newCanvas(1, 1);
  constructor(state: State) { this.state = state; this.flat = newCanvas(state.w, state.h); this.fctx = ctxOf(this.flat); this.compose(null); }

  get w() { return this.state.w; } get h() { return this.state.h; } get layers() { return this.state.layers; } get sel() { return this.state.sel; }
  get active() { return this.state.layers.find((l) => l.id === this.state.active) ?? this.state.layers[this.state.layers.length - 1]; }
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  onPaint(f: (r: Rect | null) => void) { this.paintSubs.add(f); return () => { this.paintSubs.delete(f); }; }
  getState = () => this.state;
  private tick = 0; getTick = () => this.tick;
  tell() { this.tick++; this.subs.forEach((f) => f()); }

  /* ---- putting the layers together ---- */
  private tmp(c: HTMLCanvasElement, w: number, h: number) { if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); } const x = ctxOf(c); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h); return x; }
  /** Draws the visible layers for the part `r` into `out`, whose origin is at `r`. */
  private stack(out: CanvasRenderingContext2D, r: Rect, ox: number, oy: number, layers = this.layers) {
    const { draft } = this;
    const put = (x: CanvasRenderingContext2D, l: Layer, dx: number, dy: number) => x.drawImage(l.s.canvas, r.x, r.y, r.w, r.h, dx, dy, r.w, r.h);
    /** The layer with its draft in tmpB, or null when the plain canvas will do. */
    const own = (l: Layer, c: HTMLCanvasElement) => {
      if (draft?.layer !== l.id) return null;
      const x = this.tmp(c, r.w, r.h); put(x, l, 0, 0); x.save(); x.beginPath(); x.rect(0, 0, r.w, r.h); x.clip(); x.translate(-r.x, -r.y); draft.draw(x); x.restore(); return c;
    };
    for (let i = 0; i < layers.length; i++) {
      const l = layers[i]; let last = i; while (last + 1 < layers.length && layers[last + 1].clip) last++;
      if (!l.visible) { i = last; continue; }
      if (last > i) {
        const base = this.tmp(this.tmpA, r.w, r.h); const c0 = own(l, this.tmpB); if (c0) base.drawImage(c0, 0, 0, r.w, r.h, 0, 0, r.w, r.h); else put(base, l, 0, 0);
        for (let k = i + 1; k <= last; k++) {
          const c = layers[k]; if (!c.visible || !c.opacity) continue;
          const t = own(c, this.tmpB) ? ctxOf(this.tmpB) : this.tmp(this.tmpB, r.w, r.h); if (draft?.layer !== c.id) put(t, c, 0, 0);
          t.save(); t.setTransform(1, 0, 0, 1, 0, 0); t.globalCompositeOperation = 'destination-in'; if (draft?.layer === l.id) { t.drawImage(this.tmpA, 0, 0, r.w, r.h, 0, 0, r.w, r.h); } else put(t, l, 0, 0); t.restore();
          base.globalAlpha = c.opacity; base.globalCompositeOperation = c.mode; base.drawImage(this.tmpB, 0, 0, r.w, r.h, 0, 0, r.w, r.h); base.globalAlpha = 1; base.globalCompositeOperation = 'source-over';
        }
        out.globalAlpha = l.opacity; out.globalCompositeOperation = l.mode; out.drawImage(this.tmpA, 0, 0, r.w, r.h, ox, oy, r.w, r.h); i = last; continue;
      }
      out.globalAlpha = l.opacity; out.globalCompositeOperation = l.mode;
      const c = own(l, this.tmpB); if (c) out.drawImage(c, 0, 0, r.w, r.h, ox, oy, r.w, r.h); else put(out, l, ox, oy);
    }
    out.globalAlpha = 1; out.globalCompositeOperation = 'source-over';
  }
  /** Work out the picture again for a part (or all of it) and tell the view. */
  compose(rects: Rect | Rect[] | null) {
    if (this.flat.width !== this.w || this.flat.height !== this.h) { this.flat.width = this.w; this.flat.height = this.h; rects = null; }
    const list = rects === null ? [{ x: 0, y: 0, w: this.w, h: this.h }] : Array.isArray(rects) ? rects : [rects]; let all: Rect | null = null;
    for (const q of list) { const r = clampRect(q, this.w, this.h); if (!r) continue; this.fctx.clearRect(r.x, r.y, r.w, r.h); this.stack(this.fctx, r, r.x, r.y); all = union(all, r); }
    if (all) this.paintSubs.forEach((f) => f(rects === null ? null : all));
  }
  /** All of it as a new canvas, over a colour when given. */
  render(paper?: string, layers?: Layer[]) { const c = newCanvas(this.w, this.h), x = ctxOf(c); if (layers) this.stack(x, { x: 0, y: 0, w: this.w, h: this.h }, 0, 0, layers); else x.drawImage(this.flat, 0, 0); if (paper) { x.globalCompositeOperation = 'destination-over'; x.fillStyle = paper; x.fillRect(0, 0, this.w, this.h); } return c; }

  /* ---- changes and undo ---- */
  /** One change. `next` is the new structure; `tiles` are pixels that were changed in place. */
  commit(label: string, next: Partial<State>, tiles: Tiles[] = [], o: { merge?: string; keepView?: boolean } = {}) {
    const before = this.state, after = { ...before, ...next }; const used = tiles.filter((t) => t.finish()); this.state = after;
    const last = this.past[this.past.length - 1], t = performance.now();
    if (o.merge && last?.merge === o.merge && t - last.at < 1500 && !used.length && !this.next.length) { last.after = after; last.at = t; }
    else if (used.length || Object.keys(next).length) {
      const old = new Set(before.layers.map((l) => l.s)); let bytes = used.reduce((n, x) => n + x.bytes, 0);
      const now = new Set(after.layers.map((l) => l.s)); for (const s of old) if (!now.has(s)) bytes += s.data.byteLength * 2; if (before.sel && before.sel !== after.sel) bytes += before.sel.mask.byteLength;
      this.past.push({ label, before, after, tiles: used, bytes, merge: o.merge, at: t }); this.next = []; this.trim();
    }
    this.rev++; if (!o.keepView) this.compose(null); this.tell();
  }
  private trim() {
    if (this.past.length > STEPS) this.past.splice(0, this.past.length - STEPS);
    let sum = 0; for (let i = this.past.length - 1; i >= 0; i--) { sum += this.past[i].bytes; if (sum > HISTORY_BYTES && i < this.past.length - 4) { this.past.splice(0, i + 1); break; } }
  }
  /** Set something that is not worth an undo step (which layer is active). */
  quiet(next: Partial<State>) { this.state = { ...this.state, ...next }; this.tell(); }
  private step(from: Step[], to: Step[], undo: boolean) {
    const s = from.pop(); if (!s) return null; let r: Rect | null = null; const whole = s.before.layers !== s.after.layers || s.before.w !== s.after.w || s.before.h !== s.after.h;
    for (const t of undo ? [...s.tiles].reverse() : s.tiles) r = union(r, t.swap());
    this.state = undo ? s.before : s.after; s.merge = undefined; to.push(s); this.rev++; if (whole) this.compose(null); else if (r) this.compose(r); this.tell(); return s.label;
  }
  undo = () => this.step(this.past, this.next, true);
  redo = () => this.step(this.next, this.past, false);

  /* ---- layers ---- */
  patchLayer(id: string, p: Partial<Layer>, label = 'Change layer', merge?: string) { this.commit(label, { layers: this.layers.map((l) => (l.id === id ? { ...l, ...p } : l)) }, [], { merge }); }
  freshName(base = 'Layer') { let n = 1; while (this.layers.some((l) => l.name === `${base} ${n}`)) n++; return `${base} ${n}`; }
  make(o: Partial<Layer> = {}): Layer { return { id: layerId(), name: this.freshName(), visible: true, opacity: 1, mode: 'source-over', locked: false, keepAlpha: false, clip: false, s: o.s ?? new Surface(this.w, this.h), ...o }; }
  insert(l: Layer, label = 'New layer', aboveId = this.state.active) { const i = this.layers.findIndex((x) => x.id === aboveId); const list = [...this.layers]; list.splice(i < 0 ? list.length : i + 1, 0, l); this.commit(label, { layers: list, active: l.id }); return l; }
  remove(id: string) { const i = this.layers.findIndex((l) => l.id === id); if (i < 0 || this.layers.length < 2) return; const list = this.layers.filter((l) => l.id !== id); if (i === 0 && list[0].clip) list[0] = { ...list[0], clip: false }; this.commit('Delete layer', { layers: list, active: this.state.active === id ? list[Math.max(0, i - 1)].id : this.state.active }); }
  duplicate(id: string) { const l = this.layers.find((x) => x.id === id)!; return this.insert({ ...l, id: layerId(), name: `${l.name.replace(/ copy( \d+)?$/, '')} copy`, s: l.s.clone() }, 'Duplicate layer', id); }
  move(id: string, to: number) { const i = this.layers.findIndex((l) => l.id === id); to = Math.max(0, Math.min(this.layers.length - 1, to)); if (i < 0 || i === to) return; const list = [...this.layers]; const [l] = list.splice(i, 1); list.splice(to, 0, l); if (list[0].clip) list[0] = { ...list[0], clip: false }; this.commit('Move layer', { layers: list }); }
  mergeDown(id: string) {
    const i = this.layers.findIndex((l) => l.id === id); if (i < 1) return; const a = this.layers[i - 1], b = this.layers[i];
    const c = newCanvas(this.w, this.h); const both = a.clip && !b.clip ? [{ ...a, clip: false, opacity: a.opacity, visible: true }, b] : [{ ...a, opacity: 1, mode: 'source-over' as const, visible: true, clip: false }, { ...b, visible: true, clip: b.clip && !a.clip }];
    this.stack(ctxOf(c), { x: 0, y: 0, w: this.w, h: this.h }, 0, 0, both); const s = surfaceFrom(c); const list = [...this.layers]; list.splice(i - 1, 2, { ...a, s, text: undefined, visible: true, opacity: a.clip && !b.clip ? 1 : a.opacity }); this.commit('Merge down', { layers: list, active: a.id });
  }
  flatten() { const s = surfaceFrom(this.render()); const l = this.make({ s, name: 'Picture' }); this.commit('Merge all', { layers: [l], active: l.id }); }
  /** Replace the pixels of a layer with new ones of the same size. */
  replace(id: string, data: Uint8ClampedArray<ArrayBuffer>, label: string) { const l = this.layers.find((x) => x.id === id)!; const t = new Tiles(l.s).all(); l.s.data.set(data); l.s.push(); this.commit(label, l.text ? { layers: this.layers.map((x) => (x === l ? { ...l, text: undefined } : x)) } : {}, [t]); }
  select(mask: Uint8Array | null, label = 'Select') { const sel = mask && selectionFrom(mask, this.w, this.h); if (!sel && !this.sel) return; this.commit(label, { sel }, [], { keepView: true }); }
}

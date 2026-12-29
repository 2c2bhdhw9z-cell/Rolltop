// Strokes. A stroke lays dabs into a coverage buffer; the pixels are then worked out from the layer as it was before the stroke,
// so opacity never builds up by accident. Smudge and soften work on the pixels directly.
import { clampRect, TILE, Tiles, type Layer, type Painting, type Rect, type Surface } from './core';
import { grain, GRAIN, TIP, tipOf, type GrainId } from './grain';

export interface Brush {
  id: string; name: string; tip: 'round' | 'flat' | 'bristle' | 'spray';
  size: number; soft: number; opacity: number; flow: number; spacing: number;
  grain: number; grainId: GrainId; angle: number; ratio: number; follow: boolean; scatter: number;
  /** How much pressure does to size and strength, 0..1. */ pSize: number; pFlow: number;
  /** Steadies the hand, 0..1. */ steady: number;
  /** Keeps spraying while held still. */ air: boolean;
  own?: boolean;
}
export type Kind = 'paint' | 'erase' | 'clone' | 'smudge' | 'soften' | 'lighten' | 'darken';
export interface Sym { on: boolean; kind: 'across' | 'down' | 'both' | 'turn' | 'kaleido'; parts: number; x: number; y: number }
export interface StrokeOptions { kind: Kind; brush: Brush; colour: [number, number, number]; sym?: Sym | null; from?: { dx: number; dy: number; data: Uint8ClampedArray }; strength?: number; mouse: boolean }

const falloff = (() => { const t = new Float32Array(1025); for (let i = 0; i <= 1024; i++) { const x = i / 1024; t[i] = (1 - x * x) * (1 - x * x) * (1 + x * x * 0.6); } return t; })();

/** The copies of a point that the symmetry asks for: [a, b, c, d, e, f] as in a canvas transform. */
export function copies(s: Sym | null | undefined): number[][] {
  if (!s?.on) return [[1, 0, 0, 1, 0, 0]]; const { x, y } = s;
  if (s.kind === 'across') return [[1, 0, 0, 1, 0, 0], [-1, 0, 0, 1, 2 * x, 0]];
  if (s.kind === 'down') return [[1, 0, 0, 1, 0, 0], [1, 0, 0, -1, 0, 2 * y]];
  if (s.kind === 'both') return [[1, 0, 0, 1, 0, 0], [-1, 0, 0, 1, 2 * x, 0], [1, 0, 0, -1, 0, 2 * y], [-1, 0, 0, -1, 2 * x, 2 * y]];
  const out: number[][] = [], n = Math.max(2, s.parts);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a); out.push([c, q, -q, c, x - c * x + q * y, y - q * x - c * y]);
    if (s.kind === 'kaleido') { const m = [-c, -q, -q, c]; out.push([m[0], m[1], m[2], m[3], x - m[0] * x - m[2] * y, y - m[1] * x - m[3] * y]); }
  }
  return out;
}

const shared: { base?: Uint8ClampedArray<ArrayBuffer>; cover?: Float32Array; n: number } = { n: 0 };
function buffers(n: number) { if (shared.n !== n) { shared.base = new Uint8ClampedArray(n * 4); shared.cover = new Float32Array(n); shared.n = n; } return { base: shared.base!, cover: shared.cover! }; }

export class Stroke {
  readonly s: Surface; readonly tiles: Tiles; private base: Uint8ClampedArray; private basePx: Uint32Array; private cover: Float32Array; private sel: Uint8Array | null; private dirty = new Set<number>();
  private maps: number[][]; private carry = 0; private last: { x: number; y: number; p: number } | null = null; private mid: { x: number; y: number; p: number } | null = null; private sm: { x: number; y: number; p: number } | null = null;
  private target: { x: number; y: number; p: number } | null = null; private dir = 0; private hasDir = false; private speed = 0; private lastT = 0; private smudges: ({ buf: Float32Array; d: number } | null)[]; private seed = 1; travelled = 0;
  constructor(readonly p: Painting, readonly layer: Layer, readonly o: StrokeOptions) {
    this.s = layer.s; this.tiles = new Tiles(this.s); const b = buffers(this.s.w * this.s.h); this.base = b.base; this.basePx = new Uint32Array(b.base.buffer, 0, this.s.w * this.s.h); this.cover = b.cover; this.sel = p.sel?.mask ?? null; this.maps = copies(o.sym); this.smudges = this.maps.map(() => null);
  }
  private rand() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
  private keep(r: Rect) {
    const { w } = this.s;
    this.tiles.touch(r, (x, y, tw, th) => { for (let j = 0; j < th; j++) { const o = (y + j) * w + x; this.basePx.set(this.s.px.subarray(o, o + tw), o); this.cover.fill(0, o, o + tw); } });
  }

  /* ---- the path ---- */
  /** `p` is pressure 0..1, `t` milliseconds. */
  add(x: number, y: number, p: number, t: number) {
    const { brush } = this.o;
    if (this.o.mouse) { // no pen: a quick hand makes a lighter line
      if (this.target) { const v = Math.hypot(x - this.target.x, y - this.target.y) / Math.max(1, t - this.lastT); this.speed += (v - this.speed) * 0.25; }
      p = 0.62 / (1 + this.speed * 0.28) + 0.2;
    }
    this.lastT = t; this.target = { x, y, p };
    if (!this.sm) { this.sm = { x, y, p }; this.mid = this.last = { ...this.sm }; this.dab(x, y, p); return; }
    const k = 1 - brush.steady * 0.93; const q = { x: this.sm.x + (x - this.sm.x) * k, y: this.sm.y + (y - this.sm.y) * k, p: this.sm.p + (p - this.sm.p) * Math.min(k, 0.5) };
    this.curve(q); this.sm = q;
  }
  /** Curves through the middle of each pair of points, so corners of the input do not show. */
  private curve(q: { x: number; y: number; p: number }) {
    const c = this.last!, a = this.mid!, m = { x: (c.x + q.x) / 2, y: (c.y + q.y) / 2, p: (c.p + q.p) / 2 }; const len = Math.hypot(c.x - a.x, c.y - a.y) + Math.hypot(m.x - c.x, m.y - c.y);
    const n = Math.max(1, Math.min(200, Math.ceil(len / 2))); let px = a.x, py = a.y, pp = a.p;
    for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t, x = u * u * a.x + 2 * u * t * c.x + t * t * m.x, y = u * u * a.y + 2 * u * t * c.y + t * t * m.y, p = u * u * a.p + 2 * u * t * c.p + t * t * m.p; this.line(px, py, pp, x, y, p); px = x; py = y; pp = p; }
    this.mid = m; this.last = q;
  }
  private line(x1: number, y1: number, p1: number, x2: number, y2: number, p2: number) {
    const d = Math.hypot(x2 - x1, y2 - y1); if (!d) return; this.dir = Math.atan2(y2 - y1, x2 - x1); this.hasDir = true; this.travelled += d; let at = this.carry;
    while (at <= d) { const t = at / d, p = p1 + (p2 - p1) * t; this.dab(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, p); at += this.gap(p); }
    this.carry = at - d;
  }
  private gap(p: number) { return Math.max(0.6, this.o.brush.spacing * 2 * this.radius(p) * (this.o.brush.tip === 'round' ? 1 : Math.max(0.35, this.o.brush.ratio))); }
  private radius(p: number) { const { size, pSize } = this.o.brush; return Math.max(0.3, (size / 2) * (1 - pSize + pSize * Math.min(1.15, p * 1.35))); }
  /** A straight piece to this point, for Shift and the click-to-click line. */
  lineTo(x: number, y: number, p: number) { if (!this.sm) { this.add(x, y, p, 0); return; } const a = this.sm; this.line(a.x, a.y, a.p, x, y, p); this.sm = { x, y, p }; this.mid = this.last = { ...this.sm }; }
  /** Once per frame while held still: air brushes go on, and a steadied line catches up. */
  hold() { if (!this.sm || !this.target) return false; const { brush } = this.o; if (brush.air) { this.dab(this.sm.x, this.sm.y, this.sm.p); return true; } if (brush.steady > 0.05 && Math.hypot(this.target.x - this.sm.x, this.target.y - this.sm.y) > 0.7) { this.add(this.target.x, this.target.y, this.target.p, this.lastT + 16); return true; } return false; }
  end() { if (!this.sm || !this.mid) return; const t = this.target!; if (this.o.brush.steady > 0.05) { this.curve({ ...t }); } const m = this.mid!, l = this.last!; this.line(m.x, m.y, m.p, l.x, l.y, l.p); }

  /* ---- one dab ---- */
  private dab(x: number, y: number, p: number) {
    const { brush: b, kind } = this.o; const R = this.radius(p); let flow = b.flow * (1 - b.pFlow + b.pFlow * Math.min(1, p * 1.3)); if (b.air) flow *= 0.5;
    if (b.scatter) { const a = this.rand() * 6.283, d = Math.sqrt(this.rand()) * b.scatter * R * 2; x += Math.cos(a) * d; y += Math.sin(a) * d; }
    let ang = (b.angle * Math.PI) / 180 + (b.follow && this.hasDir ? this.dir : 0); if (b.tip === 'spray') ang = this.rand() * 6.283;
    for (let i = 0; i < this.maps.length; i++) {
      const m = this.maps[i], dx = m[0] * x + m[2] * y + m[4], dy = m[1] * x + m[3] * y + m[5]; const flip = m[0] * m[3] - m[1] * m[2] < 0; const turn = Math.atan2(m[1], m[0]); const a = flip ? turn - ang + (0) : ang + turn;
      if (kind === 'smudge') this.smudge(i, dx, dy, R); else if (kind === 'soften') this.soften(dx, dy, R); else this.lay(dx, dy, R, a, flow, flip);
    }
  }
  private lay(cx: number, cy: number, R: number, ang: number, flow: number, flip: boolean) {
    const { brush: b } = this.o, { w, h } = this.s, box = clampRect({ x: cx - R - 1, y: cy - R - 1, w: 2 * R + 3, h: 2 * R + 3 }, w, h); if (!box) return; this.keep(box); this.mark(box);
    const cover = this.cover, build = b.flow < 0.995 || b.air, cos = Math.cos(ang), sin = Math.sin(ang), ry = b.tip === 'flat' ? Math.max(0.06, b.ratio) : b.tip === 'round' ? b.ratio : 1;
    const inner = Math.min(0.98, 1 - b.soft), hard = b.soft < 0.02, g = b.grain > 0.01 ? grain(b.grainId) : null, gk = b.grain, gs = 1 / (1 - gk * 0.55); const tip = b.tip === 'bristle' || b.tip === 'spray' ? tipOf(b.tip) : null; const small = R < 1 ? R : 1; const edge = Math.max(R, 1);
    for (let y = box.y; y < box.y + box.h; y++) {
      let o = y * w + box.x; const py = y + 0.5 - cy; const gy = (y & (GRAIN - 1)) * GRAIN;
      for (let x = box.x; x < box.x + box.w; x++, o++) {
        const px = x + 0.5 - cx; let u = px * cos + py * sin, v = (-px * sin + py * cos) / ry; if (flip) v = -v; let a: number;
        if (tip) { const tx = ((u / R + 1) * 0.5 * TIP) | 0, ty = ((v / R + 1) * 0.5 * TIP) | 0; if (tx < 0 || ty < 0 || tx >= TIP || ty >= TIP) continue; a = tip[ty * TIP + tx]; if (!a) continue; }
        else if (b.tip === 'flat') { const du = edge - Math.abs(u) + 0.5, dv = (edge - Math.abs(v)) * ry + 0.5; if (du <= 0 || dv <= 0) continue; a = (du < 1 ? du : 1) * (dv < 1 ? dv : 1); }
        else { const d2 = u * u + v * v; if (hard) { const d = edge - Math.sqrt(d2) + 0.5; if (d <= 0) continue; a = d < 1 ? d : 1; } else { const t = Math.sqrt(d2) / (R + 0.5); if (t >= 1) continue; a = t <= inner ? 1 : falloff[(((t - inner) / (1 - inner)) * 1024) | 0]; } a *= small; }
        a *= flow; if (g) { a = (a - g[gy + (x & (GRAIN - 1))] * gk) * gs; if (a <= 0) continue; if (a > 1) a = 1; }
        const c = cover[o]; if (build) cover[o] = c + (1 - c) * a; else if (a > c) cover[o] = a;
      }
    }
  }
  private mark(r: Rect) { const { cols } = this.tiles; for (let y = Math.floor(r.y / TILE); y <= Math.floor((r.y + r.h - 1) / TILE); y++) for (let x = Math.floor(r.x / TILE); x <= Math.floor((r.x + r.w - 1) / TILE); x++) this.dirty.add(y * cols + x); }

  /** Drag the paint along. The finger carries a little of what it has touched. */
  private smudge(i: number, cx: number, cy: number, R: number) {
    const { w, h, data } = this.s, d = Math.ceil(R * 2) + 2, x0 = Math.round(cx - d / 2), y0 = Math.round(cy - d / 2); const st = 0.35 + 0.63 * (this.o.strength ?? 0.7) * this.o.brush.opacity; const inner = 1 - Math.max(0.15, this.o.brush.soft);
    let m = this.smudges[i]; const fresh = !m || m.d !== d; if (fresh) m = this.smudges[i] = { buf: new Float32Array(d * d * 4), d }; const buf = m!.buf;
    const box = clampRect({ x: x0, y: y0, w: d, h: d }, w, h); if (!box) { this.smudges[i] = null; return; } this.keep(box); this.mark(box);
    for (let y = 0; y < d; y++) for (let x = 0; x < d; x++) {
      const X = Math.max(0, Math.min(w - 1, x0 + x)), Y = Math.max(0, Math.min(h - 1, y0 + y)), o = (Y * w + X) * 4, k = (y * d + x) * 4; const A = data[o + 3] / 255, r = data[o] * A, g = data[o + 1] * A, b = data[o + 2] * A;
      if (fresh) { buf[k] = r; buf[k + 1] = g; buf[k + 2] = b; buf[k + 3] = A; continue; }
      const px = X + 0.5 - cx, py = Y + 0.5 - cy, t = Math.sqrt(px * px + py * py) / R; const tip = t >= 1 ? 0 : t <= inner ? 1 : falloff[(((t - inner) / (1 - inner)) * 1024) | 0];
      if (tip > 0 && X === x0 + x && Y === y0 + y) {
        const f = tip * st * (this.sel ? this.sel[Y * w + X] / 255 : 1); const nr = r + (buf[k] - r) * f, ng = g + (buf[k + 1] - g) * f, nb = b + (buf[k + 2] - b) * f, na = A + (buf[k + 3] - A) * f;
        if (na > 0.002) { data[o] = nr / na; data[o + 1] = ng / na; data[o + 2] = nb / na; if (!this.layer.keepAlpha) data[o + 3] = na * 255; } else if (!this.layer.keepAlpha) data[o + 3] = 0;
        const back = 1 - st * 0.96; buf[k] += (nr - buf[k]) * back; buf[k + 1] += (ng - buf[k + 1]) * back; buf[k + 2] += (nb - buf[k + 2]) * back; buf[k + 3] += (na - buf[k + 3]) * back;
      } else { buf[k] += (r - buf[k]) * 0.3; buf[k + 1] += (g - buf[k + 1]) * 0.3; buf[k + 2] += (b - buf[k + 2]) * 0.3; buf[k + 3] += (A - buf[k + 3]) * 0.3; }
    }
  }
  /** Mix every pixel under the tip with its neighbours. */
  private soften(cx: number, cy: number, R: number) {
    const { w, h, data } = this.s, box = clampRect({ x: cx - R, y: cy - R, w: 2 * R + 1, h: 2 * R + 1 }, w, h); if (!box) return; this.keep(box); this.mark(box); const st = (this.o.strength ?? 0.7) * this.o.brush.opacity, inner = 1 - Math.max(0.2, this.o.brush.soft);
    const W = box.w + 2, H = box.h + 2, a = new Float32Array(W * H * 4); const step = Math.max(1, Math.round(R / 24));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const X = Math.max(0, Math.min(w - 1, box.x + (x - 1))), Y = Math.max(0, Math.min(h - 1, box.y + (y - 1))), o = (Y * w + X) * 4, k = (y * W + x) * 4, A = data[o + 3] / 255; a[k] = data[o] * A; a[k + 1] = data[o + 1] * A; a[k + 2] = data[o + 2] * A; a[k + 3] = A; }
    const at = (x: number, y: number) => (Math.max(0, Math.min(H - 1, y)) * W + Math.max(0, Math.min(W - 1, x))) * 4;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const X = box.x + x - 1, Y = box.y + y - 1, px = X + 0.5 - cx, py = Y + 0.5 - cy, t = Math.sqrt(px * px + py * py) / R; if (t >= 1) continue; const f = (t <= inner ? 1 : falloff[(((t - inner) / (1 - inner)) * 1024) | 0]) * st * (this.sel ? this.sel[Y * w + X] / 255 : 1); if (f <= 0.003) continue;
      const k = (y * W + x) * 4, l = at(x - step, y), r = at(x + step, y), u = at(x, y - step), d = at(x, y + step), q1 = at(x - step, y - step), q2 = at(x + step, y - step), q3 = at(x - step, y + step), q4 = at(x + step, y + step);
      const v = [0, 0, 0, 0]; for (let c = 0; c < 4; c++) { const m = (a[k + c] * 4 + (a[l + c] + a[r + c] + a[u + c] + a[d + c]) * 2 + a[q1 + c] + a[q2 + c] + a[q3 + c] + a[q4 + c]) / 16; v[c] = a[k + c] + (m - a[k + c]) * f; }
      const o = (Y * w + X) * 4, na = v[3]; if (na > 0.002) { data[o] = v[0] / na; data[o + 1] = v[1] / na; data[o + 2] = v[2] / na; } if (!this.layer.keepAlpha) data[o + 3] = na * 255;
    }
  }

  /** Turn the coverage of this frame into pixels. Returns the changed parts. */
  flush(): Rect[] {
    if (!this.dirty.size) return []; const { w, h } = this.s, { cols } = this.tiles; const direct = this.o.kind === 'smudge' || this.o.kind === 'soften'; const list = [...this.dirty].sort((a, b) => a - b); this.dirty.clear(); const out: Rect[] = [];
    for (const n of list) {
      const x = (n % cols) * TILE, y = Math.floor(n / cols) * TILE, r = { x, y, w: Math.min(TILE, w - x), h: Math.min(TILE, h - y) }; if (!direct) this.resolve(r);
      const l = out[out.length - 1]; if (l && l.y === r.y && l.x + l.w === r.x) l.w += r.w; else out.push(r);
    }
    for (const r of out) this.s.push(r); return out;
  }
  private resolve(r: Rect) {
    const { w } = this.s, data = this.s.data, base = this.base, cover = this.cover, sel = this.sel, { kind, colour: [cr, cg, cb], from } = this.o, op = this.o.brush.opacity, keepA = this.layer.keepAlpha, H = this.s.h;
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x, i = y * w + x; x < r.x + r.w; x++, i++) {
      const o = i * 4; let sa = cover[i] * op; if (sel) sa *= sel[i] / 255; if (sa <= 0) { data[o] = base[o]; data[o + 1] = base[o + 1]; data[o + 2] = base[o + 2]; data[o + 3] = base[o + 3]; continue; }
      const da = base[o + 3] / 255; let R = cr, G = cg, B = cb;
      if (kind === 'erase') { data[o] = base[o]; data[o + 1] = base[o + 1]; data[o + 2] = base[o + 2]; data[o + 3] = base[o + 3] * (1 - sa); continue; }
      if (kind === 'clone') { const sx = x + from!.dx, sy = y + from!.dy; if (sx < 0 || sy < 0 || sx >= w || sy >= H) { data[o] = base[o]; data[o + 1] = base[o + 1]; data[o + 2] = base[o + 2]; data[o + 3] = base[o + 3]; continue; } const q = (sy * w + sx) * 4; R = from!.data[q]; G = from!.data[q + 1]; B = from!.data[q + 2]; sa *= from!.data[q + 3] / 255; if (sa <= 0) { data[o + 3] = base[o + 3]; data[o] = base[o]; data[o + 1] = base[o + 1]; data[o + 2] = base[o + 2]; continue; } }
      if (kind === 'lighten' || kind === 'darken') { const f = sa * 0.6; for (let c = 0; c < 3; c++) { const v = base[o + c] / 255; data[o + c] = 255 * (kind === 'lighten' ? v + (1 - (1 - v) * (1 - v) - v) * f + f * 0.08 : v * (1 - f * 0.75)); } data[o + 3] = base[o + 3]; continue; }
      if (keepA) { data[o] = base[o] + (R - base[o]) * sa; data[o + 1] = base[o + 1] + (G - base[o + 1]) * sa; data[o + 2] = base[o + 2] + (B - base[o + 2]) * sa; data[o + 3] = base[o + 3]; continue; }
      const oa = sa + da * (1 - sa), k = sa / oa; data[o] = base[o] + (R - base[o]) * k; data[o + 1] = base[o + 1] + (G - base[o + 1]) * k; data[o + 2] = base[o + 2] + (B - base[o + 2]) * k; data[o + 3] = oa * 255;
    }
  }
  /** Put everything back as it was. */
  cancel() { const r = this.tiles.swap(); this.tiles.map.clear(); return r; }
}

const B = (id: string, name: string, o: Partial<Brush>): Brush => ({ id, name, tip: 'round', size: 24, soft: 0, opacity: 1, flow: 1, spacing: 0.05, grain: 0, grainId: 'paper', angle: 0, ratio: 1, follow: false, scatter: 0, pSize: 0, pFlow: 0, steady: 0.2, air: false, ...o });
export const BRUSHES: Brush[] = [
  B('ink', 'Ink pen', { size: 10, pSize: 0.75, steady: 0.45 }),
  B('round', 'Round brush', { size: 36, soft: 0.45, pSize: 0.35 }),
  B('pencil', 'Pencil', { size: 7, soft: 0.5, grain: 0.75, grainId: 'paper', opacity: 0.9, pSize: 0.35, pFlow: 0.6, steady: 0.1 }),
  B('charcoal', 'Charcoal', { size: 44, soft: 0.35, grain: 0.85, grainId: 'chalk', opacity: 0.95, pFlow: 0.55, ratio: 0.55, angle: 35, steady: 0.1 }),
  B('marker', 'Marker', { tip: 'flat', size: 34, ratio: 0.35, angle: 45, opacity: 0.75, spacing: 0.04 }),
  B('dry', 'Dry brush', { tip: 'bristle', size: 60, spacing: 0.04, follow: true, grain: 0.45, grainId: 'bristle', pSize: 0.2, pFlow: 0.3 }),
  B('oil', 'Oil brush', { tip: 'bristle', size: 48, spacing: 0.03, follow: true, grain: 0.12, grainId: 'canvas', pSize: 0.3 }),
  B('wash', 'Wash', { size: 90, soft: 0.85, flow: 0.12, opacity: 0.6, spacing: 0.08, grain: 0.05, pSize: 0.25 }),
  B('air', 'Airbrush', { size: 110, soft: 1, flow: 0.12, spacing: 0.1, air: true, pFlow: 0.4 }),
  B('spray', 'Spatter', { tip: 'spray', size: 70, spacing: 0.35, scatter: 0.45, pSize: 0.4, steady: 0 }),
  B('pixel', 'Pixel', { tip: 'flat', size: 1, ratio: 1, steady: 0, spacing: 0.5 }),
];

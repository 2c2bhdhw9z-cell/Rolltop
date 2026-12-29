// Pen strokes: steadying the hand, dropping points that say nothing, and turning a line of points into an inked shape.
import type { Pt } from './model';
import { distToSegment } from './model';
import type { Sink } from './painter';

/** Follows the hand with a little inertia. `steady` from 0 (raw) to 1 (very smooth). */
export class Steady {
  pts: number[] = [];
  private x = 0; private y = 0; private p = 0.5; private t = 0;
  constructor(private steady: number, private real: boolean) {}
  add(x: number, y: number, pressure: number, time: number, zoom: number) {
    const first = !this.pts.length;
    const k = 1 - 0.82 * this.steady;
    const nx = first ? x : this.x + (x - this.x) * k, ny = first ? y : this.y + (y - this.y) * k;
    const d = Math.hypot(nx - this.x, ny - this.y);
    if (!first && d * zoom < 0.7) return;
    let p = pressure;
    if (!this.real) { const v = first ? 0 : (d * zoom) / Math.max(1, time - this.t); p = Math.max(0.28, 0.62 - Math.min(0.34, v * 0.13)); }
    this.p = first ? (this.real ? p : 0.5) : this.p + (p - this.p) * 0.25;
    this.x = nx; this.y = ny; this.t = time;
    this.pts.push(nx, ny, this.p);
  }
  /** The hand has stopped: go all the way to where it is. */
  end(x: number, y: number) { const n = this.pts.length; if (n && Math.hypot(x - this.pts[n - 3], y - this.pts[n - 2]) > 0.3) this.pts.push(x, y, this.p); }
}

/** Ramer, Douglas and Peucker, on x, y, pressure triples. */
export function thin(pts: number[], tolerance: number): number[] {
  const n = pts.length / 3;
  if (n < 4) return pts.slice();
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let far = 0, at = -1;
    const A = { x: pts[a * 3], y: pts[a * 3 + 1] }, B = { x: pts[b * 3], y: pts[b * 3 + 1] };
    for (let i = a + 1; i < b; i++) { const d = distToSegment({ x: pts[i * 3], y: pts[i * 3 + 1] }, A, B); if (d > far) { far = d; at = i; } }
    if (far > tolerance) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
  return out;
}

/** The middle line as smooth curves. For the highlighter and for hit tests this is all there is. */
export function centreInto(s: Sink, pts: number[]) {
  const n = pts.length / 3;
  s.moveTo(pts[0], pts[1]);
  if (n === 1) { s.lineTo(pts[0] + 0.01, pts[1]); return; }
  if (n === 2) { s.lineTo(pts[3], pts[4]); return; }
  for (let i = 1; i < n - 2; i++) { const x = pts[i * 3], y = pts[i * 3 + 1]; s.quadraticCurveTo(x, y, (x + pts[i * 3 + 3]) / 2, (y + pts[i * 3 + 4]) / 2); }
  const i = n - 2;
  s.quadraticCurveTo(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 3], pts[i * 3 + 4]);
}
/** Many small steps along the same curve. */
function sample(pts: number[], step: number): number[] {
  const n = pts.length / 3;
  if (n < 3) return pts;
  const out = [pts[0], pts[1], pts[2]];
  let px = pts[0], py = pts[1], pp = pts[2];
  for (let i = 1; i < n - 1; i++) {
    const cx = pts[i * 3], cy = pts[i * 3 + 1], cp = pts[i * 3 + 2], last = i === n - 2;
    const ex = last ? pts[i * 3 + 3] : (cx + pts[i * 3 + 3]) / 2, ey = last ? pts[i * 3 + 4] : (cy + pts[i * 3 + 4]) / 2, ep = last ? pts[i * 3 + 5] : (cp + pts[i * 3 + 5]) / 2;
    const len = Math.hypot(cx - px, cy - py) + Math.hypot(ex - cx, ey - cy), k = Math.max(1, Math.min(24, Math.ceil(len / step)));
    for (let j = 1; j <= k; j++) { const t = j / k, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t; out.push(a * px + b * cx + c * ex, a * py + b * cy + c * ey, a * pp + b * cp + c * ep); }
    px = ex; py = ey; pp = ep;
  }
  return out;
}
/** The stroke as a filled outline whose width follows the pressure. */
export function outlineInto(s: Sink, raw: number[], width: number) {
  const pts = sample(raw, Math.max(1.5, width * 0.8)), n = pts.length / 3;
  const R = (p: number) => Math.max(0.35, width * (0.18 + 0.66 * p));
  const dot = (x: number, y: number, r: number) => { const k = r * 0.5522847498; s.moveTo(x + r, y); s.bezierCurveTo(x + r, y + k, x + k, y + r, x, y + r); s.bezierCurveTo(x - k, y + r, x - r, y + k, x - r, y); s.bezierCurveTo(x - r, y - k, x - k, y - r, x, y - r); s.bezierCurveTo(x + k, y - r, x + r, y - k, x + r, y); s.closePath(); };
  if (n < 2) { dot(pts[0], pts[1], width * 0.55); return; }
  // Runs between sharp corners, each with a round end, so that corners never pinch.
  let from = 0;
  const run = (a: number, b: number) => {
    const L: Pt[] = [], T: Pt[] = [];
    for (let i = a; i <= b; i++) {
      const i0 = Math.max(a, i - 1), i1 = Math.min(b, i + 1);
      let dx = pts[i1 * 3] - pts[i0 * 3], dy = pts[i1 * 3 + 1] - pts[i0 * 3 + 1];
      const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      const r = R(pts[i * 3 + 2]), x = pts[i * 3], y = pts[i * 3 + 1];
      L.push({ x: x - dy * r, y: y + dx * r }); T.push({ x: x + dy * r, y: y - dx * r });
    }
    // Wound the same way as the dots.
    s.moveTo(T[0].x, T[0].y);
    for (let i = 1; i < T.length; i++) s.lineTo(T[i].x, T[i].y);
    for (let i = L.length - 1; i >= 0; i--) s.lineTo(L[i].x, L[i].y);
    s.closePath();
    dot(pts[a * 3], pts[a * 3 + 1], R(pts[a * 3 + 2]));
    dot(pts[b * 3], pts[b * 3 + 1], R(pts[b * 3 + 2]));
  };
  for (let i = 1; i < n - 1; i++) {
    const ax = pts[i * 3] - pts[i * 3 - 3], ay = pts[i * 3 + 1] - pts[i * 3 - 2], bx = pts[i * 3 + 3] - pts[i * 3], by = pts[i * 3 + 4] - pts[i * 3 + 1];
    const c = (ax * bx + ay * by) / ((Math.hypot(ax, ay) || 1) * (Math.hypot(bx, by) || 1));
    if (c < 0.35) { run(from, i); from = i; }
  }
  run(from, n - 1);
}

export interface Guess { kind: 'line' | 'rect' | 'ellipse' | 'triangle' | 'diamond'; box: { x: number; y: number; w: number; h: number }; a?: Pt; b?: Pt }
/** What clean shape a drawn stroke was meant to be, or null. */
export function guess(pts: number[]): Guess | null {
  const n = pts.length / 3;
  if (n < 5) return null;
  const P = (i: number): Pt => ({ x: pts[i * 3], y: pts[i * 3 + 1] });
  let len = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) { const p = P(i); if (i) len += Math.hypot(p.x - P(i - 1).x, p.y - P(i - 1).y); x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  const box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, a = P(0), b = P(n - 1), gap = Math.hypot(a.x - b.x, a.y - b.y), size = Math.hypot(box.w, box.h);
  if (size < 24) return null;
  if (gap / len > 0.9) return { kind: 'line', box, a, b };
  if (gap > size * 0.28 || box.w < 14 || box.h < 14) return null;
  // Closed: how full is its box, and where does it touch?
  let area = 0;
  for (let i = 0; i < n; i++) { const p = P(i), q = P((i + 1) % n); area += p.x * q.y - q.x * p.y; }
  const full = Math.abs(area) / 2 / (box.w * box.h);
  const cx = x0 + box.w / 2, cy = y0 + box.h / 2;
  let round = 0;
  for (let i = 0; i < n; i++) { const p = P(i), d = Math.hypot((p.x - cx) / (box.w / 2), (p.y - cy) / (box.h / 2)); round += Math.abs(d - 1); }
  round /= n;
  if (round < 0.09 && full > 0.68 && full < 0.88) return { kind: 'ellipse', box };
  if (full > 0.83) return { kind: 'rect', box };
  let side = 0;
  for (let i = 0; i < n; i++) { const p = P(i), d = Math.abs(p.x - cx) / (box.w / 2) + Math.abs(p.y - cy) / (box.h / 2); side += Math.abs(d - 1); }
  if (side / n < 0.12) return { kind: 'diamond', box };
  if (full > 0.36 && full < 0.64) return { kind: 'triangle', box };
  if (full > 0.66) return { kind: 'ellipse', box };
  return null;
}

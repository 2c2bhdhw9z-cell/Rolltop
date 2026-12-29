// Where a connector runs. Ends hold on to items; elbows walk round what stands in the way.
import type { Box, End, Item, Link, Pt, Side } from './model';
import { boxOf, clamp, dist, grow, inBox, mid, straightBox, turn, union } from './model';

export interface Way { kind: 'poly' | 'curve'; pts: Pt[]; /** directions pointing out of the line at both ends */ da: Pt; db: Pt; box: Box; mid: Pt; len: number }
const OUT: Record<Side, Pt> = { n: { x: 0, y: -1 }, e: { x: 1, y: 0 }, s: { x: 0, y: 1 }, w: { x: -1, y: 0 } };
export const SIDES: Side[] = ['n', 'e', 's', 'w'];

const slantOf = (w: number) => Math.min(w * 0.16, 40);
/** The middle of a side, on the drawn edge of the item. */
export function sidePoint(it: Item, side: Side): Pt {
  const { x, y, w, h } = it;
  let p = side === 'n' ? { x: x + w / 2, y } : side === 's' ? { x: x + w / 2, y: y + h } : side === 'e' ? { x: x + w, y: y + h / 2 } : { x, y: y + h / 2 };
  if (it.type === 'shape') {
    if (it.kind === 'triangle' && (side === 'e' || side === 'w')) p = { x: x + (side === 'e' ? w * 0.75 : w * 0.25), y: y + h / 2 };
    if (it.kind === 'slant' && (side === 'e' || side === 'w')) p = { x: side === 'e' ? x + w - slantOf(w) / 2 : x + slantOf(w) / 2, y: y + h / 2 };
    if (it.kind === 'star' && side === 's') p = { x: x + w / 2, y: y + h * 0.77 };
    if (it.kind === 'star' && (side === 'e' || side === 'w')) p = { x: side === 'e' ? x + w * 0.73 : x + w * 0.27, y: y + h * 0.6 };
    if (it.kind === 'speech' && side === 's') p = { x: x + w / 2, y: y + h * 0.8 };
    if (it.kind === 'chevron' && side === 'w') p = { x: x + Math.min(w * 0.18, h * 0.5), y: y + h / 2 };
  }
  return turn(p, mid(it), it.r);
}
/** The same side after turning: a note lying on its side has its top at the right. */
const facing = (it: Item, side: Side): Side => (it.r ? SIDES[(SIDES.indexOf(side) + Math.round(it.r / 90) + 8) % 4] : side);

/** Which sides look at each other. */
function sides(a: Box, b: Box): [Side, Side] {
  const gx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w)), gy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
  const ca = mid(a), cb = mid(b);
  if (gx >= gy) return cb.x >= ca.x ? ['e', 'w'] : ['w', 'e'];
  return cb.y >= ca.y ? ['s', 'n'] : ['n', 's'];
}
/** Where a line from the middle to `to` leaves the item. */
function edgeTowards(it: Item, to: Pt): Pt {
  const c = mid(it), q = turn(to, c, -(it.r ?? 0)), dx = q.x - c.x, dy = q.y - c.y;
  if (!dx && !dy) return c;
  const hw = it.w / 2, hh = it.h / 2;
  let t: number;
  const k = it.type === 'shape' ? it.kind : 'rect';
  if (k === 'ellipse' || k === 'cloud') t = 1 / Math.hypot(dx / hw, dy / hh);
  else if (k === 'diamond') t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
  else t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
  return turn({ x: c.x + dx * t, y: c.y + dy * t }, c, it.r);
}

type Get = (id: string) => Item | undefined;
const unit = (x: number, y: number): Pt => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };

export const curveAt = (p: Pt[], t: number): Pt => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; return { x: a * p[0].x + b * p[1].x + c * p[2].x + d * p[3].x, y: a * p[0].y + b * p[1].y + c * p[2].y + d * p[3].y }; };
/** The line as short straight pieces. */
export const steps = (w: Way): Pt[] => (w.kind === 'poly' ? w.pts : Array.from({ length: 25 }, (_, i) => curveAt(w.pts, i / 24)));
export function along(w: Way, part: number): Pt {
  const p = steps(w);
  let left = w.len * part;
  for (let i = 1; i < p.length; i++) { const d = dist(p[i - 1], p[i]); if (d >= left && d > 0) { const t = left / d; return { x: p[i - 1].x + (p[i].x - p[i - 1].x) * t, y: p[i - 1].y + (p[i].y - p[i - 1].y) * t }; } left -= d; }
  return p[p.length - 1];
}
function finish(kind: Way['kind'], pts: Pt[], da: Pt, db: Pt): Way {
  const w: Way = { kind, pts, da, db, box: boxOf(pts), mid: pts[0], len: 0 };
  const s = steps(w);
  if (kind === 'curve') w.box = boxOf(s);
  for (let i = 1; i < s.length; i++) w.len += dist(s[i - 1], s[i]);
  w.mid = along(w, 0.5);
  return w;
}

export function wayOf(l: Link, get: Get, obstacles?: (near: Box) => Box[]): Way {
  const A = l.a.id ? get(l.a.id) : undefined, B = l.b.id ? get(l.b.id) : undefined;
  const boxA: Box = A ? straightBox(A) : { x: l.a.x, y: l.a.y, w: 0, h: 0 }, boxB: Box = B ? straightBox(B) : { x: l.b.x, y: l.b.y, w: 0, h: 0 };
  const [autoA, autoB] = sides(boxA, boxB);
  const endAt = (e: End, it: Item | undefined, auto: Side): { p: Pt; side: Side } => {
    if (!it) return { p: { x: e.x, y: e.y }, side: auto };
    const want = e.side ?? auto;
    if (e.side) return { p: sidePoint(it, want), side: facing(it, want) };
    // The side that really looks that way, also when the item is turned.
    const s = SIDES.find((x) => facing(it, x) === want) ?? want;
    return { p: sidePoint(it, s), side: want };
  };
  if (l.route === 'straight') {
    const ca = A ? mid(A) : { x: l.a.x, y: l.a.y }, cb = B ? mid(B) : { x: l.b.x, y: l.b.y };
    const p0 = A && l.a.side ? sidePoint(A, l.a.side) : null, p1 = B && l.b.side ? sidePoint(B, l.b.side) : null;
    const pa = p0 ?? (A ? edgeTowards(A, p1 ?? cb) : ca), pb = p1 ?? (B ? edgeTowards(B, p0 ?? ca) : cb);
    const d = unit(pa.x - pb.x, pa.y - pb.y);
    return finish('poly', [pa, pb], d, { x: -d.x, y: -d.y });
  }
  const a = endAt(l.a, A, autoA), b = endAt(l.b, B, autoB), oa = OUT[a.side], ob = OUT[b.side];
  const back = (o: Pt): Pt => ({ x: -o.x, y: -o.y });
  if (l.route === 'curve') {
    const dx = Math.abs(a.p.x - b.p.x), dy = Math.abs(a.p.y - b.p.y);
    const reach = (o: Pt) => clamp((o.x ? dx : dy) * 0.5 + dist(a.p, b.p) * 0.12, 18, 260);
    const facingAway = (o: Pt, from: Pt, to: Pt) => (to.x - from.x) * o.x + (to.y - from.y) * o.y < 0;
    const ka = facingAway(oa, a.p, b.p) ? clamp(dist(a.p, b.p) * 0.6, 60, 260) : reach(oa), kb = facingAway(ob, b.p, a.p) ? clamp(dist(a.p, b.p) * 0.6, 60, 260) : reach(ob);
    return finish('curve', [a.p, { x: a.p.x + oa.x * ka, y: a.p.y + oa.y * ka }, { x: b.p.x + ob.x * kb, y: b.p.y + ob.y * kb }, b.p], back(oa), back(ob));
  }
  const area = grow(union([boxA, boxB])!, 60);
  const others = (obstacles?.(area) ?? []);
  return finish('poly', elbow(a.p, a.side, b.p, b.side, A ? boxA : null, B ? boxB : null, others), back(oa), back(ob));
}

const GAP = 18;
/** Shortest walk along straight lines, with a price on every turn. */
export function elbow(p: Pt, ps: Side, q: Pt, qs: Side, boxA: Box | null, boxB: Box | null, others: Box[]): Pt[] {
  const op = OUT[ps], oq = OUT[qs];
  // Straight across: nothing to think about.
  const facingEach = op.x === -oq.x && op.y === -oq.y;
  const ahead = (q.x - p.x) * op.x + (q.y - p.y) * op.y;
  const room = facingEach && ahead > 0 ? Math.min(GAP, ahead / 2) : GAP;
  const s = { x: p.x + op.x * room, y: p.y + op.y * room }, e = { x: q.x + oq.x * room, y: q.y + oq.y * room };
  const walls: Box[] = [];
  const pad = Math.max(1, room - 1);
  if (boxA) walls.push(grow(boxA, pad)); if (boxB) walls.push(grow(boxB, pad));
  const soft = others.filter((o) => !inBox(p, o, 1) && !inBox(q, o, 1)).slice(0, 18).map((o) => grow(o, 10));
  const hard = [...walls, ...soft.filter((o) => !inBox(s, o) && !inBox(e, o))];
  const xs = new Set<number>([s.x, e.x, (s.x + e.x) / 2]), ys = new Set<number>([s.y, e.y, (s.y + e.y) / 2]);
  if (boxA && boxB) {
    if (boxA.x + boxA.w < boxB.x) xs.add((boxA.x + boxA.w + boxB.x) / 2); else if (boxB.x + boxB.w < boxA.x) xs.add((boxB.x + boxB.w + boxA.x) / 2);
    if (boxA.y + boxA.h < boxB.y) ys.add((boxA.y + boxA.h + boxB.y) / 2); else if (boxB.y + boxB.h < boxA.y) ys.add((boxB.y + boxB.h + boxA.y) / 2);
  }
  for (const w of hard) { xs.add(w.x - 1); xs.add(w.x + w.w + 1); ys.add(w.y - 1); ys.add(w.y + w.h + 1); }
  const X = [...xs].sort((a, b) => a - b), Y = [...ys].sort((a, b) => a - b), nx = X.length, ny = Y.length;
  const cut = (x0: number, y0: number, x1: number, y1: number) => {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1), ay = Math.min(y0, y1), by = Math.max(y0, y1);
    for (const w of hard) if (bx > w.x && ax < w.x + w.w && by > w.y && ay < w.y + w.h) return true;
    return false;
  };
  const DIRS: Pt[] = [OUT.n, OUT.e, OUT.s, OUT.w];
  const si = X.indexOf(s.x) + nx * Y.indexOf(s.y), ei = X.indexOf(e.x) + nx * Y.indexOf(e.y);
  const N = nx * ny * 4, cost = new Float64Array(N).fill(Infinity), from = new Int32Array(N).fill(-1);
  const startDir = SIDES.indexOf(ps), endDir = (SIDES.indexOf(qs) + 2) % 4;
  // Binary heap of [cost, state].
  const hc: number[] = [], hs: number[] = [];
  const up = (c: number, st: number) => { let i = hc.length; hc.push(c); hs.push(st); while (i) { const j = (i - 1) >> 1; if (hc[j] <= c) break; hc[i] = hc[j]; hs[i] = hs[j]; i = j; } hc[i] = c; hs[i] = st; };
  const down = () => { const st = hs[0], c = hc.pop()!, t = hs.pop()!; const n = hc.length; if (n) { let i = 0; for (;;) { let j = 2 * i + 1; if (j >= n) break; if (j + 1 < n && hc[j + 1] < hc[j]) j++; if (hc[j] >= c) break; hc[i] = hc[j]; hs[i] = hs[j]; i = j; } hc[i] = c; hs[i] = t; } return st; };
  cost[si * 4 + startDir] = 0; up(0, si * 4 + startDir);
  let end = -1;
  const midX = (s.x + e.x) / 2, midY = (s.y + e.y) / 2;
  while (hc.length) {
    const c0 = hc[0], st = down();
    if (c0 > cost[st]) continue;
    const node = st >> 2, dir = st & 3;
    if (node === ei && dir === endDir) { end = st; break; }
    const i = node % nx, j = (node / nx) | 0;
    for (let d = 0; d < 4; d++) {
      if ((d + 2) % 4 === dir) continue;
      const k = DIRS[d], a = i + k.x, b = j + k.y;
      if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
      if (cut(X[i], Y[j], X[a], Y[b])) continue;
      const len = Math.abs(X[a] - X[i]) + Math.abs(Y[b] - Y[j]);
      // Turn in the middle rather than near an end.
      const off = d !== dir ? 30 + (k.x ? Math.abs(Y[j] - midY) : Math.abs(X[i] - midX)) * 0.02 : 0;
      const ns = (a + nx * b) * 4 + d, nc = c0 + len + off;
      if (nc < cost[ns] - 1e-9) { cost[ns] = nc; from[ns] = st; up(nc, ns); }
    }
    if (node === ei) { const ns = node * 4 + endDir, nc = c0 + 30; if (dir !== (endDir + 2) % 4 && nc < cost[ns]) { cost[ns] = nc; from[ns] = st; up(nc, ns); } }
  }
  const pts: Pt[] = [q];
  if (end < 0) {
    // Boxed in: a plain dog-leg is better than nothing.
    pts.push(e, op.x ? { x: s.x, y: e.y } : { x: e.x, y: s.y }, s, p);
  } else { for (let st = end; st >= 0; st = from[st]) { const n = st >> 2; pts.push({ x: X[n % nx], y: Y[(n / nx) | 0] }); } pts.push(p); }
  pts.reverse();
  return tidy(pts);
}
/** Takes out points that lie on the way. */
function tidy(p: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const q of p) {
    const a = out[out.length - 2], b = out[out.length - 1];
    if (b && Math.abs(b.x - q.x) < 0.01 && Math.abs(b.y - q.y) < 0.01) continue;
    if (a && b && ((Math.abs(a.x - b.x) < 0.01 && Math.abs(b.x - q.x) < 0.01) || (Math.abs(a.y - b.y) < 0.01 && Math.abs(b.y - q.y) < 0.01))) { out[out.length - 1] = q; continue; }
    out.push(q);
  }
  return out;
}

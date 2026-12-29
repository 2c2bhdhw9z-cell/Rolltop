// Rolltop's own chess engine: alpha-beta with a table of known positions, quiet search, null move, late move reductions
// and an evaluation of material, squares, mobility, pawns and king safety. It runs in a worker (engine.ts).
import { Position, SQUARES, uci, insufficient, P, N, B, R, Q, K } from './rules.js';

export interface Line { move: string; score: number; mate: number | null; pv: string[] }
export interface Info { depth: number; nodes: number; lines: Line[] }
export interface Limits { depth?: number; ms?: number; lines?: number; onInfo?: (i: Info) => void }
const INF = 32000, MATE = 31000, NEAR = 30000;

// ---- how good a square is for a piece, from white's side: middle game and endgame
const MG = [0, 88, 325, 335, 485, 975, 0], EG = [0, 108, 305, 320, 525, 965, 0], PHASE = [0, 0, 1, 1, 2, 4, 0];
const mgT = new Int16Array(16 * 128), egT = new Int16Array(16 * 128);
const PAWN_MG = [0, -2, 1, 7, 16, 32, 60, 0], PAWN_EG = [0, 0, 4, 12, 26, 52, 92, 0], PASS_MG = [0, 4, 6, 12, 26, 48, 80, 0], PASS_EG = [0, 10, 16, 30, 54, 92, 140, 0];
for (const s of SQUARES) {
  const f = s & 7, r = s >> 4; const df = Math.abs(f - 3.5), dr = Math.abs(r - 3.5); const far = Math.max(df, dr), sum = df + dr; const mid = f === 3 || f === 4; const cf = f === 2 || f === 5;
  const mg = [0, PAWN_MG[r] + (r >= 2 && r <= 4 ? (mid ? 6 + r * 5 : cf ? r * 2 : f === 0 || f === 7 ? -5 : 0) : 0) + (r === 1 && mid ? -14 : 0), 24 - 13 * far - 3 * sum + (r > 3 && r < 6 && far < 2 ? 10 : 0) + (r === 0 ? -8 : 0), 14 - 5 * far - (r === 0 ? 8 : 0) + ((f === 1 || f === 6) && r === 1 ? 10 : 0), (r === 6 ? 16 : 0) + (r === 0 ? (mid ? 8 : cf ? 5 : 0) : 0) - (df > 3 ? 3 : 0), 4 - 3 * far + (r === 0 ? 2 : 0), r === 0 ? (f === 6 ? 34 : f === 7 ? 24 : f === 2 ? 18 : f === 1 ? 26 : f === 0 ? 16 : f === 5 ? -4 : f === 3 ? -6 : 2) : -14 - 16 * Math.min(r, 5)];
  const eg = [0, PAWN_EG[r], 14 - 9 * far - 3 * sum, 9 - 4 * far, (r === 6 ? 10 : 0) + (r > 4 ? 4 : 0), 14 - 5 * far, 34 - 12 * far - 4 * sum];
  for (let k = 1; k < 7; k++) { mgT[k * 128 + s] = MG[k] + mg[k]; egT[k * 128 + s] = EG[k] + eg[k]; const m = s ^ 0x70; mgT[(k + 8) * 128 + m] = -(MG[k] + mg[k]); egT[(k + 8) * 128 + m] = -(EG[k] + eg[k]); }
}
const KN = [33, 31, 18, 14, -33, -31, -18, -14], DIR = [1, -1, 16, -16, 17, 15, -17, -15];
const pawnsW = new Int8Array(10), pawnsB = new Int8Array(10), lowW = new Int8Array(10), highB = new Int8Array(10); // per file (1..8): count and the most backward pawn
const DANGER = [0, 2, 6, 14, 26, 42, 62, 86, 112, 140, 170, 200, 230, 260, 290, 320];

/** In hundredths of a pawn, from the side that is to move. */
export function evaluate(p: Position): number {
  const b = p.sq; let mg = 0, eg = 0, phase = 0, bw = 0, bb = 0, hitW = 0, hitB = 0, countW = 0, countB = 0, men = 0; const kw = p.kings[0], kb = p.kings[1];
  pawnsW.fill(0); pawnsB.fill(0); lowW.fill(9); highB.fill(-1);
  for (let i = 0; i < 64; i++) { const s = ((i >> 3) << 4) | (i & 7); const x = b[s]; if (x === P) { const f = (s & 7) + 1; pawnsW[f]++; if (lowW[f] > s >> 4) lowW[f] = s >> 4; } else if (x === P + 8) { const f = (s & 7) + 1; pawnsB[f]++; if (highB[f] < s >> 4) highB[f] = s >> 4; } }
  for (let i = 0; i < 64; i++) {
    const s = ((i >> 3) << 4) | (i & 7); const x = b[s]; if (!x) continue; men++; mg += mgT[x * 128 + s]; eg += egT[x * 128 + s]; const k = x & 7, black = x >> 3, sign = black ? -1 : 1; phase += PHASE[k];
    if (k === P) {
      const f = (s & 7) + 1, r = s >> 4; const mine = black ? pawnsB : pawnsW;
      if (mine[f] > 1) { mg -= sign * 6; eg -= sign * 12; } if (!mine[f - 1] && !mine[f + 1]) { mg -= sign * 12; eg -= sign * 14; }
      const free = black ? lowW[f] >= r && lowW[f - 1] >= r && lowW[f + 1] >= r : highB[f] <= r && highB[f - 1] <= r && highB[f + 1] <= r;
      if (free) { const n = black ? 7 - r : r; const ahead = b[s + (black ? -16 : 16)]; mg += sign * PASS_MG[n]; const own = black ? kb : kw, foe = black ? kw : kb, goal = s + (black ? -16 : 16); const near = (z: number) => Math.max(Math.abs((z & 7) - (goal & 7)), Math.abs((z >> 4) - (goal >> 4))); eg += sign * ((ahead ? PASS_EG[n] >> 1 : PASS_EG[n]) + (near(foe) * 4 - near(own) * 3) * (n > 3 ? 2 : 1)); }
      continue;
    }
    if (k === K) continue;
    if (k === B) { if (black) bb++; else bw++; }
    const foe = black ? kw : kb; let moves = 0, hits = 0;
    if (k === N) { for (let j = 0; j < 8; j++) { const t = s + KN[j]; if (t & 0x88) continue; const y = b[t]; if (!y || y >> 3 !== black) moves++; const d = t - foe + 0x77; if (NEXT[d]) hits++; } mg += sign * (moves - 4) * 4; eg += sign * (moves - 4) * 3; }
    else {
      const lo = k === B ? 4 : 0, hi = k === R ? 4 : 8;
      for (let j = lo; j < hi; j++) { const d = DIR[j]; let t = s + d; while (!(t & 0x88)) { const y = b[t]; if (NEXT[t - foe + 0x77]) hits++; if (y) { if (y >> 3 !== black) moves++; break; } moves++; t += d; } }
      if (k === B) { mg += sign * (moves - 6) * 4; eg += sign * (moves - 6) * 4; } else if (k === R) { mg += sign * (moves - 6) * 2; eg += sign * (moves - 6) * 4; const f = (s & 7) + 1; const mine = black ? pawnsB : pawnsW, theirs = black ? pawnsW : pawnsB; if (!mine[f]) { mg += sign * (theirs[f] ? 10 : 22); eg += sign * 6; } } else { mg += sign * (moves - 12); eg += sign * (moves - 12) * 2; }
    }
    if (hits) { const w = (k === Q ? 4 : k === R ? 3 : 2) + (hits > 2 ? 1 : 0); if (black) { hitW += w; countW++; } else { hitB += w; countB++; } }
  }
  if (bw > 1) { mg += 28; eg += 42; } if (bb > 1) { mg -= 28; eg -= 42; }
  // pawns in front of the king
  const shield = (z: number, black: number) => { const f = z & 7, r = z >> 4; if (black ? r < 6 : r > 1) return 0; let v = 0; const mine = P + (black << 3); const d = black ? -16 : 16; for (let j = -1; j < 2; j++) { if (f + j < 0 || f + j > 7) continue; if (b[z + d + j] === mine) v += 11; else if (!((z + 2 * d + j) & 0x88) && b[z + 2 * d + j] === mine) v += 5; else v -= 9; } return v; };
  mg += shield(kw, 0) - shield(kb, 1); if (countW > 1) mg -= DANGER[Math.min(15, hitW)]; if (countB > 1) mg += DANGER[Math.min(15, hitB)];
  if (phase > 24) phase = 24; let v = ((mg * phase + eg * (24 - phase)) / 24) | 0;
  // Winning side without pawns: drive the bare king to the edge and come closer.
  if (phase <= 10 && Math.abs(eg) > 350) { const w = eg > 0 ? 1 : -1; const lose = w > 0 ? kb : kw; if (!pawnsLeft(w > 0 ? pawnsB : pawnsW)) { const e = Math.abs((lose & 7) - 3.5) + Math.abs((lose >> 4) - 3.5); const gap = Math.abs((kw & 7) - (kb & 7)) + Math.abs((kw >> 4) - (kb >> 4)); let extra = e * 14 + (14 - gap) * 6; if (men === 4 && !pawnsLeft(w > 0 ? pawnsW : pawnsB)) extra += cornerForBishopKnight(b, w > 0 ? 0 : 8, lose); v += (w * extra) | 0; } }
  if (p.half > 40) v = (v * (140 - p.half) / 100) | 0;
  return (p.side ? -v : v) + 8;
}
const pawnsLeft = (l: Int8Array) => l[1] + l[2] + l[3] + l[4] + l[5] + l[6] + l[7] + l[8] > 0;
/** Bishop and knight only mate in a corner of the bishop's colour. */
function cornerForBishopKnight(b: Uint8Array, c: number, lose: number) { let bishop = -1, knight = false; for (const s of SQUARES) { if (b[s] === B + c) bishop = s; else if (b[s] === N + c) knight = true; } if (bishop < 0 || !knight) return 0; const f = lose & 7, r = lose >> 4; const dark = !(((bishop >> 4) + bishop) & 1); const d = dark ? Math.min(f + r, 14 - f - r) : Math.min(7 - f + r, f + 7 - r); return (7 - d) * 22; }
const NEXT = new Uint8Array(0xf0); for (const d of [0, 1, -1, 16, -16, 17, 15, -17, -15]) NEXT[d + 0x77] = 1;

// ---- table of known positions
const BITS = 18, SIZE = 1 << BITS, MASK = SIZE - 1;
const tA = new Int32Array(SIZE), tB = new Int32Array(SIZE), tMove = new Int32Array(SIZE), tScore = new Int16Array(SIZE), tDepth = new Int8Array(SIZE), tKind = new Uint8Array(SIZE);
const EXACT = 1, LOWER = 2, UPPER = 3;
export const forget = () => { tA.fill(0); tB.fill(0); tKind.fill(0); tMove.fill(0); };

const MAXPLY = 96; class Stop extends Error {}
export class Search {
  p: Position; nodes = 0; end = Infinity; killers = new Int32Array(MAXPLY * 2); history = new Int32Array(16 * 128); path: number[] = []; base = 0; lists: number[][] = Array.from({ length: MAXPLY + 8 }, () => []); scores: number[][] = Array.from({ length: MAXPLY + 8 }, () => []); skip = new Set<number>(); rootBest = 0;
  constructor(p: Position, before: number[] = []) { this.p = p; this.path = [...before, p.ha, p.hb]; this.base = this.path.length; }
  /** Has this position been on the board before? Inside the search one time is enough. */
  seen() { const p = this.p, l = this.path; const stop = Math.max(0, l.length - 2 - 2 * p.half); for (let i = l.length - 6; i >= stop; i -= 4) if (l[i] === p.ha && l[i + 1] === p.hb) return true; return false; }
  go(m: number) { if (!this.p.make(m)) return false; this.path.push(this.p.ha, this.p.hb); return true; }
  back() { this.p.unmake(); this.path.length -= 2; }
  order(list: number[], score: number[], best: number, ply: number) {
    const b = this.p.sq; const k1 = this.killers[ply * 2], k2 = this.killers[ply * 2 + 1];
    for (let i = 0; i < list.length; i++) { const m = list[i]; const cap = (m >> 14) & 15, pro = (m >> 18) & 7; score[i] = m === best ? 1e9 : cap ? 1e7 + (cap & 7) * 1000 - (b[m & 127] & 7) * 10 + pro * 500 - (this.loses(m, cap) ? 1.1e7 : 0) : pro === Q ? 9e6 : m === k1 ? 8e6 : m === k2 ? 7e6 : this.history[b[m & 127] * 128 + ((m >> 7) & 127)]; }
  }
  /** A dear piece takes a cheap one that a pawn protects. */
  loses(m: number, cap: number) { const b = this.p.sq; const me = b[m & 127] & 7; if (MG[me] <= MG[cap & 7] + 60 || me === K) return false; const t = (m >> 7) & 127, us = this.p.side; const d = us ? -16 : 16, foe = us ? P : P + 8; return (!((t + d + 1) & 0x88) && b[t + d + 1] === foe) || (!((t + d - 1) & 0x88) && b[t + d - 1] === foe); }
  pick(list: number[], score: number[], i: number) { let j = i; for (let k = i + 1; k < list.length; k++) if (score[k] > score[j]) j = k; if (j !== i) { const m = list[i]; list[i] = list[j]; list[j] = m; const s = score[i]; score[i] = score[j]; score[j] = s; } return list[i]; }
  tick() { if ((++this.nodes & 1023) === 0 && performance.now() > this.end) throw new Stop(); }
  quiet(alpha: number, beta: number, ply: number): number {
    this.tick(); const check = this.p.inCheck(); let best = -INF; if (ply >= MAXPLY) return evaluate(this.p);
    if (!check) { best = evaluate(this.p); if (best >= beta) return best; if (best > alpha) alpha = best; }
    const list = this.lists[ply], sc = this.scores[ply]; list.length = 0; this.p.pseudo(list, !check); this.order(list, sc, 0, ply); const stand = best;
    for (let i = 0; i < list.length; i++) {
      const m = this.pick(list, sc, i); if (!check) { const cap = (m >> 14) & 7; if (stand + MG[cap] + 180 + ((m >> 18) & 7 ? 800 : 0) < alpha) continue; if (sc[i] < 0) continue; }
      if (!this.go(m)) continue; const v = -this.quiet(-beta, -alpha, ply + 1); this.back(); if (v > best) { best = v; if (v > alpha) { alpha = v; if (v >= beta) break; } }
    }
    return best === -INF ? (check ? -MATE + ply : 0) : best;
  }
  search(depth: number, alpha: number, beta: number, ply: number, mayPass: boolean): number {
    const p = this.p; const root = ply === 0; if (!root) { if (p.half >= 100 || this.seen() || (p.half < 2 && insufficient(p))) return p.half >= 100 && p.inCheck() && !p.anyMove() ? -MATE + ply : 0; alpha = Math.max(alpha, -MATE + ply); beta = Math.min(beta, MATE - ply - 1); if (alpha >= beta) return alpha; }
    const check = p.inCheck(); if (check && ply < 60) depth++; if (depth <= 0) return this.quiet(alpha, beta, ply); this.tick(); if (ply >= MAXPLY - 2) return evaluate(p);
    const at = p.ha & MASK; let best = 0; const pv = beta - alpha > 1;
    if (tA[at] === p.ha && tB[at] === p.hb && tKind[at]) { best = tMove[at]; if (!root && !pv && tDepth[at] >= depth) { let s = tScore[at]; if (s > NEAR) s -= ply; else if (s < -NEAR) s += ply; const k = tKind[at]; if (k === EXACT || (k === LOWER && s >= beta) || (k === UPPER && s <= alpha)) return s; } }
    const still = check ? 0 : evaluate(p);
    if (!pv && !check && Math.abs(beta) < NEAR) {
      if (depth <= 3 && still - 95 * depth >= beta) return still; // far ahead anyway
      if (mayPass && depth >= 3 && still >= beta && this.pieces()) { p.pass(); this.path.push(p.ha, p.hb); const v = -this.search(depth - 3 - (depth > 6 ? 1 : 0), -beta, -beta + 1, ply + 1, false); p.unpass(); this.path.length -= 2; if (v >= beta) return v > NEAR ? beta : v; }
    }
    if (!best && depth >= 5 && pv && !root) { this.search(depth - 3, alpha, beta, ply, false); if (tA[at] === p.ha && tB[at] === p.hb) best = tMove[at]; }
    const list = this.lists[ply], sc = this.scores[ply]; list.length = 0; p.pseudo(list); this.order(list, sc, root && this.rootBest ? this.rootBest : best, ply);
    const alpha0 = alpha; let top = -INF, topMove = 0, n = 0; const futile = !pv && !check && depth <= 2 && still + 110 * depth + 40 < alpha && Math.abs(alpha) < NEAR;
    for (let i = 0; i < list.length; i++) {
      const m = this.pick(list, sc, i); if (root && this.skip.has(m)) continue; const loud = (m >> 14) & 15 || (m >> 18) & 7; if (!this.go(m)) continue; n++; const gives = p.inCheck();
      if (futile && !loud && !gives && n > 1) { this.back(); if (top === -INF) top = still; continue; }
      let v: number;
      if (n === 1) v = -this.search(depth - 1, -beta, -alpha, ply + 1, true);
      else {
        let less = 0; if (depth >= 3 && n > 3 && !loud && !check && !gives) { less = 1 + (n > 8 ? 1 : 0) + (depth > 6 && n > 14 ? 1 : 0) - (pv ? 1 : 0); if (less < 0) less = 0; if (less > depth - 2) less = depth - 2; }
        v = -this.search(depth - 1 - less, -alpha - 1, -alpha, ply + 1, true); if (v > alpha && less) v = -this.search(depth - 1, -alpha - 1, -alpha, ply + 1, true); if (v > alpha && v < beta) v = -this.search(depth - 1, -beta, -alpha, ply + 1, true);
      }
      this.back();
      if (v > top) { top = v; topMove = m; if (v > alpha) { alpha = v; if (v >= beta) { if (!loud) { const k = ply * 2; if (this.killers[k] !== m) { this.killers[k + 1] = this.killers[k]; this.killers[k] = m; } const h = p.sq[m & 127] * 128 + ((m >> 7) & 127); this.history[h] += depth * depth; if (this.history[h] > 1e6) for (let j = 0; j < this.history.length; j++) this.history[j] >>= 1; } break; } } }
    }
    if (!n) return root && this.skip.size ? -INF : check ? -MATE + ply : 0;
    if (!(root && this.skip.size)) { let s = top; if (s > NEAR) s += ply; else if (s < -NEAR) s -= ply; if (tA[at] !== p.ha || tB[at] !== p.hb || depth >= tDepth[at] || tKind[at] !== EXACT) { tA[at] = p.ha; tB[at] = p.hb; tMove[at] = topMove; tScore[at] = s; tDepth[at] = depth; tKind[at] = top >= beta ? LOWER : top > alpha0 ? EXACT : UPPER; } }
    if (root) this.rootBest = topMove; return top;
  }
  pieces() { const b = this.p.sq, c = this.p.side << 3; for (let i = 0; i < 64; i++) { const x = b[((i >> 3) << 4) | (i & 7)]; if (x > c + 1 && x < c + 6) return true; } return false; }
  /** The expected play after a move, read from the table. */
  line(first: number, max = 12) { const out = [uci(first)]; let n = 0; const seen = new Set<string>(); if (!this.go(first)) return out; n++; while (out.length < max) { const p = this.p; const key = `${p.ha}:${p.hb}`; const at = p.ha & MASK; if (seen.has(key) || tA[at] !== p.ha || tB[at] !== p.hb || !tMove[at] || tKind[at] === UPPER) break; seen.add(key); const m = p.moves().find((x) => x === tMove[at]); if (!m || !this.go(m)) break; n++; out.push(uci(m)); } while (n--) this.back(); return out; }
}

export const mateIn = (s: number) => (s > NEAR ? Math.ceil((MATE - s) / 2) : s < -NEAR ? -Math.ceil((MATE + s) / 2) : null);
/** Best lines, deeper and deeper, until the depth or the time is used up. Scores are from the side to move. */
export function think(p: Position, before: number[], { depth = 64, ms = Infinity, lines = 1, onInfo }: Limits): Info {
  const legal = p.moves(); let done: Info = { depth: 0, nodes: 0, lines: [] }; if (!legal.length) return done; const s = new Search(p, before); const t0 = performance.now(); const many = Math.min(lines, legal.length); let prev: number[] = [];
  for (let d = 1; d <= Math.min(depth, 64); d++) {
    if (d > 1) s.end = t0 + ms; const got: { m: number; v: number; pv: string[] }[] = []; const keep = { len: s.path.length, past: p.past.length };
    try {
      s.skip = new Set(); for (let i = 0; i < many; i++) {
        s.rootBest = prev[i] && !s.skip.has(prev[i]) ? prev[i] : 0; const was = done.lines[i]; let v: number;
        if (d >= 5 && was && was.mate === null && many === 1) { let lo = was.score - 40, hi = was.score + 40; v = s.search(d, lo, hi, 0, false); if (v <= lo || v >= hi) v = s.search(d, -INF, INF, 0, false); } else v = s.search(d, -INF, INF, 0, false);
        const m = s.rootBest; if (!m) break; got.push({ m, v, pv: s.line(m) }); s.skip.add(m);
      }
    } catch (e) { if (!(e instanceof Stop)) throw e; while (p.past.length > keep.past) { if (p.past[p.past.length - 6] === 0) p.unpass(); else p.unmake(); } s.path.length = keep.len; break; }
    got.sort((a, b) => b.v - a.v); prev = got.map((g) => g.m); done = { depth: d, nodes: s.nodes, lines: got.map((g) => ({ move: uci(g.m), score: g.v, mate: mateIn(g.v), pv: g.pv })) }; onInfo?.(done);
    if (Math.abs(got[0].v) > NEAR && MATE - Math.abs(got[0].v) <= d) break; if (legal.length === 1 && d >= 6 && ms < 1e6) break; if (performance.now() - t0 > ms * 0.55) break;
  }
  done.nodes = s.nodes; return done;
}

// ---- playing strength. Low levels look only one or two moves ahead, judge roughly and sometimes play what comes to mind.
export interface Level { name: string; hint: string; depth: number; ms: number; rough: number; whim: number }
export const LEVELS: Level[] = [
  { name: 'First steps', hint: 'Knows how the pieces move, often gives them away', depth: 1, ms: 300, rough: 230, whim: 0.55 },
  { name: 'Easy', hint: 'Takes what is free, misses most threats', depth: 1, ms: 300, rough: 140, whim: 0.28 },
  { name: 'Casual', hint: 'Sees threats one move ahead, slips now and then', depth: 2, ms: 400, rough: 95, whim: 0.11 },
  { name: 'Steady', hint: 'Seldom gives a piece away', depth: 3, ms: 600, rough: 55, whim: 0.03 },
  { name: 'Keen', hint: 'Finds short tactics', depth: 4, ms: 900, rough: 28, whim: 0 },
  { name: 'Strong', hint: 'Punishes most mistakes', depth: 6, ms: 1200, rough: 9, whim: 0 },
  { name: 'Hard', hint: 'Plays as well as it can in a second', depth: 40, ms: 1100, rough: 0, whim: 0 },
  { name: 'Hardest', hint: 'Thinks for up to four seconds a move', depth: 64, ms: 4000, rough: 0, whim: 0 },
];
export interface Choice { move: string; score: number; mate: number | null }
/** The move a level plays. `chance` gives numbers from 0 to 1. */
export function choose(p: Position, before: number[], level: number, ms?: number, chance: () => number = Math.random): Choice {
  const l = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, level))]; const legal = p.moves(); const time = Math.min(l.ms, ms ?? Infinity);
  if (!l.rough) { const r = think(p, before, { depth: l.depth, ms: time }).lines[0]; return { move: r.move, score: r.score, mate: r.mate }; }
  if (l.whim && chance() < l.whim) { const m = legal[Math.floor(chance() * legal.length)]; return { move: uci(m), score: 0, mate: null }; }
  const s = new Search(p, before); let best = legal[0], top = -Infinity, true_ = 0; const bell = () => (chance() + chance() + chance() - 1.5) / 0.5; const deep = (d: number) => legal.map((m) => { s.go(m); const v = -s.search(d - 1, -INF, INF, 1, true); s.back(); return v; });
  let vals = deep(1); const t0 = performance.now(); s.end = t0 + time; const len = s.path.length, past = p.past.length;
  for (let d = 2; d <= l.depth; d++) { try { vals = deep(d); } catch (e) { if (!(e instanceof Stop)) throw e; while (p.past.length > past) { if (p.past[p.past.length - 6] === 0) p.unpass(); else p.unmake(); } s.path.length = len; break; } }
  legal.forEach((m, i) => { const v = vals[i]; const said = Math.abs(v) > NEAR && level > 0 ? v : v + bell() * l.rough; if (said > top) { top = said; best = m; true_ = v; } }); return { move: uci(best), score: true_, mate: mateIn(true_) };
}
/** The keys of the positions before the present one, for draws by repetition. */
export function replay(fen: string, moves: string[]) { const p = new Position(fen); const before: number[] = []; for (const u of moves) { const m = p.moves().find((x) => uci(x) === u); if (!m) throw new Error(`${u} is not a legal move`); before.push(p.ha, p.hb); p.make(m); } p.past = []; return { p, before }; }

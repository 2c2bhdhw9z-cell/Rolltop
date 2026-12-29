// Solving Sudoku the way a person does: named patterns, easiest first. Used to grade puzzles and to explain hints.
import { bitCount, boxOf, colOf, digitsOf, PEERS, rowOf, UNITS, type Grid } from './engine.ts';

export type Level = 'easy' | 'medium' | 'hard' | 'expert' | 'fiendish';
export const LEVELS: Level[] = ['easy', 'medium', 'hard', 'expert', 'fiendish'];
export interface Mark { cell: number; digit: number }
export interface Step {
  id: string; name: string; score: number; text: string;
  /** The number this step writes down. */
  place?: Mark;
  /** Pencil marks this step rules out. */
  out: Mark[];
  /** Cells the argument rests on, and the pencil marks in them that matter. */
  cells: number[]; marks: Mark[];
  /** Rows (0..8), columns (9..17) and boxes (18..26) to shade. */
  units: number[];
  /** Numbers already on the board that block something. */
  because: number[];
}
export interface State { g: Grid; cand: number[] }
const bit = (d: number) => 1 << (d - 1);
const SEES: Uint8Array[] = PEERS.map((p) => { const a = new Uint8Array(81); p.forEach((c) => { a[c] = 1; }); return a; });
const seesAll = (cells: number[]) => { const out: number[] = []; for (const c of PEERS[cells[0]]) { let ok = true; for (let i = 1; i < cells.length && ok; i++) ok = !!SEES[cells[i]][c]; if (ok) out.push(c); } return out; };

const BOXES = ['top left', 'top middle', 'top right', 'middle left', 'centre', 'middle right', 'bottom left', 'bottom middle', 'bottom right'];
export const unitName = (u: number) => (u < 9 ? `row ${u + 1}` : u < 18 ? `column ${u - 8}` : `the ${BOXES[u - 18]} box`);
export const cellName = (c: number) => `row ${rowOf(c) + 1}, column ${colOf(c) + 1}`;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const and = (l: (string | number)[]) => (l.length < 2 ? String(l[0] ?? '') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

/** Pencil marks that follow from the numbers on the board, without those struck out before. */
export function candidates(g: Grid, struck?: number[]): number[] {
  const rows = new Uint16Array(9); const cols = new Uint16Array(9); const boxes = new Uint16Array(9);
  for (let c = 0; c < 81; c++) if (g[c]) { const b = bit(g[c]); rows[rowOf(c)] |= b; cols[colOf(c)] |= b; boxes[boxOf(c)] |= b; }
  return g.map((v, c) => (v ? 0 : 511 & ~(rows[rowOf(c)] | cols[colOf(c)] | boxes[boxOf(c)]) & ~(struck?.[c] || 0)));
}
const step = (id: string, name: string, score: number, text: string, more: Partial<Step>): Step => ({ id, name, score, text, out: [], cells: [], marks: [], units: [], because: [], ...more });
const ruled = (s: State, cells: number[], mask: number): Mark[] => { const out: Mark[] = []; for (const c of cells) { const m = s.cand[c] & mask; if (m) for (const d of digitsOf(m)) out.push({ cell: c, digit: d }); } return out; };
const marksOf = (s: State, cells: number[], mask = 511) => ruled(s, cells, mask);

// ---- numbers that can be written down at once
function* fullHouse(s: State): Generator<Step> {
  for (let u = 0; u < 27; u++) { let n = 0; let at = -1; for (const c of UNITS[u]) if (!s.g[c]) { n++; at = c; } if (n === 1 && bitCount(s.cand[at]) === 1) { const d = digitsOf(s.cand[at])[0]; yield step('full', 'Last empty cell', 1, `${cap(unitName(u))} has one empty cell left. The missing number is ${d}.`, { place: { cell: at, digit: d }, cells: [at], units: [u] }); } }
}
function* hiddenSingle(s: State, boxes: boolean): Generator<Step> {
  for (let u = boxes ? 18 : 0; u < (boxes ? 27 : 18); u++) {
    let once = 0; let twice = 0; for (const c of UNITS[u]) { const m = s.cand[c]; twice |= once & m; once |= m; }
    const only = once & ~twice; if (!only) continue;
    for (const d of digitsOf(only)) {
      const at = UNITS[u].find((c) => s.cand[c] & bit(d))!; if (UNITS[u].some((c) => s.g[c] === d)) continue;
      const because = new Set<number>(); for (const c of UNITS[u]) if (!s.g[c] && c !== at) { const b = PEERS[c].filter((p) => s.g[p] === d); const known = b.find((x) => because.has(x)); if (known === undefined && b.length) because.add(b[0]); }
      yield step(boxes ? 'hidden-box' : 'hidden-line', 'Only place', boxes ? 1.2 : 1.5, `In ${unitName(u)}, ${d} fits in one cell only. Every other empty cell there is ruled out for ${d}.`, { place: { cell: at, digit: d }, cells: [at], units: [u], because: [...because] });
    }
  }
}
function* nakedSingle(s: State): Generator<Step> {
  for (let c = 0; c < 81; c++) if (!s.g[c] && bitCount(s.cand[c]) === 1) {
    const d = digitsOf(s.cand[c])[0]; const seen = new Set<number>(); const because = PEERS[c].filter((p) => s.g[p] && !seen.has(s.g[p]) && seen.add(s.g[p]));
    yield step('naked', 'Only number', 2.3, `Only ${d} can go in ${cellName(c)}. ${because.length === 8 ? 'It sees all the other numbers already.' : 'All the other numbers are ruled out there.'}`, { place: { cell: c, digit: d }, cells: [c], because });
  }
}

// ---- pencil marks that can be struck out
function* pointing(s: State): Generator<Step> {
  for (let b = 18; b < 27; b++) for (let d = 1; d <= 9; d++) {
    const at = UNITS[b].filter((c) => s.cand[c] & bit(d)); if (at.length < 2 || at.length > 3) continue;
    for (const line of [at.every((c) => rowOf(c) === rowOf(at[0])) ? rowOf(at[0]) : -1, at.every((c) => colOf(c) === colOf(at[0])) ? 9 + colOf(at[0]) : -1]) {
      if (line < 0) continue; const out = ruled(s, UNITS[line].filter((c) => boxOf(c) !== b - 18), bit(d)); if (!out.length) continue;
      yield step('pointing', 'Pointing', 2.6, `In ${unitName(b)}, ${d} can only be in ${unitName(line)}. So ${unitName(line)} has its ${d} there, and the rest of it cannot be ${d}.`, { out, cells: at, marks: marksOf(s, at, bit(d)), units: [b, line] });
    }
  }
}
function* claiming(s: State): Generator<Step> {
  for (let u = 0; u < 18; u++) for (let d = 1; d <= 9; d++) {
    const at = UNITS[u].filter((c) => s.cand[c] & bit(d)); if (at.length < 2 || at.length > 3 || !at.every((c) => boxOf(c) === boxOf(at[0]))) continue;
    const b = 18 + boxOf(at[0]); const out = ruled(s, UNITS[b].filter((c) => !UNITS[u].includes(c)), bit(d)); if (!out.length) continue;
    yield step('claiming', 'Claiming', 2.8, `In ${unitName(u)}, ${d} only fits inside ${unitName(b)}. So the other cells of that box cannot be ${d}.`, { out, cells: at, marks: marksOf(s, at, bit(d)), units: [u, b] });
  }
}
function* combos<T>(list: T[], n: number, from = 0, head: T[] = []): Generator<T[]> { if (head.length === n) { yield head; return; } for (let i = from; i <= list.length - (n - head.length); i++) yield* combos(list, n, i + 1, [...head, list[i]]); }
const SUB = ['', '', 'pair', 'triple', 'quad'];
function* nakedSet(s: State, n: number): Generator<Step> {
  for (const u of [18, 19, 20, 21, 22, 23, 24, 25, 26, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]) {
    const open = UNITS[u].filter((c) => s.cand[c]); if (open.length <= n) continue; const few = open.filter((c) => bitCount(s.cand[c]) <= n); if (few.length < n) continue;
    for (const set of combos(few, n)) {
      let m = 0; for (const c of set) m |= s.cand[c]; if (bitCount(m) !== n) continue;
      const shared = UNITS.map((_, i) => i).filter((i) => set.every((c) => UNITS[i].includes(c))); const reach = [...new Set(shared.flatMap((i) => UNITS[i]))].filter((c) => !set.includes(c));
      const out = ruled(s, reach, m); if (!out.length) continue; const ds = digitsOf(m);
      yield step(`naked-${SUB[n]}`, `Naked ${SUB[n]}`, [0, 0, 3, 3.6, 5][n], `These ${NUM[n]} cells in ${unitName(u)} hold only ${and(ds)} between them. They use up ${n === 2 ? 'both' : `all ${NUM[n]}`}, so no other cell there can have them.`, { out, cells: set, marks: marksOf(s, set, m), units: shared.length > 1 ? shared : [u] });
    }
  }
}
function* hiddenSet(s: State, n: number): Generator<Step> {
  for (let i = 0; i < 27; i++) {
    const u = (i + 18) % 27; const where: number[] = Array(10).fill(0); const cells = UNITS[u]; for (let k = 0; k < 9; k++) for (const d of digitsOf(s.cand[cells[k]])) where[d] |= 1 << k;
    const ds = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => where[d] && bitCount(where[d]) <= n); if (ds.length < n) continue;
    for (const set of combos(ds, n)) {
      let w = 0; for (const d of set) w |= where[d]; if (bitCount(w) !== n) continue;
      const at = cells.filter((_, k) => w & (1 << k)); let m = 0; for (const d of set) m |= bit(d); const out = ruled(s, at, 511 & ~m); if (!out.length) continue;
      yield step(`hidden-${SUB[n]}`, `Hidden ${SUB[n]}`, [0, 0, 3.4, 4, 5.4][n], `In ${unitName(u)}, ${and(set)} fit in these ${NUM[n]} cells only. So the ${NUM[n]} cells are taken, and nothing else can go in them.`, { out, cells: at, marks: marksOf(s, at, m), units: [u] });
    }
  }
}
const FISH = ['', '', 'X-wing', 'Swordfish', 'Jellyfish'];
function* fish(s: State, n: number): Generator<Step> {
  for (const base of [0, 9]) for (let d = 1; d <= 9; d++) {
    const lines: { u: number; m: number }[] = []; for (let u = base; u < base + 9; u++) { let m = 0; for (let k = 0; k < 9; k++) if (s.cand[UNITS[u][k]] & bit(d)) m |= 1 << k; const c = bitCount(m); if (c >= 2 && c <= n) lines.push({ u, m }); }
    if (lines.length < n) continue;
    for (const set of combos(lines, n)) {
      let m = 0; for (const l of set) m |= l.m; if (bitCount(m) !== n) continue;
      const cross = digitsOf(m).map((k) => k - 1 + (base ? 0 : 9)); const lineIds = set.map((l) => l.u);
      const out = ruled(s, cross.flatMap((u) => UNITS[u]).filter((c) => !lineIds.some((u) => UNITS[u].includes(c))), bit(d)); if (!out.length) continue;
      const at = lineIds.flatMap((u) => UNITS[u]).filter((c) => s.cand[c] & bit(d)); const what = base ? ['columns', 'rows'] : ['rows', 'columns'];
      yield step(FISH[n].toLowerCase(), FISH[n], [0, 0, 3.2, 3.8, 5.2][n], `In ${what[0]} ${and(lineIds.map((u) => (u % 9) + 1))}, ${d} only fits in ${what[1]} ${and(cross.map((u) => (u % 9) + 1))}. Those ${NUM[n]} ${what[1]} get their ${d} there, so their other cells cannot be ${d}.`, { out, cells: at, marks: marksOf(s, at, bit(d)), units: lineIds });
    }
  }
}
function* xyWing(s: State): Generator<Step> {
  for (let p = 0; p < 81; p++) if (bitCount(s.cand[p]) === 2) {
    const near = PEERS[p].filter((c) => bitCount(s.cand[c]) === 2 && bitCount(s.cand[c] & s.cand[p]) === 1);
    for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
      const a = near[i]; const b = near[j]; const z = s.cand[a] & s.cand[b]; if (bitCount(z) !== 1 || z & s.cand[p] || (s.cand[a] | s.cand[b] | s.cand[p]) !== (s.cand[p] | z)) continue; if ((s.cand[a] & s.cand[p]) === (s.cand[b] & s.cand[p])) continue;
      const out = ruled(s, seesAll([a, b]), z); if (!out.length) continue; const [x, y] = digitsOf(s.cand[p]); const d = digitsOf(z)[0]; const ax = s.cand[a] & bit(x) ? a : b; const by = ax === a ? b : a;
      yield step('xy-wing', 'XY-wing', 4.2, `${cap(cellName(p))} is ${x} or ${y}. If it is ${x}, then ${cellName(ax)} is ${d}. If it is ${y}, then ${cellName(by)} is ${d}. One of the two is ${d}, so a cell that sees both cannot be.`, { out, cells: [p, a, b], marks: marksOf(s, [p, a, b]) });
    }
  }
}
function* xyzWing(s: State): Generator<Step> {
  for (let p = 0; p < 81; p++) if (bitCount(s.cand[p]) === 3) {
    const near = PEERS[p].filter((c) => bitCount(s.cand[c]) === 2 && (s.cand[c] & ~s.cand[p]) === 0);
    for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
      const a = near[i]; const b = near[j]; const z = s.cand[a] & s.cand[b]; if (bitCount(z) !== 1) continue; const out = ruled(s, seesAll([p, a, b]), z); if (!out.length) continue; const d = digitsOf(z)[0];
      yield step('xyz-wing', 'XYZ-wing', 4.4, `Whatever goes in ${cellName(p)}, one of these three cells is ${d}. So a cell that sees all three cannot be ${d}.`, { out, cells: [p, a, b], marks: marksOf(s, [p, a, b]) });
    }
  }
}
function strongLinks(s: State, d: number): [number, number, number][] { const out: [number, number, number][] = []; for (let u = 0; u < 27; u++) { const at = UNITS[u].filter((c) => s.cand[c] & bit(d)); if (at.length === 2) out.push([at[0], at[1], u]); } return out; }
function* wWing(s: State): Generator<Step> {
  const two: number[] = []; for (let c = 0; c < 81; c++) if (bitCount(s.cand[c]) === 2) two.push(c); const links: [number, number, number][][] = [];
  for (let i = 0; i < two.length; i++) for (let j = i + 1; j < two.length; j++) {
    const a = two[i]; const b = two[j]; if (s.cand[a] !== s.cand[b] || SEES[a][b]) continue; const ds = digitsOf(s.cand[a]);
    for (const [link, z] of [[ds[0], ds[1]], [ds[1], ds[0]]]) {
      const out = ruled(s, seesAll([a, b]), bit(z)); if (!out.length) continue;
      for (const [p, q, u] of (links[link] ||= strongLinks(s, link))) {
        if ([p, q].some((x) => x === a || x === b) || !((SEES[a][p] && SEES[b][q]) || (SEES[a][q] && SEES[b][p]))) continue;
        yield step('w-wing', 'W-wing', 4.4, `${cap(cellName(a))} and ${cellName(b)} are both ${ds[0]} or ${ds[1]}. They cannot both be ${link}, because ${unitName(u)} would have no place left for its ${link}. So one of them is ${z}, and a cell that sees both cannot be.`, { out, cells: [a, b, p, q], marks: [...marksOf(s, [a, b]), ...marksOf(s, [p, q], bit(link))], units: [u] });
      }
    }
  }
}
function* colouring(s: State): Generator<Step> {
  for (let d = 1; d <= 9; d++) {
    const links = strongLinks(s, d); if (links.length < 2) continue; const next = new Map<number, Set<number>>(); for (const [a, b] of links) { if (!next.has(a)) next.set(a, new Set()); if (!next.has(b)) next.set(b, new Set()); next.get(a)!.add(b); next.get(b)!.add(a); }
    const done = new Set<number>();
    for (const start of next.keys()) {
      if (done.has(start)) continue; const sides: number[][] = [[start], []]; const side = new Map([[start, 0]]); const queue = [start]; done.add(start);
      while (queue.length) { const c = queue.shift()!; for (const n of next.get(c)!) if (!side.has(n)) { const k = 1 - side.get(c)!; side.set(n, k); sides[k].push(n); done.add(n); queue.push(n); } }
      if (side.size < 4) continue; const all = [...sides[0], ...sides[1]];
      for (const k of [0, 1]) if (sides[k].some((a, i) => sides[k].slice(i + 1).some((b) => SEES[a][b]))) yield step('colouring', 'Colouring', 4.5, `These cells are linked: ${d} is either in all cells of one colour or in all of the other. Two cells of one colour see each other, so that colour cannot be right.`, { out: ruled(s, sides[k], bit(d)), cells: all, marks: marksOf(s, all, bit(d)) });
      const out: Mark[] = []; for (let c = 0; c < 81; c++) if (s.cand[c] & bit(d) && !side.has(c) && sides[0].some((a) => SEES[a][c]) && sides[1].some((a) => SEES[a][c])) out.push({ cell: c, digit: d });
      if (out.length) yield step('colouring', 'Colouring', 4.5, `These cells are linked: ${d} is either in all cells of one colour or in all of the other. A cell that sees both colours cannot be ${d}.`, { out, cells: all, marks: marksOf(s, all, bit(d)) });
    }
  }
}
function* xyChain(s: State): Generator<Step> {
  const two: number[] = []; for (let c = 0; c < 81; c++) if (bitCount(s.cand[c]) === 2) two.push(c); if (two.length < 4) return;
  for (let len = 4; len <= 9; len++) for (const start of two) for (const z of digitsOf(s.cand[start])) {
    const path = [start]; let budget = 1500; let found: Step | null = null;
    const go = (at: number, carry: number): boolean => { // `at` is `carry` if the start is not z
      if (path.length === len) {
        if (carry !== z || SEES[start][at]) return false; const out = ruled(s, seesAll([start, at]).filter((c) => !path.includes(c)), bit(z)); if (!out.length) return false;
        found = step('xy-chain', 'Chain of pairs', 6, `Follow the ${NUM[len] || len} cells from ${cellName(start)}. If the first is not ${z}, each one settles the next, and the last, ${cellName(at)}, is ${z}. One end is ${z} for sure, so a cell that sees both ends cannot be.`, { out, cells: path.slice(), marks: marksOf(s, path) }); return true;
      }
      if (budget-- < 0) return false;
      for (const c of two) if (SEES[at][c] && s.cand[c] & bit(carry) && !path.includes(c)) { path.push(c); if (go(c, digitsOf(s.cand[c] & ~bit(carry))[0])) return true; path.pop(); }
      return false;
    };
    if (go(start, digitsOf(s.cand[start] & ~bit(z))[0])) yield found!;
  }
}

/** All patterns, easiest first. */
const FINDERS: ((s: State) => Generator<Step>)[] = [fullHouse, (s) => hiddenSingle(s, true), (s) => hiddenSingle(s, false), nakedSingle, pointing, claiming, (s) => nakedSet(s, 2), (s) => hiddenSet(s, 2), (s) => nakedSet(s, 3), (s) => hiddenSet(s, 3), (s) => fish(s, 2), (s) => fish(s, 3), xyWing, xyzWing, wWing, colouring, (s) => nakedSet(s, 4), (s) => fish(s, 4), (s) => hiddenSet(s, 4), xyChain];
export function nextStep(s: State): Step | null { for (const f of FINDERS) for (const r of f(s)) return r; return null; }
export function apply(s: State, st: Step) {
  for (const o of st.out) s.cand[o.cell] &= ~bit(o.digit);
  if (st.place) { const { cell, digit } = st.place; s.g[cell] = digit; s.cand[cell] = 0; for (const p of PEERS[cell]) s.cand[p] &= ~bit(digit); }
}
const LEVEL_OF: Record<string, Level> = { full: 'easy', 'hidden-box': 'easy', 'hidden-line': 'easy', naked: 'medium', pointing: 'hard', claiming: 'hard', 'naked-pair': 'hard', 'hidden-pair': 'hard', 'naked-triple': 'hard', 'hidden-triple': 'hard', 'x-wing': 'expert', swordfish: 'expert', 'xy-wing': 'expert', 'xyz-wing': 'expert' };
export interface Grade { solved: boolean; level: Level; score: number; hardest: string; used: Record<string, number>; left: Grid }
/** Solves a puzzle by reasoning only and tells how hard that was. */
export function grade(givens: Grid): Grade {
  const s: State = { g: givens.slice(), cand: candidates(givens) }; const used: Record<string, number> = {}; let level: Level = 'easy'; let score = 0; let top = 0; let hardest = '';
  for (;;) {
    if (s.g.every(Boolean)) return { solved: true, level, score: Math.round(score), hardest, used, left: s.g };
    const st = nextStep(s); if (!st) return { solved: false, level: 'fiendish', score: Math.round(score), hardest, used, left: s.g };
    apply(s, st); used[st.id] = (used[st.id] || 0) + 1; score += st.score; if (st.score > top) { top = st.score; hardest = st.name; }
    const l = LEVEL_OF[st.id] || 'fiendish'; if (LEVELS.indexOf(l) > LEVELS.indexOf(level)) level = l;
  }
}
/** The way to the next number: the steps that are really needed for it, in order. Empty when no known pattern helps. */
export function explain(g: Grid, struck?: number[]): Step[] {
  const s: State = { g: g.slice(), cand: candidates(g, struck) }; const chain: Step[] = [];
  for (let i = 0; i < 80; i++) { const st = nextStep(s); if (!st) return chain.length ? chain : []; chain.push(st); if (st.place) break; apply(s, st); }
  const last = chain[chain.length - 1]; if (!last.place) return chain;
  // Leave out every strike the number does not rest on.
  const holds = (list: Step[]) => {
    const t: State = { g: g.slice(), cand: candidates(g, struck) };
    for (const st of list) { if (!st.place && !stillTrue(t, st)) return null; if (st.place) break; apply(t, st); }
    for (const f of FINDERS.slice(0, 4)) for (const x of f(t)) if (x.place!.cell === last.place!.cell && x.place!.digit === last.place!.digit) return x; return null;
  };
  let need = chain.slice(0, -1); for (let i = need.length - 1; i >= 0; i--) { const less = need.filter((_, k) => k !== i); if (holds(less)) need = less; }
  return [...need, holds(need) || last];
}
/** Does a strike still follow when other strikes before it are left out? */
function stillTrue(s: State, st: Step): boolean {
  for (const f of FINDERS.slice(4)) for (const x of f(s)) { if (x.id !== st.id) break; if (x.text === st.text && x.cells.length === st.cells.length && x.cells.every((c) => st.cells.includes(c))) return true; }
  return false;
}

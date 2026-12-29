// Sudoku without a screen: the grid and a fast solver. The reasoning a person would use is in logic.ts, the generator in make.ts.

export type Grid = number[]; // 81 cells, 0 is empty
export const rowOf = (c: number) => (c / 9) | 0;
export const colOf = (c: number) => c % 9;
export const boxOf = (c: number) => ((c / 27) | 0) * 3 + (((c % 9) / 3) | 0);
/** 27 units of nine cells: rows 0..8, columns 9..17, boxes 18..26. */
export const UNITS: number[][] = [
  ...Array.from({ length: 9 }, (_, r) => Array.from({ length: 9 }, (_, i) => r * 9 + i)),
  ...Array.from({ length: 9 }, (_, c) => Array.from({ length: 9 }, (_, i) => i * 9 + c)),
  ...Array.from({ length: 9 }, (_, b) => Array.from({ length: 9 }, (_, i) => ((b / 3) | 0) * 27 + (b % 3) * 3 + ((i / 3) | 0) * 9 + (i % 3))),
];
export const PEERS: number[][] = Array.from({ length: 81 }, (_, c) => {
  const s = new Set([...UNITS[rowOf(c)], ...UNITS[9 + colOf(c)], ...UNITS[18 + boxOf(c)]]); s.delete(c); return [...s].sort((a, b) => a - b);
});
export const parse = (s: string): Grid => { const t = s.replace(/[^0-9._*]/g, '').replace(/[._*]/g, '0'); return t.length === 81 ? [...t].map(Number) : []; };
export const show = (g: Grid) => g.join('');

export type Rng = () => number;
/** A small generator of random numbers that gives the same row for the same word. */
export function rngFrom(seed: string): Rng {
  let h = 1779033703 ^ seed.length; for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = (h ^ (h >>> 16)) >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function shuffled<T>(list: readonly T[], rng: Rng): T[] { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = (rng() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }

const BITS = new Uint8Array(512); for (let i = 1; i < 512; i++) BITS[i] = BITS[i >> 1] + (i & 1);
export const bitCount = (m: number) => BITS[m];
export const digitsOf = (m: number) => { const out: number[] = []; for (let d = 1; d <= 9; d++) if (m & (1 << (d - 1))) out.push(d); return out; };

/** Finds up to `limit` solutions. Always works on the cell with the fewest choices. */
export function solve(grid: Grid, limit = 2, rng?: Rng): { count: number; solution: Grid | null } {
  const rows = new Uint16Array(9); const cols = new Uint16Array(9); const boxes = new Uint16Array(9); const g = grid.slice(); const empty: number[] = [];
  for (let c = 0; c < 81; c++) {
    if (!g[c]) { empty.push(c); continue; }
    const b = 1 << (g[c] - 1); if ((rows[rowOf(c)] | cols[colOf(c)] | boxes[boxOf(c)]) & b) return { count: 0, solution: null };
    rows[rowOf(c)] |= b; cols[colOf(c)] |= b; boxes[boxOf(c)] |= b;
  }
  let count = 0; let solution: Grid | null = null;
  const go = (left: number): boolean => {
    if (!left) { count++; if (!solution) solution = g.slice(); return count >= limit; }
    let at = -1; let best = 10; let mask = 0;
    for (let i = 0; i < left; i++) { const c = empty[i]; const m = 511 & ~(rows[rowOf(c)] | cols[colOf(c)] | boxes[boxOf(c)]); const n = BITS[m]; if (n < best) { best = n; at = i; mask = m; if (n < 2) break; } }
    if (!best) return false;
    const c = empty[at]; empty[at] = empty[left - 1]; empty[left - 1] = c; const r = rowOf(c); const k = colOf(c); const x = boxOf(c);
    const order = rng ? shuffled(digitsOf(mask), rng) : digitsOf(mask);
    for (const d of order) {
      const b = 1 << (d - 1); g[c] = d; rows[r] |= b; cols[k] |= b; boxes[x] |= b;
      const stop = go(left - 1); rows[r] &= ~b; cols[k] &= ~b; boxes[x] &= ~b; if (stop) return true;
    }
    g[c] = 0; empty[left - 1] = empty[at]; empty[at] = c; return false;
  };
  go(empty.length); return { count, solution };
}
export const isUnique = (g: Grid) => solve(g, 2).count === 1;
export const fullGrid = (rng: Rng): Grid => solve(Array(81).fill(0), 1, rng).solution!;

/** Cells that break the rule: the same number twice in a row, column or box. */
export function clashes(g: Grid): Set<number> { const s = new Set<number>(); for (const u of UNITS) for (let i = 0; i < 9; i++) if (g[u[i]]) for (let j = i + 1; j < 9; j++) if (g[u[i]] === g[u[j]]) { s.add(u[i]); s.add(u[j]); } return s; }

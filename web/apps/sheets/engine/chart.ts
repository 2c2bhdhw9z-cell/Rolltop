// Which part of a range is headings, which is labels and which are the numbers of a chart.
import type { Chart } from './book';
import type { Rect, Scalar } from './core';
export interface Layout { /** columns (or rows) with numbers */ series: number[]; /** the one with labels or x values */ cat: number | null; /** row (or column) with the names */ head: number | null; from: number; to: number }
export function chartLayout(c: Pick<Chart, 'kind' | 'byRow' | 'head' | 'labels'>, on: Rect, at: (r: number, c: number) => Scalar): Layout {
  const val = (line: number, i: number) => (c.byRow ? at(line, i) : at(i, line)); const l1 = c.byRow ? on.r1 : on.c1, l2 = c.byRow ? on.r2 : on.c2, a = c.byRow ? on.c1 : on.r1, z = c.byRow ? on.c2 : on.r2; const text = (v: Scalar) => typeof v === 'string' && v !== '';
  let head = c.head; if (head === undefined) { let t = 0, n = 0; for (let l = l1; l <= l2; l++) { const v = val(l, a); if (text(v)) t++; else if (typeof v === 'number') n++; } head = z > a && t > 0 && n === 0; if (!head && z > a && n > 0 && l2 > l1 && (val(l1, a) === null || val(l1, a) === '')) head = true; }
  const from = head ? Math.min(a + 1, z) : a; let labels = c.labels; if (labels === undefined) { let t = 0, n = 0; for (let i = from; i <= Math.min(z, from + 50); i++) { const v = val(l1, i); if (text(v)) t++; else if (typeof v === 'number') n++; } labels = l2 > l1 && (t > n || c.kind === 'scatter' || (head && (val(l1, a) === null || val(l1, a) === ''))); }
  const series: number[] = []; for (let l = labels ? l1 + 1 : l1; l <= l2; l++) { let any = false; for (let i = from; i <= z && !any; i++) any = typeof val(l, i) === 'number'; if (any) series.push(l); } return { series, cat: labels ? l1 : null, head: head ? a : null, from, to: z };
}

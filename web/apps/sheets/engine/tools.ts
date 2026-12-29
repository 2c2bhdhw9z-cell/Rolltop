// What a person does with blocks of cells: fill, sort, filter, rules, drop-downs, CSV.
import { inRect, isErr, parts, daysIn, serial, tidy, type Rect, type Scalar, Matrix, parseRect } from './core';
import { Draft, cellAt, isFull, newBook, newSheet, styleNo, used, withSheet, Styles, type Book, type Cell, type CondRule, type FilterCol, type Sheet, type Style, type ValidRule } from './book';
import { Calc, cmp, evalAt, toText } from './calc';
import { matcher } from './fn';
import { moveRefs } from './parse';
import { isDateFormat, show } from './numfmt';
import { parseTyped, plainNumber, type Locale } from './input';

// ---- fill
const LISTS = [['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], ['Q1', 'Q2', 'Q3', 'Q4'], ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'], ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']];
const ALL = [...LISTS, ...LISTS.filter((_, i) => i !== 2).map((l) => l.map((w) => w.slice(0, 3))), ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'], ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']];
type Next = (k: number) => Cell['v']; // k: 1 is the first cell after the source, 0 the last source cell, negative goes back
function series(vals: (Cell | undefined)[], dates: boolean, step: boolean): Next | null {
  const n = vals.length, v = vals.map((x) => x?.v); if (vals.some((x) => !x || x.f !== undefined || x.v === undefined)) return null;
  if (v.every((x) => typeof x === 'number')) {
    const l = v as number[]; const d = l.length > 1 ? tidy((l[n - 1] - l[0]) / (n - 1)) : dates ? 1 : step ? 1 : 0; if (n === 1 && !dates && !step) return null;
    if (dates && n > 1) { const p = l.map((x) => parts(x)); const m = (p[1].y - p[0].y) * 12 + p[1].m - p[0].m; const end = p.every((q) => q.d === daysIn(q.y, q.m)); if (m && l.every((x) => Number.isInteger(x)) && p.every((q, i) => (end || q.d === p[0].d) && (q.y - p[0].y) * 12 + q.m - p[0].m === m * i)) return (k) => { const t = p[n - 1].y * 12 + p[n - 1].m - 1 + m * k, y = Math.floor(t / 12), mo = (t % 12) + 1; return serial(y, mo, end ? daysIn(y, mo) : Math.min(p[0].d, daysIn(y, mo))); }; }
    if (l.every((x, i) => Math.abs(x - (l[0] + d * i)) < 1e-9 * Math.max(1, Math.abs(x)))) return (k) => tidy(l[n - 1] + d * k); if (n < 3) return (k) => tidy(l[n - 1] + d * k);
    const mx = (n - 1) / 2, my = l.reduce((a, b) => a + b, 0) / n; let a = 0, b = 0; l.forEach((y, x) => { a += (x - mx) * (y - my); b += (x - mx) ** 2; }); return (k) => Number((my + (a / b) * (n - 1 + k - mx)).toPrecision(12));
  }
  if (v.every((x) => typeof x === 'string')) {
    const l = v as string[];
    for (const w of ALL) { const at = l.map((s) => w.findIndex((q) => q.toLowerCase() === s.trim().toLowerCase())); if (at.every((i) => i >= 0)) { const d = n > 1 ? at[1] - at[0] : 1; if (at.every((x, i) => (((at[0] + d * i - x) % w.length) + w.length) % w.length === 0)) { const s = l[0], how = s === s.toUpperCase() && s.length > 1 && !/\d/.test(s) ? (t: string) => t.toUpperCase() : s === s.toLowerCase() ? (t: string) => t.toLowerCase() : (t: string) => t; return (k) => how(w[(((at[n - 1] + d * k) % w.length) + w.length) % w.length]); } } }
    const m = l.map((s) => /^(.*?)(\d+)(\D*)$/.exec(s)); if (m.every((x) => x && x[1] === m[0]![1] && x[3] === m[0]![3] && x[2].length < 16)) { const a = m.map((x) => +x![2]), d = n > 1 ? a[1] - a[0] : 1; if (d && a.every((x, i) => x === a[0] + d * i)) { const w = m[0]![2][0] === '0' ? m[0]![2].length : 0; return (k) => m[0]![1] + String(Math.max(0, a[n - 1] + d * k)).padStart(w, '0') + m[0]![3]; } }
  }
  return null;
}
/** Continues `src` over `to` (which contains it and is longer in one direction). `step` counts up even from a single number, `copy` never counts. */
export function fill(b: Book, id: string, src: Rect, to: Rect, how: 'auto' | 'copy' | 'step' = 'auto'): Book {
  const s = b.sheets.find((x) => x.id === id)!; const down = to.r1 !== src.r1 || to.r2 !== src.r2; const len = down ? src.r2 - src.r1 + 1 : src.c2 - src.c1 + 1;
  return withSheet(b, id, (d) => {
    const lines = down ? [src.c1, src.c2] : [src.r1, src.r2];
    for (let l = lines[0]; l <= lines[1]; l++) {
      const at = (i: number) => (down ? cellAt(s, src.r1 + i, l) : cellAt(s, l, src.c1 + i)); const cells = Array.from({ length: len }, (_, i) => at(i));
      const kind = (x: Cell | undefined, i: number) => { if (!x || x.f !== undefined || x.v === undefined) return 'x'; if (typeof x.v === 'number') return isDateFormat(b.styles[down ? styleNo(s, src.r1 + i, l) : styleNo(s, l, src.c1 + i)]?.nf) ? 'd' : 'n'; return typeof x.v; };
      const runs: { a: number; n: number; f: Next | null }[] = []; for (let i = 0; i < len; ) { const k = kind(cells[i], i); let e = i + 1; while (e < len && kind(cells[e], e) === k) e++; let f = how === 'copy' || k === 'x' ? null : series(cells.slice(i, e), k === 'd', how === 'step'); if (!f && how !== 'copy' && k === 'string' && e - i > 1) { for (let j = i; j < e; j++) { runs.push({ a: j, n: 1, f: null }); } i = e; continue; } runs.push({ a: i, n: e - i, f }); i = e; }
      const put = (i: number) => {
        const turn = Math.floor(i / len), p = i - turn * len, run = runs.find((q) => p >= q.a && p < q.a + q.n)!; const from = cells[p]; const r = down ? src.r1 + i : l, c = down ? l : src.c1 + i;
        let x: Cell | undefined = from && { ...from, n: undefined }; if (from?.f !== undefined) x = { ...x, f: moveRefs(from.f, down ? turn * len : 0, down ? 0 : turn * len) }; else if (x && run.f) x = { ...x, v: run.f(turn > 0 ? (turn - 1) * run.n + (p - run.a) + 1 : turn * run.n + (p - run.a) + 1 - run.n) };
        d.set(r, c, x);
      };
      const a = down ? to.r1 - src.r1 : to.c1 - src.c1, z = down ? to.r2 - src.r1 : to.c2 - src.c1; for (let i = a; i < 0; i++) put(i); for (let i = len; i <= z; i++) put(i);
    }
  });
}

// ---- sort
export interface SortKey { col: number; desc?: boolean }
export function sortRows(b: Book, id: string, on: Rect, keys: SortKey[], calc: Calc): Book {
  const st = calc.states.get(id)!; const n = on.r2 - on.r1 + 1; const cols = keys.map((k) => ({ l: Array.from({ length: n }, (_, i) => calc.at(st, on.r1 + i, k.col)), d: k.desc ? -1 : 1 }));
  const order = Array.from({ length: n }, (_, i) => i).sort((p, q) => { for (const { l, d } of cols) { const x = l[p] === '' ? null : l[p], y = l[q] === '' ? null : l[q]; if (x === null || y === null) { if (x !== y) return x === null ? 1 : -1; continue; } const e = Number(isErr(x)) - Number(isErr(y)); if (e) return e; if (isErr(x) || isErr(y)) continue; const c = cmp(x, y) * d; if (c) return c; } return p - q; });
  if (order.every((v, i) => v === i)) return b; const s = st.sheet;
  return withSheet(b, id, (d) => { order.forEach((from, i) => { if (from === i) return; for (let c = on.c1; c <= on.c2; c++) { const x = cellAt(s, on.r1 + from, c); const y = d.get(on.r1 + i, c); if (!x && !y) continue; d.set(on.r1 + i, c, x?.f !== undefined ? { ...x, f: moveRefs(x.f, i - from, 0) } : x); } }); });
}
/** The block of cells around a cell, up to the next empty row and column. */
export function region(s: Sheet, r: number, c: number, calc?: Calc): Rect {
  const full = (y: number, x: number) => isFull(cellAt(s, y, x)) || (!!calc && calc.spillOwner(s.id, y, x) !== null); const o = { r1: r, c1: c, r2: r, c2: c }; const u = calc ? calc.extentOf(s.id) : used(s);
  for (let more = true; more; ) { more = false; const row = (y: number) => { if (y < 0 || y > u.r2) return false; for (let x = Math.max(0, o.c1 - 1); x <= Math.min(u.c2, o.c2 + 1); x++) if (full(y, x)) return true; return false; }, col = (x: number) => { if (x < 0 || x > u.c2) return false; for (let y = Math.max(0, o.r1 - 1); y <= Math.min(u.r2, o.r2 + 1); y++) if (full(y, x)) return true; return false; }; while (row(o.r2 + 1)) { o.r2++; more = true; } while (row(o.r1 - 1)) { o.r1--; more = true; } if (col(o.c2 + 1)) { o.c2++; more = true; } if (col(o.c1 - 1)) { o.c1--; more = true; } }
  return o;
}
/** Is the first row a heading? Text over numbers or dates, or a row that looks different. */
export function hasHeading(b: Book, s: Sheet, on: Rect, calc: Calc): boolean {
  if (on.r2 <= on.r1) return false; const st = calc.states.get(s.id)!; let head = 0, body = 0, look = 0, n = 0;
  for (let c = on.c1; c <= on.c2; c++) { const a = calc.at(st, on.r1, c), z = calc.at(st, on.r1 + 1, c); if (a === null) continue; n++; if (typeof a !== 'string') return false; head++; if (z !== null && typeof z !== 'string') body++; const p = b.styles[styleNo(s, on.r1, c)], q = b.styles[styleNo(s, on.r1 + 1, c)]; if ((p?.b && !q?.b) || (p?.fill && p.fill !== q?.fill)) look++; }
  return n > 0 && head === n && (body > 0 || look > 0);
}

// ---- filter
export const OPS: { value: string; label: string; n: number }[] = [{ value: 'has', label: 'contains', n: 1 }, { value: 'hasnt', label: 'does not contain', n: 1 }, { value: 'starts', label: 'starts with', n: 1 }, { value: 'ends', label: 'ends with', n: 1 }, { value: '=', label: 'is equal to', n: 1 }, { value: '<>', label: 'is not equal to', n: 1 }, { value: '>', label: 'is more than', n: 1 }, { value: '>=', label: 'is at least', n: 1 }, { value: '<', label: 'is less than', n: 1 }, { value: '<=', label: 'is at most', n: 1 }, { value: 'between', label: 'is between', n: 2 }, { value: 'outside', label: 'is not between', n: 2 }, { value: 'empty', label: 'is empty', n: 0 }, { value: 'full', label: 'is not empty', n: 0 }];
export function test(op: string, v: Scalar, a: Scalar, b: Scalar, text: string): boolean {
  const t = text.toLowerCase(), w = toText(a).toLowerCase(); const typed = (x: Scalar) => (typeof x === 'string' ? (parseTyped(x).v as Scalar) : x); const p = typed(a), q = typed(b);
  const num = typeof v === typeof p && v !== null && !isErr(v);
  switch (op) { case 'has': return t.includes(w); case 'hasnt': return !t.includes(w); case 'starts': return t.startsWith(w); case 'ends': return t.endsWith(w); case '=': return num ? cmp(v, p) === 0 : t === w; case '<>': return num ? cmp(v, p) !== 0 : t !== w; case '>': return num && cmp(v, p) > 0; case '>=': return num && cmp(v, p) >= 0; case '<': return num && cmp(v, p) < 0; case '<=': return num && cmp(v, p) <= 0; case 'between': return num && cmp(v, cmp(p, q) < 0 ? p : q) >= 0 && cmp(v, cmp(p, q) < 0 ? q : p) <= 0; case 'outside': return num && !(cmp(v, cmp(p, q) < 0 ? p : q) >= 0 && cmp(v, cmp(p, q) < 0 ? q : p) <= 0); case 'empty': return v === null || v === ''; case 'full': return v !== null && v !== ''; } return true;
}
export function filterRows(b: Book, s: Sheet, calc: Calc, on: Rect, cols: Record<number, FilterCol>, skip = -1): number[] {
  const st = calc.states.get(s.id)!; const l = Object.entries(cols).filter(([k]) => +k !== skip).map(([k, f]) => ({ c: on.c1 + +k, f, only: f.only && new Set(f.only) })); const hide: number[] = [];
  for (let r = on.r1 + 1; r <= on.r2; r++) for (const { c, f, only } of l) { const v = calc.at(st, r, c), t = show(v, b.styles[styleNo(s, r, c)]?.nf).text; if ((only && !only.has(t)) || (f.op && !test(f.op, v, f.a ?? '', f.b ?? '', t))) { hide.push(r); break; } } return hide;
}

// ---- rules for looks
export interface Look { style?: Style; scale?: string; bar?: { part: number; from: number; colour: string } }
const mix = (a: string, b: string, t: number) => { const h = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)); const p = h(a), q = h(b); return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
export class Rules {
  private at = -1; private info = new Map<CondRule, any>(); constructor(private calc: Calc) {}
  look(b: Book, s: Sheet, r: number, c: number): Look | null { let out = null as Look | null; if (this.at !== this.calc.version) { this.at = this.calc.version; this.info.clear(); } for (const q of s.cond) if (inRect(q.on, r, c)) { const l = this.one(b, s, q, r, c); if (l) out = { ...l, ...out, style: { ...l.style, ...out?.style } }; } return out; }
  private stats(s: Sheet, q: CondRule) { let i = this.info.get(q); if (i) return i; const nums: number[] = [], seen = new Map<string, number>(); const st = this.calc.states.get(s.id)!; const u = this.calc.extent(st); for (let r = q.on.r1; r <= Math.min(q.on.r2, u.r2); r++) for (let c = q.on.c1; c <= Math.min(q.on.c2, u.c2); c++) { const v = this.calc.at(st, r, c); if (typeof v === 'number') nums.push(v); if (v !== null && v !== '') { const k = toText(v).toLowerCase(); seen.set(k, (seen.get(k) ?? 0) + 1); } } nums.sort((a, z) => a - z); i = { nums, seen, min: nums[0], max: nums[nums.length - 1], mean: nums.reduce((a, z) => a + z, 0) / (nums.length || 1) }; this.info.set(q, i); return i; }
  private val(s: Sheet, q: CondRule, t: string | undefined, r: number, c: number): Scalar { if (t?.[0] !== '=') return t ?? ''; const v = evalAt(this.calc, moveRefs(t, r - q.on.r1, c - q.on.c1), s.id, r, c); return v instanceof Matrix ? v.data[0] : v; }
  private one(b: Book, s: Sheet, q: CondRule, r: number, c: number): Look | null {
    const v = this.calc.value(s.id, r, c); const yes = { style: q.style };
    switch (q.kind) {
      case 'cell': case 'text': case 'empty': return (q.op !== 'empty' && q.op !== '<>' && q.op !== 'hasnt' && (v === null || v === '')) || isErr(v) ? null : test(q.op ?? '=', v, this.val(s, q, q.a, r, c), this.val(s, q, q.b, r, c), show(v, b.styles[styleNo(s, r, c)]?.nf).text) ? yes : null;
      case 'date': { if (typeof v !== 'number') return null; const n = new Date(), t = serial(n.getFullYear(), n.getMonth() + 1, n.getDate()), d = Math.floor(v); return (q.op === 'today' ? d === t : q.op === 'past' ? d < t : q.op === 'future' ? d > t : q.op === 'week' ? d >= t && d < t + 7 : false) ? yes : null; }
      case 'top': { if (typeof v !== 'number') return null; const { nums } = this.stats(s, q); const pct = q.b === '%', n = Math.max(1, pct ? Math.floor((nums.length * Number(q.a || 10)) / 100) : Number(q.a || 10)); return (q.op === 'bottom' ? v <= nums[Math.min(n, nums.length) - 1] : v >= nums[Math.max(0, nums.length - n)]) ? yes : null; }
      case 'average': { if (typeof v !== 'number') return null; const { mean } = this.stats(s, q); return (q.op === 'below' ? v < mean : v > mean) ? yes : null; }
      case 'dup': { if (v === null || v === '') return null; const n = this.stats(s, q).seen.get(toText(v).toLowerCase()) ?? 0; return (q.op === 'once' ? n === 1 : n > 1) ? yes : null; }
      case 'formula': { const x = this.val(s, q, q.a, r, c); return x && !isErr(x) && x !== '' ? yes : null; }
      case 'scale': { if (typeof v !== 'number') return null; const { min, max } = this.stats(s, q); const k = q.colours ?? ['#F3B7B0', '#FBF3CF', '#B5DDC2']; const t = max === min ? 0.5 : (v - min) / (max - min); return { scale: k.length === 2 ? mix(k[0], k[1], t) : t < 0.5 ? mix(k[0], k[1], t * 2) : mix(k[1], k[2], t * 2 - 1) }; }
      case 'bar': { if (typeof v !== 'number') return null; const i = this.stats(s, q); const lo = Math.min(0, i.min), hi = Math.max(0, i.max); if (hi === lo) return null; const z = -lo / (hi - lo), p = (v - lo) / (hi - lo); return { bar: { from: Math.min(z, p), part: Math.abs(p - z), colour: v < 0 ? '#E39A90' : q.colours?.[0] ?? '#A9BFE8' } }; }
    }
  }
}
export function options(calc: Calc, s: Sheet, q: ValidRule): string[] {
  if (q.kind !== 'list') return []; if (q.from) { const v = evalAt(calc, '=' + q.from, s.id, q.on.r1, q.on.c1); const l = v instanceof Matrix ? v.data : [v]; const nf = parseRect(q.from.replace(/^.*!/, '')); const o: string[] = []; l.forEach((x) => { if (x !== null && x !== '' && !isErr(x)) { const t = typeof x === 'number' && nf ? show(x, calc.book!.styles[styleNo(s, nf.r1, nf.c1)]?.nf).text : toText(x); if (!o.includes(t)) o.push(t); } }); return o; } return (q.a ?? '').split('\n').map((x) => x.trim()).filter(Boolean);
}
/** Null when the value is allowed, otherwise what is allowed. */
export function refuse(calc: Calc, s: Sheet, q: ValidRule, v: Scalar, r: number, c: number): string | null {
  if (v === null || v === '') return null; const get = (t?: string): number => { if (!t) return NaN; const x = t[0] === '=' ? evalAt(calc, moveRefs(t, r - q.on.r1, c - q.on.c1), s.id, r, c) : parseTyped(t).v; return typeof x === 'number' ? x : NaN; };
  const range = (n: number, what: string) => { const a = get(q.a), b = get(q.b); if (q.op === 'any' || !q.op) return null; return test(q.op, n, a, b, String(n)) ? null : `Only ${what} that ${OPS.find((o) => o.value === q.op)?.label.replace(/^is/, 'are') ?? ''} ${q.a}${q.op === 'between' || q.op === 'outside' ? ` and ${q.b}` : ''}`; };
  switch (q.kind) {
    case 'list': { const o = options(calc, s, q); return o.some((x) => x.toLowerCase() === toText(v).toLowerCase() || (typeof v === 'number' && plainNumber(x) === v)) || typeof v === 'number' && o.some((x) => parseTyped(x).v === v) ? null : `Only one of: ${o.slice(0, 8).join(', ')}${o.length > 8 ? '...' : ''}`; }
    case 'number': return typeof v !== 'number' ? 'Only numbers' : range(v, 'numbers'); case 'whole': return typeof v !== 'number' || !Number.isInteger(v) ? 'Only whole numbers' : range(v, 'whole numbers'); case 'date': return typeof v !== 'number' || v < 1 ? 'Only dates' : range(v, 'dates'); case 'length': return range([...toText(v)].length, 'texts with a length');
    case 'check': return typeof v === 'boolean' ? null : 'Only TRUE or FALSE'; case 'formula': { const x = evalAt(calc, moveRefs(q.a ?? '', r - q.on.r1, c - q.on.c1), s.id, r, c); return x && !isErr(x) ? null : 'The value does not meet the condition of this cell'; }
  }
}

// ---- find
export interface Find { text: string; caps?: boolean; whole?: boolean; formulas?: boolean }
export function finder(q: Find): (t: string) => boolean { const w = q.caps ? q.text : q.text.toLowerCase(); return (t) => { const x = q.caps ? t : t.toLowerCase(); return q.whole ? x === w : x.includes(w); }; }

// ---- CSV
export const decode = (bytes: Uint8Array): string => { if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes); try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\ufeff/, ''); } catch { return new TextDecoder('windows-1252').decode(bytes); } };
export function readCsv(text: string, sep?: string): string[][] {
  if (!sep) { const m = /^sep=(.)\r?\n/i.exec(text); if (m) { sep = m[1]; text = text.slice(m[0].length); } else { const head = text.slice(0, 20000).replace(/"(?:[^"]|"")*"/g, 'x').split(/\r?\n/).slice(0, 20).filter(Boolean); let best = -1; for (const s of ['\t', ';', ',', '|']) { const n = head.map((l) => l.split(s).length - 1); const min = Math.min(...n), max = Math.max(...n); const score = min > 0 ? min * 10 - (max - min) + 5 : max > 0 ? 1 : 0; if (score > best && score > 0) { best = score; sep = s; } } sep ??= ','; } }
  const rows: string[][] = []; let row: string[] = [], i = 0; const n = text.length;
  while (i <= n) { let v = ''; if (text[i] === '"') { let j = i + 1; for (;;) { const e = text.indexOf('"', j); if (e < 0) { v += text.slice(j); i = n; break; } if (text[e + 1] === '"') { v += text.slice(j, e + 1); j = e + 2; } else { v += text.slice(j, e); i = e + 1; break; } } while (i < n && text[i] !== sep && text[i] !== '\n' && text[i] !== '\r') v += text[i++]; } else { let j = i; while (j < n) { const c = text[j]; if (c === sep || c === '\n' || c === '\r') break; j++; } v = text.slice(i, j); i = j; } row.push(v); if (text[i] === sep) { i++; continue; } if (text[i] === '\r') i++; if (text[i] === '\n') i++; rows.push(row); row = []; if (i >= n) break; }
  return rows;
}
export function csvBook(text: string, name: string, loc: Locale): Book {
  const rows = readCsv(text); let commas = 0, points = 0; for (const r of rows.slice(0, 200)) for (const v of r) { if (/^-?\d{1,3}(\.\d{3})*,\d+$|^-?\d+,\d+$/.test(v.trim())) commas++; else if (/^-?\d+\.\d+$/.test(v.trim())) points++; } const german = commas > points;
  const b = newBook(); const st = new Styles(b); const s = newSheet(name.slice(0, 40) || 'Sheet 1', {}); const d = new Draft(s); let cols = 0;
  rows.forEach((r, y) => { cols = Math.max(cols, r.length); r.forEach((t, x) => { if (t === '') return; const k = t.trim(); if (/^[+-]?0\d/.test(k) || (/^\+?\d{16,}$/.test(k))) { d.set(y, x, { v: t }); return; } const g = german && /^-?[\d.]+(,\d+)?$/.test(k) && !/^\d{1,2}\.\d{1,2}\.\d{2,4}$/.test(k) ? Number(k.replace(/\./g, '').replace(',', '.')) : NaN; const p = Number.isNaN(g) ? parseTyped(t, loc) : { v: g }; const nf = 'nf' in p ? p.nf : undefined; d.set(y, x, { v: p.v, ...(nf ? { s: st.no({ nf }) } : {}) }); }); });
  const widths: Record<number, number> = {}; for (let c = 0; c < Math.min(cols, 60); c++) { let m = 0; for (let r = 0; r < Math.min(rows.length, 200); r++) m = Math.max(m, (rows[r][c] ?? '').length); if (m > 11) widths[c] = Math.min(320, 24 + m * 7.2) | 0; else if (m < 5) widths[c] = 72; }
  d.put({ rows: Math.max(1000, rows.length + 200), cols: Math.max(26, cols), colW: widths }); return { ...b, sheets: [d.done()], styles: st.list };
}
export function toCsv(b: Book, s: Sheet, calc: Calc, sep = ',', on?: Rect): string {
  const st = calc.states.get(s.id)!, u = on ?? calc.extent(st); const o: string[] = []; const hide = new Set(on ? s.filter?.hide ?? [] : []);
  for (let r = u.r1; r <= u.r2; r++) { if (hide.has(r)) continue; const l: string[] = []; for (let c = u.c1; c <= u.c2; c++) { const v = calc.at(st, r, c); const nf = b.styles[styleNo(s, r, c)]?.nf; const t = typeof v === 'number' && !isDateFormat(nf) ? (sep === '\t' && on ? show(v, nf).text : String(tidy(v))) : typeof v === 'number' && nf && !on ? show(v, /h/.test(nf) ? nf : 'yyyy-mm-dd').text : show(v, nf).text; l.push(t.includes(sep) || /["\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t); } o.push(l.join(sep)); }
  return o.join('\r\n') + (on ? '' : '\r\n');
}
export { matcher };

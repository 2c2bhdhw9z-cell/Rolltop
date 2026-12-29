// The workbook as a value that never changes in place. An edit makes a new one that shares all untouched parts,
// so undo is "take the old one", and the calculation finds what changed by comparing.
import { MAX_COLS, MAX_ROWS, rect, type Rect } from './core';
import { followMove, killSheetIn, moveRefs, nameSheet, renameNameIn, renameSheetIn, shiftRefs, shiftSpan } from './parse';

export type Raw = number | string | boolean;
export interface Note { t: string; by?: string; at?: number }
export interface Cell { v?: Raw; f?: string; s?: number; n?: Note }
export interface Line { w: 1 | 2 | 3; c?: string; d?: 'dash' | 'dot' | 'double' }
export interface Style {
  b?: 1; i?: 1; u?: 1; st?: 1; font?: 'slab' | 'mono'; size?: number; color?: string; fill?: string; h?: 'l' | 'c' | 'r'; v?: 't' | 'm' | 'b'; wrap?: 1; ind?: number; nf?: string;
  bt?: Line; bb?: Line; bl?: Line; br?: Line;
}
export type Row = (Cell | undefined)[];
export type Chunk = (Row | undefined)[];
export const CH = 128;
export type ChartKind = 'bar' | 'column' | 'line' | 'area' | 'pie' | 'scatter';
export interface Chart { id: string; kind: ChartKind; range: string; x: number; y: number; w: number; h: number; title?: string; stacked?: boolean; smooth?: boolean; legend?: boolean; byRow?: boolean; head?: boolean; labels?: boolean; values?: boolean; zero?: boolean; xTitle?: string; yTitle?: string; colours?: string[] }
export interface CondRule { id: string; on: Rect; kind: 'cell' | 'text' | 'top' | 'dup' | 'empty' | 'formula' | 'scale' | 'bar' | 'average' | 'date'; op?: string; a?: string; b?: string; style?: Style; colours?: string[] }
export interface ValidRule { id: string; on: Rect; kind: 'list' | 'number' | 'whole' | 'date' | 'length' | 'check' | 'formula'; op?: string; a?: string; b?: string; from?: string; strict?: boolean; help?: string }
export interface FilterCol { only?: string[]; op?: string; a?: string; b?: string }
export interface Filter { on: Rect; cols: Record<number, FilterCol>; hide: number[] }
export interface Sheet {
  id: string; name: string; rows: number; cols: number; cells: (Chunk | undefined)[]; colW: Record<number, number>; rowH: Record<number, number>; hideC: Record<number, 1>; hideR: Record<number, 1>;
  colS: Record<number, number>; rowS: Record<number, number>; fr: number; fc: number; merges: Rect[]; charts: Chart[]; cond: CondRule[]; valid: ValidRule[]; filter?: Filter; tone?: string; hidden?: boolean; noGrid?: boolean;
}
export interface Name { name: string; to: string; note?: string }
export interface Book { sheets: Sheet[]; styles: Style[]; names: Name[] }

let serialNo = 0;
export const uid = () => Date.now().toString(36).slice(-5) + (serialNo++ % 1296).toString(36).padStart(2, '0') + Math.floor(Math.random() * 1296).toString(36);
export const newSheet = (name: string, more: Partial<Sheet> = {}): Sheet => ({ id: uid(), name, rows: 1000, cols: 26, cells: [], colW: {}, rowH: {}, hideC: {}, hideR: {}, colS: {}, rowS: {}, fr: 0, fc: 0, merges: [], charts: [], cond: [], valid: [], ...more });
export const newBook = (): Book => ({ sheets: [newSheet('Sheet 1')], styles: [{}], names: [] });
export const rowOf = (s: Sheet, r: number): Row | undefined => s.cells[(r / CH) | 0]?.[r % CH];
export const cellAt = (s: Sheet, r: number, c: number): Cell | undefined => s.cells[(r / CH) | 0]?.[r % CH]?.[c];
export const eachCell = (s: Sheet, f: (r: number, c: number, cell: Cell) => void, on?: Rect) => {
  const r2 = Math.min(on ? on.r2 : Infinity, s.cells.length * CH - 1);
  for (let r = on?.r1 ?? 0; r <= r2; r++) { const ch = s.cells[(r / CH) | 0]; if (!ch) { r += CH - (r % CH) - 1; continue; } const row = ch[r % CH]; if (!row) continue; const c2 = Math.min(on ? on.c2 : Infinity, row.length - 1); for (let c = on?.c1 ?? 0; c <= c2; c++) { const x = row[c]; if (x) f(r, c, x); } }
};
const has = (x: Cell | undefined) => !!x && (x.v !== undefined || x.f !== undefined);
export const isFull = has;
/** The last row and column with content (not only a look), -1 when empty. */
const usedChunk = new WeakMap<Chunk, [number, number]>(); const usedMemo = new WeakMap<Sheet['cells'], Rect>();
export function used(s: Sheet): Rect {
  let u = usedMemo.get(s.cells); if (u) return u; let r2 = -1, c2 = -1;
  s.cells.forEach((ch, i) => { if (!ch) return; let e = usedChunk.get(ch); if (!e) { e = [-1, -1]; for (let j = 0; j < ch.length; j++) { const row = ch[j]; if (!row) continue; for (let c = row.length - 1; c >= 0; c--) if (has(row[c]) || row[c]?.n) { e[0] = j; if (c > e[1]) e[1] = c; break; } } usedChunk.set(ch, e); } if (e[0] >= 0) { r2 = i * CH + e[0]; c2 = Math.max(c2, e[1]); } });
  u = { r1: 0, c1: 0, r2, c2 }; usedMemo.set(s.cells, u); return u;
}
export const findSheet = (b: Book, name: string) => b.sheets.find((s) => s.name.toLowerCase() === name.toLowerCase());
export const styleNo = (s: Sheet, r: number, c: number) => cellAt(s, r, c)?.s ?? s.rowS[r] ?? s.colS[c] ?? 0;
export const mergeAt = (s: Sheet, r: number, c: number) => { for (const m of s.merges) if (r >= m.r1 && r <= m.r2 && c >= m.c1 && c <= m.c2) return m; return null; };
/** The rectangle grown until no merged cell is cut. */
export function wholeMerges(s: Sheet, b: Rect): Rect { let o = b; for (let again = s.merges.length > 0; again;) { again = false; for (const m of s.merges) if (m.r1 <= o.r2 && o.r1 <= m.r2 && m.c1 <= o.c2 && o.c1 <= m.c2 && (m.r1 < o.r1 || m.r2 > o.r2 || m.c1 < o.c1 || m.c2 > o.c2)) { o = { r1: Math.min(o.r1, m.r1), c1: Math.min(o.c1, m.c1), r2: Math.max(o.r2, m.r2), c2: Math.max(o.c2, m.c2) }; again = true; } } return o; }

/** Collects changes to one sheet. Copies a row only the first time it is touched. */
export class Draft {
  cells: (Chunk | undefined)[]; private chunks = new Set<number>(); private rows = new Set<number>(); private patch: Partial<Sheet> = {};
  constructor(public base: Sheet) { this.cells = base.cells.slice(); }
  get(r: number, c: number) { return this.cells[(r / CH) | 0]?.[r % CH]?.[c]; }
  set(r: number, c: number, cell: Cell | undefined) {
    const k = (r / CH) | 0;
    if (!this.chunks.has(k)) { while (this.cells.length <= k) this.cells.push(undefined); this.cells[k] = this.cells[k]?.slice() ?? []; this.chunks.add(k); }
    const ch = this.cells[k]!; const j = r % CH;
    if (!this.rows.has(r)) { while (ch.length <= j) ch.push(undefined); ch[j] = ch[j]?.slice() ?? []; this.rows.add(r); }
    const row = ch[j]!; if (cell && cell.v === undefined && cell.f === undefined && cell.s === undefined && !cell.n) cell = undefined;
    if (cell) { while (row.length < c) row.push(undefined); row[c] = cell; } else if (c < row.length) { row[c] = undefined; while (row.length && !row[row.length - 1]) row.pop(); }
  }
  put(p: Partial<Sheet>) { Object.assign(this.patch, p); return this; }
  now<K extends keyof Sheet>(k: K): Sheet[K] { return k in this.patch ? (this.patch as Sheet)[k] : this.base[k]; }
  done(): Sheet { return { ...this.base, ...this.patch, cells: this.cells }; }
}
export const withSheet = (b: Book, id: string, f: (d: Draft) => void): Book => ({ ...b, sheets: b.sheets.map((s) => { if (s.id !== id) return s; const d = new Draft(s); f(d); return d.done(); }) });
export const patchSheet = (b: Book, id: string, p: Partial<Sheet>): Book => ({ ...b, sheets: b.sheets.map((s) => (s.id === id ? { ...s, ...p } : s)) });

// ---- looks
const styleKeys = new WeakMap<Style[], Map<string, number>>();
const styleKey = (s: Style) => JSON.stringify(Object.entries(s).filter(([, v]) => v !== undefined && v !== null && v !== false && v !== '').sort(([a], [b]) => (a < b ? -1 : 1)));
/** Gives a look its number, and adds it to the list when it is new. Call it on a book you are about to replace. */
export class Styles {
  list: Style[]; private keys: Map<string, number>; changed = false;
  constructor(b: Book) { this.list = b.styles; let k = styleKeys.get(b.styles); if (!k) { k = new Map(); b.styles.forEach((s, i) => { const x = styleKey(s); if (!k!.has(x)) k!.set(x, i); }); styleKeys.set(b.styles, k); } this.keys = k; }
  no(s: Style): number {
    const clean: any = {}; for (const [k, v] of Object.entries(s)) if (v !== undefined && v !== null && v !== false && v !== '') clean[k] = v;
    const key = styleKey(clean); let n = this.keys.get(key); if (n !== undefined && n < this.list.length) return n;
    if (!this.changed) { this.list = this.list.slice(); this.keys = new Map(this.keys); this.changed = true; styleKeys.set(this.list, this.keys); }
    n = this.list.push(clean) - 1; this.keys.set(key, n); return n;
  }
  with(n: number, p: Partial<Style>): number { return this.no({ ...this.list[n], ...p }); }
}
export function restyle(b: Book, id: string, on: Rect, f: (s: Style, r: number, c: number) => Partial<Style>): Book {
  const st = new Styles(b); const sheet = b.sheets.find((s) => s.id === id)!; const memo = new Map<string, number>();
  const next = (n: number, r: number, c: number, key: string) => { const k = `${n}|${key}`; let v = memo.get(k); if (v === undefined) memo.set(k, (v = st.with(n, f(st.list[n] || {}, r, c)))); return v; };
  const edge = (r: number, c: number) => `${r === on.r1 ? 't' : ''}${r === on.r2 ? 'b' : ''}${c === on.c1 ? 'l' : ''}${c === on.c2 ? 'r' : ''}`;
  const cols = on.r1 === 0 && on.r2 >= sheet.rows - 1, rows = !cols && on.c1 === 0 && on.c2 >= sheet.cols - 1;
  const out = withSheet(b, id, (d) => {
    if (cols) { const colS = { ...sheet.colS }; for (let c = on.c1; c <= Math.min(on.c2, sheet.cols - 1); c++) colS[c] = next(colS[c] ?? 0, 1, c, edge(1, c)); d.put({ colS }); eachCell(sheet, (r, c, x) => { d.set(r, c, { ...x, s: next(x.s ?? sheet.rowS[r] ?? sheet.colS[c] ?? 0, r, c, edge(r, c)) }); }, on); for (const r of Object.keys(sheet.rowS).map(Number)) for (let c = on.c1; c <= on.c2 && c < sheet.cols; c++) if (!cellAt(sheet, r, c)) d.set(r, c, { s: next(sheet.rowS[r], r, c, edge(r, c)) }); return; }
    if (rows) { const rowS = { ...sheet.rowS }; for (let r = on.r1; r <= Math.min(on.r2, sheet.rows - 1); r++) rowS[r] = next(rowS[r] ?? 0, r, 1, edge(r, 1)); d.put({ rowS }); eachCell(sheet, (r, c, x) => { d.set(r, c, { ...x, s: next(x.s ?? sheet.rowS[r] ?? sheet.colS[c] ?? 0, r, c, edge(r, c)) }); }, on); for (const c of Object.keys(sheet.colS).map(Number)) for (let r = on.r1; r <= on.r2 && r < sheet.rows; r++) if (!cellAt(sheet, r, c)) d.set(r, c, { s: next(sheet.rowS[r] ?? sheet.colS[c], r, c, edge(r, c)) }); return; }
    for (let r = on.r1; r <= on.r2; r++) for (let c = on.c1; c <= on.c2; c++) { const x = d.get(r, c); const n = next(x?.s ?? sheet.rowS[r] ?? sheet.colS[c] ?? 0, r, c, edge(r, c)); if (x || n) d.set(r, c, { ...x, s: n }); }
  });
  return st.changed ? { ...out, styles: st.list } : out;
}

// ---- rows and columns that come and go
const shiftMap = <T,>(m: Record<number, T>, at: number, n: number): Record<number, T> => { const o: Record<number, T> = {}; for (const k of Object.keys(m)) { const i = +k; if (i < at) o[i] = m[i]; else if (n > 0) o[i + n] = m[i]; else if (i >= at - n) o[i + n] = m[i]; } return o; };
const shiftRect = (b: Rect, axis: 'r' | 'c', at: number, n: number): Rect | null => { const s = axis === 'r' ? shiftSpan(b.r1, b.r2, at, n, MAX_ROWS) : shiftSpan(b.c1, b.c2, at, n, MAX_COLS); return s && (axis === 'r' ? { ...b, r1: s[0], r2: s[1] } : { ...b, c1: s[0], c2: s[1] }); };
const withRects = <T extends { on: Rect }>(l: T[], axis: 'r' | 'c', at: number, n: number): T[] => l.flatMap((x) => { const on = shiftRect(x.on, axis, at, n); return on ? [{ ...x, on }] : []; });
export const fromRows = (rows: (Row | undefined)[]): (Chunk | undefined)[] => { const o: (Chunk | undefined)[] = []; for (let i = 0; i < rows.length; i += CH) { const c = rows.slice(i, i + CH); o.push(c.some(Boolean) ? c : undefined); } return o; };
export const toRows = (s: Sheet): (Row | undefined)[] => { const o: (Row | undefined)[] = []; s.cells.forEach((c, i) => { for (let j = 0; j < CH; j++) o[i * CH + j] = c?.[j]; }); while (o.length && !o[o.length - 1]) o.pop(); return o; };
/** Changes every formula of the book, also those in rules, names and charts. */
export function mapFormulas(b: Book, f: (src: string, sheet: string) => string): Book {
  return {
    ...b, names: b.names.map((n) => ({ ...n, to: f(n.to, '') })),
    sheets: b.sheets.map((s) => {
      let d: Draft | null = null; eachCell(s, (r, c, x) => { if (x.f === undefined) return; const n = f(x.f, s.name); if (n !== x.f) (d ||= new Draft(s)).set(r, c, { ...x, f: n }); });
      const t = d ? (d as Draft).done() : s; const rule = (x: any) => { const a = x.a?.[0] === '=' ? f(x.a, s.name) : x.a, bb = x.b?.[0] === '=' ? f(x.b, s.name) : x.b, from = x.from ? f('=' + x.from, s.name).slice(1) : x.from; return a === x.a && bb === x.b && from === x.from ? x : { ...x, a, b: bb, from }; };
      return { ...t, cond: t.cond.map(rule), valid: t.valid.map(rule), charts: t.charts.map((c) => { const range = f('=' + c.range, s.name).slice(1); return range === c.range ? c : { ...c, range }; }) };
    }),
  };
}
/** `n` > 0 puts rows or columns in before `at`, `n` < 0 takes them out from `at` on. */
export function shift(b: Book, id: string, axis: 'r' | 'c', at: number, n: number): Book {
  const s = b.sheets.find((x) => x.id === id)!; if (n < 0) n = -Math.min(-n, (axis === 'r' ? s.rows : s.cols) - at); if (!n) return b; const row = axis === 'r';
  const o = mapFormulas(b, (src, own) => shiftRefs(src, own, s.name, axis, at, n)); const t = o.sheets.find((x) => x.id === id)!;
  let rows = toRows(t);
  if (row) { if (n > 0) { if (at < rows.length) { const above = rows[at - 1], add: (Row | undefined)[] = []; for (let i = 0; i < n; i++) add.push(looksOf(above, rows[at])); rows = [...rows.slice(0, at), ...add, ...rows.slice(at)]; } } else rows.splice(at, -n); }
  else rows = rows.map((w) => { if (!w || w.length <= at) return w; const x = w.slice(); if (n > 0) { const like = at > 0 && x[at - 1]?.s !== undefined && x[at - 1]?.s === x[at]?.s ? { s: x[at]!.s } : undefined; x.splice(at, 0, ...new Array(n).fill(like)); } else x.splice(at, -n); while (x.length && !x[x.length - 1]) x.pop(); return x.length ? x : undefined; });
  const frozen = row ? t.fr : t.fc, fz = n > 0 ? (at < frozen ? frozen + n : frozen) : Math.max(0, frozen - Math.max(0, Math.min(frozen, at - n) - at));
  const next: Sheet = {
    ...t, cells: fromRows(rows), ...(row ? { rows: Math.min(MAX_ROWS, Math.max(1, t.rows + n)), rowH: shiftMap(t.rowH, at, n), hideR: shiftMap(t.hideR, at, n), rowS: shiftMap(t.rowS, at, n), fr: fz } : { cols: Math.min(MAX_COLS, Math.max(1, t.cols + n)), colW: shiftMap(t.colW, at, n), hideC: shiftMap(t.hideC, at, n), colS: shiftMap(t.colS, at, n), fc: fz }),
    merges: t.merges.flatMap((m) => { const x = shiftRect(m, axis, at, n); return x && (x.r1 !== x.r2 || x.c1 !== x.c2) ? [x] : []; }), cond: withRects(t.cond, axis, at, n), valid: withRects(t.valid, axis, at, n),
  };
  if (t.filter) {
    const on = shiftRect(t.filter.on, axis, at, n); if (!on) delete next.filter;
    else if (row) next.filter = { ...t.filter, on, hide: t.filter.hide.flatMap((r) => (r < at ? [r] : n > 0 ? [r + n] : r >= at - n ? [r + n] : [])) };
    else { const cols: Record<number, FilterCol> = {}; for (const k of Object.keys(t.filter.cols)) { const c = t.filter.on.c1 + +k, x = shiftSpan(c, c, at, n, MAX_COLS); if (x) cols[x[0] - on.c1] = t.filter.cols[+k]; } next.filter = { ...t.filter, on, cols }; }
  }
  return { ...o, sheets: o.sheets.map((x) => (x.id === id ? next : x)) };
}
const looksOf = (a: Row | undefined, b: Row | undefined): Row | undefined => { if (!a || !b) return undefined; const o: Row = []; let any = false; for (let c = 0; c < Math.min(a.length, b.length); c++) { const s = a[c]?.s; if (s !== undefined && s === b[c]?.s) { o[c] = { s }; any = true; } else o[c] = undefined; } if (!any) return undefined; while (o.length && !o[o.length - 1]) o.pop(); return o; };

// ---- sheets
export const freeName = (b: Book, want: string, except?: string) => { const taken = new Set(b.sheets.filter((s) => s.id !== except).map((s) => s.name.toLowerCase())); if (!taken.has(want.toLowerCase())) return want; const base = want.replace(/\s\d+$/, ''); for (let i = 2; ; i++) if (!taken.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`; };
export const checkSheetName = (b: Book, name: string, except?: string): string | null => (!name.trim() ? 'A sheet needs a name.' : name.length > 60 ? 'That name is too long.' : /[[\]*?/\\:]/.test(name) ? 'A sheet name cannot have any of these: [ ] * ? / \\ :' : b.sheets.some((s) => s.id !== except && s.name.toLowerCase() === name.trim().toLowerCase()) ? 'There is already a sheet with this name.' : null);
export const renameSheet = (b: Book, id: string, name: string): Book => { const s = b.sheets.find((x) => x.id === id)!; const o = mapFormulas(b, (src) => renameSheetIn(src, s.name, name)); return { ...o, sheets: o.sheets.map((x) => (x.id === id ? { ...x, name } : x)) }; };
export const removeSheet = (b: Book, id: string): Book => { const s = b.sheets.find((x) => x.id === id)!; return mapFormulas({ ...b, sheets: b.sheets.filter((x) => x.id !== id) }, (src) => killSheetIn(src, s.name)); };
export const copySheet = (b: Book, id: string): { book: Book; id: string } => { const i = b.sheets.findIndex((x) => x.id === id); const s = b.sheets[i]; const n = { ...s, id: uid(), name: freeName(b, `${s.name.replace(/ copy( \d+)?$/, '')} copy`), charts: s.charts.map((c) => ({ ...c, id: uid() })) }; return { book: { ...b, sheets: [...b.sheets.slice(0, i + 1), n, ...b.sheets.slice(i + 1)] }, id: n.id }; };
export const moveSheet = (b: Book, id: string, to: number): Book => { const l = b.sheets.filter((s) => s.id !== id); l.splice(to, 0, b.sheets.find((s) => s.id === id)!); return { ...b, sheets: l }; };
export const renameName = (b: Book, from: string, to: string): Book => mapFormulas({ ...b, names: b.names.map((n) => (n.name === from ? { ...n, name: to } : n)) }, (src) => renameNameIn(src, from, to));

// ---- copying blocks of cells
export interface Block { sheet: string; sheetName: string; on: Rect; rows: number; cols: number; cells: (Cell | undefined)[][]; styles: Style[]; merges: Rect[]; cut?: boolean; values?: (Raw | undefined)[][]; rowList?: number[] }
export function takeBlock(b: Book, id: string, on: Rect, value: (r: number, c: number) => Raw | undefined, skip?: (r: number) => boolean): Block {
  const s = b.sheets.find((x) => x.id === id)!; const u = { ...on, r2: Math.min(on.r2, Math.max(s.rows - 1, 0)), c2: Math.min(on.c2, Math.max(s.cols - 1, 0)) }; const whole = on.r2 - on.r1 > 2000 || on.c2 - on.c1 > 200; if (whole) { const e = used(s); u.r2 = Math.max(u.r1, Math.min(u.r2, e.r2)); u.c2 = Math.max(u.c1, Math.min(u.c2, e.c2)); }
  const cells: (Cell | undefined)[][] = [], values: (Raw | undefined)[][] = [], rowList: number[] = [];
  for (let r = u.r1; r <= u.r2; r++) { if (skip?.(r)) continue; rowList.push(r); const a: (Cell | undefined)[] = [], v: (Raw | undefined)[] = []; for (let c = u.c1; c <= u.c2; c++) { const x = cellAt(s, r, c); const n = styleNo(s, r, c); a.push(x ? (x.s === undefined && n ? { ...x, s: n } : x) : n ? { s: n } : undefined); v.push(value(r, c)); } cells.push(a); values.push(v); }
  return { sheet: id, sheetName: s.name, on: u, rows: cells.length, cols: u.c2 - u.c1 + 1, cells, values, styles: b.styles, merges: s.merges.filter((m) => m.r1 >= u.r1 && m.r2 <= u.r2 && m.c1 >= u.c1 && m.c2 <= u.c2).map((m) => ({ r1: m.r1 - u.r1, r2: m.r2 - u.r1, c1: m.c1 - u.c1, c2: m.c2 - u.c1 })), rowList };
}
export type PasteWhat = 'all' | 'values' | 'looks' | 'formulas' | 'turned';
/** Puts a block at `r`,`c`; repeats it when the target is a multiple of its size. Returns the book and the place it took. */
export function putBlock(b: Book, id: string, to: Rect, k: Block, what: PasteWhat = 'all'): { book: Book; on: Rect } {
  if (what === 'turned') { const t = <T,>(m: T[][]) => Array.from({ length: k.cols }, (_, c) => Array.from({ length: k.rows }, (_, r) => m[r][c])); k = { ...k, rows: k.cols, cols: k.rows, cells: t(k.cells), values: k.values && t(k.values), merges: k.merges.map((m) => ({ r1: m.c1, r2: m.c2, c1: m.r1, c2: m.r2 })), rowList: undefined }; }
  const H = to.r2 - to.r1 + 1, W = to.c2 - to.c1 + 1; const nr = !k.cut && H % k.rows === 0 ? H / k.rows : 1, nc = !k.cut && W % k.cols === 0 ? W / k.cols : 1; const rows = nr * k.rows, cols = nc * k.cols;
  const on = rect(to.r1, to.c1, Math.min(MAX_ROWS - 1, to.r1 + rows - 1), Math.min(MAX_COLS - 1, to.c1 + cols - 1));
  const target = b.sheets.find((s) => s.id === id)!; let book = b; const cutHere = k.cut && b.sheets.some((s) => s.id === k.sheet);
  if (cutHere) {
    const dr = to.r1 - k.on.r1, dc = to.c1 - k.on.c1;
    book = withSheet(book, k.sheet, (d) => { for (let r = k.on.r1; r <= k.on.r2; r++) for (let c = k.on.c1; c <= k.on.c2; c++) if (d.get(r, c)) d.set(r, c, undefined); d.put({ merges: d.base.merges.filter((m) => !(m.r1 >= k.on.r1 && m.r2 <= k.on.r2 && m.c1 >= k.on.c1 && m.c2 <= k.on.c2)) }); });
    book = mapFormulas(book, (src, own) => followMove(src, own, k.sheetName, k.on, target.name, dr, dc));
  }
  const st = new Styles(book); const map = k.styles === b.styles ? null : k.styles.map((s) => -1);
  const sNo = (n?: number) => (n === undefined || !n ? undefined : !map ? n : map[n] >= 0 ? map[n] : (map[n] = st.no(k.styles[n] || {})));
  book = withSheet(book, id, (d) => {
    for (let r = on.r1; r <= on.r2; r++) for (let c = on.c1; c <= on.c2; c++) {
      const kr = (r - on.r1) % k.rows, kc = (c - on.c1) % k.cols; const from = k.cells[kr]?.[kc]; const old = d.get(r, c); const val = k.values?.[kr]?.[kc];
      const srcR = what === 'turned' ? k.on.r1 + kc : k.rowList?.[kr] ?? k.on.r1 + kr, srcC = k.on.c1 + (what === 'turned' ? kr : kc);
      if (what === 'looks') { d.set(r, c, { ...old, s: sNo(from?.s) ?? 0 }); continue; }
      const f = from?.f === undefined ? undefined : k.cut ? followMove(k.sheet !== id ? nameSheet(from.f, k.sheetName) : from.f, target.name, k.sheetName, k.on, target.name, to.r1 - k.on.r1, to.c1 - k.on.c1) : moveRefs(from.f, r - srcR, c - srcC);
      if (what === 'values') d.set(r, c, { ...old, v: from?.f !== undefined ? val : from?.v, f: undefined });
      else if (what === 'formulas') d.set(r, c, { ...old, v: from?.f === undefined ? from?.v : undefined, f });
      else d.set(r, c, from ? { v: from.f === undefined ? from.v : undefined, f, s: sNo(from.s) ?? (target.colS[c] || target.rowS[r] ? 0 : undefined), n: from.n } : undefined);
    }
    const grow: Partial<Sheet> = {}; if (on.r2 >= d.base.rows) grow.rows = on.r2 + 1; if (on.c2 >= d.base.cols) grow.cols = on.c2 + 1; d.put(grow);
    if (what === 'all' || what === 'turned') { const add: Rect[] = []; for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) for (const m of k.merges) add.push({ r1: on.r1 + i * k.rows + m.r1, r2: on.r1 + i * k.rows + m.r2, c1: on.c1 + j * k.cols + m.c1, c2: on.c1 + j * k.cols + m.c2 }); const kept = d.base.merges.filter((m) => m.r1 > on.r2 || m.r2 < on.r1 || m.c1 > on.c2 || m.c2 < on.c1); if (add.length || kept.length !== d.base.merges.length) d.put({ merges: [...(cutHere && k.sheet === id ? kept.filter((m) => !(m.r1 >= k.on.r1 && m.r2 <= k.on.r2 && m.c1 >= k.on.c1 && m.c2 <= k.on.c2)) : kept), ...add] }); }
  });
  return { book: st.changed ? { ...book, styles: st.list } : book, on };
}

// ---- file
interface FileCell { v?: Raw; f?: string; s?: number; n?: Note }
type Packed = Raw | null | FileCell;
const packCell = (x: Cell | undefined): Packed => (!x ? null : x.f === undefined && x.s === undefined && !x.n && x.v !== undefined ? x.v : { ...(x.v !== undefined && x.f === undefined ? { v: x.v } : {}), ...(x.f !== undefined ? { f: x.f } : {}), ...(x.s !== undefined ? { s: x.s } : {}), ...(x.n ? { n: x.n } : {}) });
const chunkText = new WeakMap<Chunk, { i: number; t: string }>();
function packChunk(ch: Chunk, i: number): string {
  const had = chunkText.get(ch); if (had && had.i === i) return had.t; const out: string[] = [];
  ch.forEach((row, j) => { if (!row?.length) return; let a = 0; while (a < row.length && !row[a]) a++; if (a >= row.length) return; out.push(JSON.stringify([i * CH + j, a, ...row.slice(a).map(packCell)])); });
  const t = out.join(',\n'); chunkText.set(ch, { i, t }); return t;
}
/** One row of cells per line, so that earlier copies compare well. Untouched chunks are taken from the last time. */
export function save(b: Book): string {
  const sheets = b.sheets.map((s) => { const { cells, ...rest } = s; const head: any = {}; for (const [k, v] of Object.entries(rest)) if (v !== undefined && v !== false && !(typeof v === 'object' && v && !Object.keys(v).length)) head[k] = v; if (!head.fr) delete head.fr; if (!head.fc) delete head.fc; const body = cells.map((c, i) => (c ? packChunk(c, i) : '')).filter(Boolean).join(',\n'); return `${JSON.stringify(head).slice(0, -1)},"cells":[${body ? `\n${body}\n` : ''}]}`; });
  return `{"kind":"rolltop-sheet","version":1,"names":${JSON.stringify(b.names)},"styles":${JSON.stringify(b.styles)},"sheets":[\n${sheets.join(',\n')}\n]}\n`;
}
export function load(text: string): Book {
  if (!text.trim()) return newBook(); const j = JSON.parse(text); if (!Array.isArray(j.sheets)) throw new Error('This is not a sheet made here.');
  const sheets = j.sheets.map((s: any) => {
    const rows: (Row | undefined)[] = [];
    for (const l of s.cells || []) { const [r, c0, ...cells] = l; const row: Row = new Array(c0).fill(undefined); for (const x of cells) row.push(x === null ? undefined : typeof x === 'object' ? x : { v: x }); while (rows.length < r) rows.push(undefined); rows[r] = row; }
    const base = newSheet(s.name || 'Sheet'); const o: Sheet = { ...base, ...s, cells: fromRows(rows) }; o.rows = Math.min(MAX_ROWS, Math.max(o.rows || 1000, rows.length)); o.cols = Math.min(MAX_COLS, o.cols || 26); return o;
  });
  return { sheets: sheets.length ? sheets : newBook().sheets, styles: j.styles?.length ? j.styles : [{}], names: j.names || [] };
}

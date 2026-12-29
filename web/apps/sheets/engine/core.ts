// Values, errors and references. No browser things in this folder: it is tested with node.
export type ErrorCode = '#DIV/0!' | '#VALUE!' | '#REF!' | '#NAME?' | '#N/A' | '#NUM!' | '#SPILL!' | '#CALC!' | '#CYCLE!' | '#NULL!' | '#ERROR!';
export const ERROR_CODES: ErrorCode[] = ['#NULL!', '#DIV/0!', '#VALUE!', '#REF!', '#NAME?', '#NUM!', '#N/A', '#SPILL!', '#CALC!', '#CYCLE!', '#ERROR!'];
export class CellError {
  constructor(public code: ErrorCode, public why = '') {}
  toString() { return this.code; }
}
export const err = (code: ErrorCode, why = '') => new CellError(code, why);
export const VALUE = err('#VALUE!', 'One of the values is of the wrong kind, for example text where a number is needed.');
export const DIV0 = err('#DIV/0!', 'This divides by zero or by an empty cell.');
export const REF = err('#REF!', 'This points to a cell that no longer exists.');
export const NA = err('#N/A', 'Nothing was found.');
export const NUM = err('#NUM!', 'The number is out of range for this function.');
export const NULLE = err('#NULL!', 'These two ranges do not meet.');
export const CYCLE = err('#CYCLE!', 'This formula needs its own result: it refers to itself, directly or through other cells.');

export type Scalar = number | string | boolean | null | CellError;
export class Matrix {
  constructor(public rows: number, public cols: number, public data: Scalar[]) {}
  at(r: number, c: number): Scalar { return this.data[r * this.cols + c]; }
  static of(rows: Scalar[][]) { const cols = Math.max(1, ...rows.map((r) => r.length)); const d: Scalar[] = []; for (const r of rows) for (let c = 0; c < cols; c++) d.push(c < r.length ? r[c] : NA); return new Matrix(rows.length, cols, d); }
  static make(rows: number, cols: number, f: (r: number, c: number) => Scalar) { const d: Scalar[] = new Array(rows * cols); for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++) d[i++] = f(r, c); return new Matrix(rows, cols, d); }
  row(r: number) { return this.data.slice(r * this.cols, (r + 1) * this.cols); }
  col(c: number) { const o: Scalar[] = []; for (let r = 0; r < this.rows; r++) o.push(this.data[r * this.cols + c]); return o; }
  transpose() { return Matrix.make(this.cols, this.rows, (r, c) => this.at(c, r)); }
}

export interface Rect { r1: number; c1: number; r2: number; c2: number }
export const MAX_ROWS = 1048576, MAX_COLS = 1024;
export const keyOf = (r: number, c: number) => r * MAX_COLS + c;
export const colName = (c: number) => { let s = ''; for (c++; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s; return s; };
export const colIndex = (s: string) => { let n = 0; for (let i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) & 31); return n - 1; };
export const cellName = (r: number, c: number) => colName(c) + (r + 1);
export const rect = (r1: number, c1: number, r2 = r1, c2 = c1): Rect => ({ r1: Math.min(r1, r2), c1: Math.min(c1, c2), r2: Math.max(r1, r2), c2: Math.max(c1, c2) });
export const inRect = (b: Rect, r: number, c: number) => r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2;
export const meets = (a: Rect, b: Rect) => a.r1 <= b.r2 && b.r1 <= a.r2 && a.c1 <= b.c2 && b.c1 <= a.c2;
export const covers = (a: Rect, b: Rect) => a.r1 <= b.r1 && a.r2 >= b.r2 && a.c1 <= b.c1 && a.c2 >= b.c2;
export const sameRect = (a: Rect, b: Rect) => a.r1 === b.r1 && a.r2 === b.r2 && a.c1 === b.c1 && a.c2 === b.c2;
export const rectName = (b: Rect) => {
  if (b.r1 === 0 && b.r2 >= MAX_ROWS - 1) return `${colName(b.c1)}:${colName(b.c2)}`;
  if (b.c1 === 0 && b.c2 >= MAX_COLS - 1) return `${b.r1 + 1}:${b.r2 + 1}`;
  return b.r1 === b.r2 && b.c1 === b.c2 ? cellName(b.r1, b.c1) : `${cellName(b.r1, b.c1)}:${cellName(b.r2, b.c2)}`;
};
export function parseRect(text: string): Rect | null {
  const t = text.trim().replace(/\$/g, '').toUpperCase();
  let m = /^([A-Z]{1,3})([1-9]\d{0,6})(?::([A-Z]{1,3})([1-9]\d{0,6}))?$/.exec(t);
  if (m) { const b = rect(+m[2] - 1, colIndex(m[1]), m[4] ? +m[4] - 1 : +m[2] - 1, m[3] ? colIndex(m[3]) : colIndex(m[1])); return b.c2 < MAX_COLS && b.r2 < MAX_ROWS ? b : null; }
  if ((m = /^([A-Z]{1,3}):([A-Z]{1,3})$/.exec(t))) { const b = rect(0, colIndex(m[1]), MAX_ROWS - 1, colIndex(m[2])); return b.c2 < MAX_COLS ? b : null; }
  if ((m = /^(\d{1,7}):(\d{1,7})$/.exec(t)) && +m[1] && +m[2]) return rect(+m[1] - 1, 0, +m[2] - 1, MAX_COLS - 1);
  return null;
}
export const quoteSheet = (name: string) => (/^[\p{L}_][\p{L}\p{N}_]*$/u.test(name) && !/^[a-z]{1,3}\d+$/i.test(name) && !/^(true|false|r\d*c\d*|r|c)$/i.test(name) ? name : `'${name.replace(/'/g, "''")}'`);

/** A place in the workbook, not read yet. */
export class Area {
  constructor(public sheet: string, public r1: number, public c1: number, public r2: number, public c2: number) {}
  get one() { return this.r1 === this.r2 && this.c1 === this.c2; }
}
export class Lambda { constructor(public params: string[], public body: any, public env: any) {} }
export type Value = Scalar | Matrix | Area | Lambda;
export const isErr = (v: unknown): v is CellError => v instanceof CellError;

// ---- days: serial numbers as in other spreadsheets, 1 = 31 Dec 1899
export const serial = (y: number, m: number, d: number) => { const t = new Date(0); t.setUTCFullYear(y, m - 1, d); return Math.round(t.getTime() / 864e5) + 25569; };
export interface Parts { y: number; m: number; d: number; wd: number; h: number; mi: number; s: number; ms: number }
export const parts = (n: number): Parts => { const t = new Date(Math.round((n - 25569) * 864e5)); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), wd: t.getUTCDay(), h: t.getUTCHours(), mi: t.getUTCMinutes(), s: t.getUTCSeconds(), ms: t.getUTCMilliseconds() }; };
export const today = (d = new Date()) => serial(d.getFullYear(), d.getMonth() + 1, d.getDate());
export const nowSerial = (d = new Date()) => today(d) + (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000) / 86400;
export const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Gets rid of the dust of binary fractions: 0.1+0.2 is 0.3. */
export const tidy = (n: number) => { if (!Number.isFinite(n) || Number.isInteger(n)) return n; const t = Number(n.toPrecision(15)); return Math.abs(t - n) < Math.abs(n) * 1e-14 ? t : n; };

// Text of a formula to tokens and to a tree. The tokens keep their places, so that the editor can colour them and
// rewriting (after inserting a row, or copying a cell) leaves everything else as the person typed it.
import { CellError, ERROR_CODES, MAX_COLS, MAX_ROWS, colIndex, colName, err, quoteSheet, type ErrorCode } from './core';

export interface RefTok { sheet?: string; kind: 'cell' | 'area' | 'cols' | 'rows'; r1: number; c1: number; r2: number; c2: number; ar1: boolean; ac1: boolean; ar2: boolean; ac2: boolean; spill?: boolean; dead?: boolean }
export type TokType = 'num' | 'str' | 'op' | 'func' | 'ref' | 'name' | 'bool' | 'err' | '(' | ')' | '{' | '}' | 'sep' | 'ws' | 'bad';
export interface Tok { t: TokType; at: number; end: number; text: string; ref?: RefTok; v?: any }

const SHEET = String.raw`(?:('(?:[^']|'')+'|[\p{L}_][\p{L}\p{N}_.]*)!)?`;
const rArea = new RegExp(SHEET + String.raw`(\$?)([A-Za-z]{1,3})(\$?)([1-9]\d{0,6})(?::(\$?)([A-Za-z]{1,3})(\$?)([1-9]\d{0,6}))?(#)?(?![\p{L}\p{N}_.(!])`, 'uy');
const rCols = new RegExp(SHEET + String.raw`(\$?)([A-Za-z]{1,3}):(\$?)([A-Za-z]{1,3})(?![\p{L}\p{N}_.(!$])`, 'uy');
const rRows = new RegExp(SHEET + String.raw`(\$?)([1-9]\d{0,6}):(\$?)([1-9]\d{0,6})(?![\p{L}\p{N}_.(!$])`, 'uy');
const rDead = new RegExp(SHEET + String.raw`#REF!`, 'uy');
const rNum = /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y, rFunc = /[\p{L}_][\p{L}\p{N}_.]*(?=\()/uy, rName = /[\p{L}_\\][\p{L}\p{N}_.]*/uy, rWs = /\s+/y, rStr = /"(?:[^"]|"")*"?/y, rOp = /<>|<=|>=|[-+*/^&=<>%:@]/y;

const memo = new Map<string, Tok[]>();
/** `src` is the formula with or without its leading "=". */
export function tokenize(src: string): Tok[] {
  const had = memo.get(src); if (had) return had;
  const out: Tok[] = []; let i = src[0] === '=' ? 1 : 0;
  const hit = (re: RegExp) => { re.lastIndex = i; return re.exec(src); };
  const add = (t: TokType, text: string, more: Partial<Tok> = {}) => { out.push({ t, at: i, end: i + text.length, text, ...more }); i += text.length; };
  const sheetOf = (s?: string) => (s === undefined ? undefined : s[0] === "'" ? s.slice(1, -1).replace(/''/g, "'") : s);
  while (i < src.length) {
    const ch = src[i]; let m: RegExpExecArray | null;
    if ((m = hit(rWs))) { add('ws', m[0]); continue; }
    if (ch === '"') { m = hit(rStr)!; add('str', m[0], { v: m[0].slice(1, m[0].length > 1 && m[0].endsWith('"') ? -1 : undefined).replace(/""/g, '"') }); continue; }
    if (ch === '(' || ch === ')' || ch === '{' || ch === '}') { add(ch, ch); continue; }
    if (ch === ',' || ch === ';') { add('sep', ch); continue; }
    if ((m = hit(rDead))) { add('ref', m[0], { ref: { sheet: sheetOf(m[1]), kind: 'cell', r1: 0, c1: 0, r2: 0, c2: 0, ar1: true, ac1: true, ar2: true, ac2: true, dead: true } }); continue; }
    if (ch === '#') { const e = ERROR_CODES.find((c) => src.toUpperCase().startsWith(c, i)); if (e) { add('err', src.slice(i, i + e.length), { v: e }); continue; } add('bad', ch); continue; }
    if ((m = hit(rFunc))) { add('func', m[0], { v: m[0].toUpperCase().replace(/^_XLFN\.(_XLWS\.)?/, '') }); continue; }
    if ((m = hit(rArea)) && colIndex(m[3]) < MAX_COLS && (!m[7] || colIndex(m[7]) < MAX_COLS) && +m[5] <= MAX_ROWS) {
      const c1 = colIndex(m[3]), r1 = +m[5] - 1, area = !!m[7], c2 = area ? colIndex(m[7]) : c1, r2 = area ? +m[9] - 1 : r1;
      add('ref', m[0], { ref: order({ sheet: sheetOf(m[1]), kind: area ? 'area' : 'cell', r1, c1, r2, c2, ac1: !!m[2], ar1: !!m[4], ac2: area ? !!m[6] : !!m[2], ar2: area ? !!m[8] : !!m[4], ...(m[10] ? { spill: true } : {}) }) }); continue;
    }
    if ((m = hit(rCols)) && colIndex(m[3]) < MAX_COLS && colIndex(m[5]) < MAX_COLS) { add('ref', m[0], { ref: order({ sheet: sheetOf(m[1]), kind: 'cols', r1: 0, r2: MAX_ROWS - 1, c1: colIndex(m[3]), c2: colIndex(m[5]), ac1: !!m[2], ac2: !!m[4], ar1: true, ar2: true }) }); continue; }
    if ((m = hit(rRows)) && +m[3] <= MAX_ROWS && +m[5] <= MAX_ROWS) { add('ref', m[0], { ref: order({ sheet: sheetOf(m[1]), kind: 'rows', c1: 0, c2: MAX_COLS - 1, r1: +m[3] - 1, r2: +m[5] - 1, ar1: !!m[2], ar2: !!m[4], ac1: true, ac2: true }) }); continue; }
    if ((m = hit(rNum))) { add('num', m[0], { v: Number(m[0]) }); continue; }
    if ((m = hit(rName))) { const u = m[0].toUpperCase(); if (u === 'TRUE' || u === 'FALSE') add('bool', m[0], { v: u === 'TRUE' }); else add('name', m[0], { v: m[0] }); continue; }
    if ((m = hit(rOp))) { add('op', m[0]); continue; }
    add('bad', ch);
  }
  if (src.length < 400) { if (memo.size > 4000) memo.clear(); memo.set(src, out); }
  return out;
}
function order(r: RefTok): RefTok {
  if (r.r1 > r.r2) { [r.r1, r.r2] = [r.r2, r.r1]; [r.ar1, r.ar2] = [r.ar2, r.ar1]; }
  if (r.c1 > r.c2) { [r.c1, r.c2] = [r.c2, r.c1]; [r.ac1, r.ac2] = [r.ac2, r.ac1]; }
  return r;
}
export function refText(r: RefTok): string {
  const s = r.sheet !== undefined ? quoteSheet(r.sheet) + '!' : ''; if (r.dead) return `${s}#REF!`;
  const c = (n: number, a: boolean) => (a ? '$' : '') + colName(n), w = (n: number, a: boolean) => (a ? '$' : '') + (n + 1);
  if (r.kind === 'cols') return `${s}${c(r.c1, r.ac1)}:${c(r.c2, r.ac2)}`;
  if (r.kind === 'rows') return `${s}${w(r.r1, r.ar1)}:${w(r.r2, r.ar2)}`;
  const a = c(r.c1, r.ac1) + w(r.r1, r.ar1);
  return s + (r.kind === 'cell' ? a : `${a}:${c(r.c2, r.ac2)}${w(r.r2, r.ar2)}`) + (r.spill ? '#' : '');
}

export type Ast =
  | { t: 'lit'; v: number | string | boolean | CellError | null } | { t: 'ref'; ref: RefTok } | { t: 'name'; name: string } | { t: 'call'; fn: string; args: Ast[] } | { t: 'invoke'; f: Ast; args: Ast[] }
  | { t: 'bin'; op: string; a: Ast; b: Ast } | { t: 'neg'; a: Ast } | { t: 'pos'; a: Ast } | { t: 'pct'; a: Ast } | { t: 'at'; a: Ast } | { t: 'arr'; rows: Ast[][] } | { t: 'miss' };
export class ParseError extends Error { constructor(message: string, public at: number) { super(message); } }

const LEVEL: Record<string, number> = { '=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5 };
export function parse(src: string): Ast {
  const toks = tokenize(src).filter((t) => t.t !== 'ws'); let i = 0; const end = src.length;
  const peek = () => toks[i], fail = (m: string, t?: Tok): never => { throw new ParseError(m, t ? t.at : end); };
  const isOp = (s: string) => toks[i]?.t === 'op' && toks[i].text === s;
  function expr(min = 0): Ast {
    let a = unary();
    for (;;) {
      const t = peek(); if (!t || t.t !== 'op') break; const l = LEVEL[t.text]; if (!l || l <= min) break;
      i++; if (!peek()) fail(`Something is missing after "${t.text}".`); const b = expr(l); a = { t: 'bin', op: t.text, a, b };
    }
    return a;
  }
  function unary(): Ast {
    if (isOp('-')) { i++; return { t: 'neg', a: unary() }; }
    if (isOp('+')) { i++; return { t: 'pos', a: unary() }; }
    if (isOp('@')) { i++; return { t: 'at', a: unary() }; }
    return postfix();
  }
  function postfix(): Ast {
    let a = primary();
    for (;;) {
      if (isOp('%')) { i++; a = { t: 'pct', a }; }
      else if (isOp(':')) { i++; a = { t: 'bin', op: ':', a, b: primary() }; }
      else if (peek()?.t === '(' && (a.t === 'invoke' || (a.t === 'call' && a.fn === 'LAMBDA') || a.t === 'name')) { i++; a = { t: 'invoke', f: a, args: list() }; }
      else return a;
    }
  }
  function list(): Ast[] {
    const args: Ast[] = []; if (peek()?.t === ')') { i++; return args; }
    for (;;) {
      const t = peek(); if (!t) fail('A closing bracket ")" is missing.');
      if (t.t === 'sep' || t.t === ')') args.push({ t: 'miss' }); else args.push(expr());
      const n = peek(); if (!n) fail('A closing bracket ")" is missing.');
      if (n.t === 'sep') { i++; if (peek()?.t === ')') { args.push({ t: 'miss' }); i++; return args; } continue; }
      if (n.t === ')') { i++; return args; }
      fail(n.t === '(' ? 'There is a bracket too many, or an operator is missing before it.' : `"${n.text}" does not belong here. Is a comma or an operator missing?`, n);
    }
  }
  function primary(): Ast {
    const t = peek(); if (!t) return fail('The formula stops too early.'); i++;
    switch (t.t) {
      case 'num': case 'str': case 'bool': return { t: 'lit', v: t.v };
      case 'err': return { t: 'lit', v: err(t.v as ErrorCode) };
      case 'ref': return { t: 'ref', ref: t.ref! };
      case 'name': return { t: 'name', name: t.text };
      case 'func': i++; return { t: 'call', fn: t.v, args: list() };
      case '(': { const a = expr(); if (peek()?.t !== ')') fail('A closing bracket ")" is missing.', peek()); i++; return a; }
      case '{': {
        const rows: Ast[][] = [[]];
        for (;;) {
          rows[rows.length - 1].push(expr()); const n = peek(); if (!n) fail('A closing "}" is missing.'); i++;
          if (n.t === '}') return { t: 'arr', rows }; if (n.t !== 'sep') fail(`"${n.text}" does not belong inside { }.`, n); if (n.text === ';') rows.push([]);
        }
      }
      case 'bad': return fail(`"${t.text}" is not something a formula can use.`, t);
      default: return fail(`"${t.text}" does not belong here.`, t);
    }
  }
  if (!toks.length) fail('Write something after "=".');
  const a = expr(); if (i < toks.length) fail(toks[i].t === ')' ? 'There is a closing bracket ")" too many.' : `"${toks[i].text}" does not belong here. Is an operator missing?`, toks[i]);
  return a;
}
/** Adds the closing quote and brackets a person left out at the end. */
export function closeUp(src: string): string {
  const toks = tokenize(src); const last = toks[toks.length - 1]; let s = src.trimEnd(); if (last?.t === 'str' && (last.text.length === 1 || !last.text.endsWith('"') || /^"(?:[^"]|"")*""$/.test(last.text) && last.text !== '""')) s += '"';
  const open: string[] = []; for (const t of toks) { if (t.t === '(') open.push(')'); else if (t.t === '{') open.push('}'); else if ((t.t === ')' || t.t === '}') && open[open.length - 1] === t.t) open.pop(); }
  return s + open.reverse().join('');
}
/** Function names in capitals, and references too: what a tidy formula looks like. */
export function neaten(src: string): string { let o = '='; for (const t of tokenize(src)) o += t.t === 'func' ? t.text.toUpperCase() : t.t === 'bool' ? t.text.toUpperCase() : t.ref ? refText(t.ref) : t.text; return o; }

// ---- rewriting
function each(src: string, f: (r: RefTok) => RefTok | string | null): string {
  if (src.length < 2) return src; let out = '', at = 0, hit = false;
  for (const t of tokenize(src)) if (t.ref) { const n = f(t.ref); if (n !== null) { out += src.slice(at, t.at) + (typeof n === 'string' ? n : refText(n)); at = t.end; hit = true; } }
  return hit ? out + src.slice(at) : src;
}
const dead = (r: RefTok): RefTok => ({ ...r, dead: true });
/** Copying a formula `dr` rows down and `dc` columns to the right. */
export const moveRefs = (src: string, dr: number, dc: number) => (dr || dc ? each(src, (r) => {
  if (r.dead) return null;
  const n = { ...r }; if (r.kind !== 'cols') { if (!r.ar1) n.r1 += dr; if (!r.ar2) n.r2 += dr; } if (r.kind !== 'rows') { if (!r.ac1) n.c1 += dc; if (!r.ac2) n.c2 += dc; }
  if (n.r1 < 0 || n.c1 < 0 || n.r2 < 0 || n.c2 < 0 || n.r1 >= MAX_ROWS || n.r2 >= MAX_ROWS || n.c1 >= MAX_COLS || n.c2 >= MAX_COLS) return dead(r);
  return order(n);
}) : src);
/** One edge pair after `n` rows or columns came in (n > 0) or went away (n < 0) at `at`. Null when all of it is gone. */
export function shiftSpan(a: number, b: number, at: number, n: number, max: number): [number, number] | null {
  if (a === 0 && b === max - 1) return [a, b];
  if (n > 0) return [a >= at ? Math.min(a + n, max - 1) : a, b >= at ? Math.min(b + n, max - 1) : b];
  const last = at - n - 1; if (a >= at && b <= last) return null;
  return [a > last ? a + n : a >= at ? at : a, b > last ? b + n : b >= at ? at - 1 : b];
}
export const shiftRefs = (src: string, own: string, target: string, axis: 'r' | 'c', at: number, n: number) => each(src, (r) => {
  if (r.dead || (r.sheet ?? own).toLowerCase() !== target.toLowerCase()) return null;
  const s = axis === 'r' ? shiftSpan(r.r1, r.r2, at, n, MAX_ROWS) : shiftSpan(r.c1, r.c2, at, n, MAX_COLS); if (!s) return dead(r);
  const o = axis === 'r' ? { ...r, r1: s[0], r2: s[1] } : { ...r, c1: s[0], c2: s[1] };
  return o.r1 === r.r1 && o.r2 === r.r2 && o.c1 === r.c1 && o.c2 === r.c2 ? null : o;
});
/** Cells were cut from `from` and put `dr`,`dc` further (maybe on another sheet): references to them follow. */
export const followMove = (src: string, own: string, fromSheet: string, from: { r1: number; c1: number; r2: number; c2: number }, toSheet: string, dr: number, dc: number) => each(src, (r) => {
  if (r.dead || (r.sheet ?? own).toLowerCase() !== fromSheet.toLowerCase() || r.r1 < from.r1 || r.r2 > from.r2 || r.c1 < from.c1 || r.c2 > from.c2) return null;
  return { ...r, r1: r.r1 + dr, r2: r.r2 + dr, c1: r.c1 + dc, c2: r.c2 + dc, sheet: toSheet !== own ? toSheet : r.sheet !== undefined ? toSheet : undefined };
});
/** Cells that move take their own references along unchanged; on another sheet they must name the old one. */
export const nameSheet = (src: string, own: string) => each(src, (r) => (r.sheet === undefined ? { ...r, sheet: own } : null));
export const renameSheetIn = (src: string, from: string, to: string) => (src.includes('!') ? each(src, (r) => (r.sheet?.toLowerCase() === from.toLowerCase() ? { ...r, sheet: to } : null)) : src);
export const killSheetIn = (src: string, gone: string) => (src.includes('!') ? each(src, (r) => (r.sheet?.toLowerCase() === gone.toLowerCase() ? '#REF!' : null)) : src);
export const renameNameIn = (src: string, from: string, to: string) => { let out = '', at = 0; for (const t of tokenize(src)) if (t.t === 'name' && t.text.toLowerCase() === from.toLowerCase()) { out += src.slice(at, t.at) + to; at = t.end; } return out + src.slice(at); };
/** F4: A1, $A$1, A$1, $A1. */
export const cycleRef = (r: RefTok): RefTok => {
  if (r.kind === 'cols') { const a = !(r.ac1 && r.ac2); return { ...r, ac1: a, ac2: a }; } if (r.kind === 'rows') { const a = !(r.ar1 && r.ar2); return { ...r, ar1: a, ar2: a }; }
  const k = r.ac1 && r.ar1 ? 2 : r.ar1 ? 3 : r.ac1 ? 0 : 1; const c = k === 1 || k === 3, w = k === 1 || k === 2; return { ...r, ac1: c, ac2: c, ar1: w, ar2: w };
};

// Formulas of a card: [Field], [Relation.Field], numbers, "text", + - * / % ^ &, comparisons and functions. No eval.
import type { BoxRec, CardRec, Field, World } from './model.ts';
import { fieldOf, valueOf, wordsFor, cardTitle, isDay, shiftDay, toDate, dayOf } from './model.ts';

export type FormulaValue = number | string | boolean | null | FormulaValue[];
type Node = { t: 'v'; v: FormulaValue } | { t: 'ref'; name: string } | { t: 'op'; op: string; a: Node; b: Node } | { t: 'neg'; a: Node } | { t: 'call'; name: string; args: Node[] };
type Tok = { k: 'num' | 'str' | 'ref' | 'name' | 'op' | 'end'; v: string; at: number; to: number };

export class FormulaError extends Error {}
const bad = (m: string): never => { throw new FormulaError(m); };

export function tokens(src: string): Tok[] {
  const out: Tok[] = []; let i = 0;
  while (i < src.length) {
    const c = src[i]; if (/\s/.test(c)) { i++; continue; } const at = i;
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) { const m = /^\d*\.?\d+(?:e[+-]?\d+)?|^\d+\.?/i.exec(src.slice(i))!; i += m[0].length; out.push({ k: 'num', v: m[0], at, to: i }); continue; }
    if (c === '"' || c === "'") { let s = ''; i++; for (;;) { if (i >= src.length) bad(`A text needs a closing ${c === '"' ? 'double' : 'single'} quote.`); if (src[i] === '\\' && i + 1 < src.length) { s += src[i + 1]; i += 2; continue; } if (src[i] === c) { i++; break; } s += src[i++]; } out.push({ k: 'str', v: s, at, to: i }); continue; }
    if (c === '[') { const e = src.indexOf(']', i); if (e < 0) bad('A field needs a closing ].'); out.push({ k: 'ref', v: src.slice(i + 1, e).trim(), at, to: e + 1 }); i = e + 1; continue; }
    if (/[\p{L}_]/u.test(c)) { const m = /^[\p{L}_][\p{L}\p{N}_]*/u.exec(src.slice(i))!; i += m[0].length; out.push({ k: 'name', v: m[0], at, to: i }); continue; }
    const two = src.slice(i, i + 2); if (['<=', '>=', '<>', '!=', '=='].includes(two)) { i += 2; out.push({ k: 'op', v: two === '!=' ? '<>' : two === '==' ? '=' : two, at, to: i }); continue; }
    const one = { '×': '*', '÷': '/', '−': '-', '≤': '<=', '≥': '>=', '≠': '<>' }[c] ?? c; if (!'+-*/%^&=<>(),;'.includes(one[0])) bad(`"${c}" is not understood here.`);
    i++; out.push({ k: 'op', v: one === ';' ? ',' : one, at, to: i });
  }
  out.push({ k: 'end', v: '', at: src.length, to: src.length }); return out;
}

const LEVELS = [['=', '<>', '<', '>', '<=', '>='], ['&'], ['+', '-'], ['*', '/', '%']];
export function parse(src: string): Node {
  const ts = tokens(src); let i = 0; let depth = 0; const peek = () => ts[i]; const isOp = (v: string) => ts[i].k === 'op' && ts[i].v === v;
  const need = (v: string) => { if (!isOp(v)) bad(peek().k === 'end' ? `A ${v} is missing at the end.` : `Expected ${v} before "${src.slice(peek().at, peek().to)}".`); i++; };
  const level = (l: number): Node => { if (l === LEVELS.length) return unary(); let a = level(l + 1); while (ts[i].k === 'op' && LEVELS[l].includes(ts[i].v)) { const op = ts[i++].v; a = { t: 'op', op, a, b: level(l + 1) }; } return a; };
  const unary = (): Node => { if (isOp('-')) { i++; return { t: 'neg', a: unary() }; } if (isOp('+')) { i++; return unary(); } const a = atom(); if (isOp('^')) { i++; return { t: 'op', op: '^', a, b: unary() }; } return a; };
  const atom = (): Node => {
    if (++depth > 400) bad('This formula is too long.'); const t = ts[i++];
    if (t.k === 'num') return { t: 'v', v: Number(t.v) }; if (t.k === 'str') return { t: 'v', v: t.v }; if (t.k === 'ref') return { t: 'ref', name: t.v };
    if (t.k === 'op' && t.v === '(') { const a = level(0); need(')'); return a; }
    if (t.k === 'name') {
      const n = t.v.toLowerCase(); if (!isOp('(')) { if (n === 'true' || n === 'false') return { t: 'v', v: n === 'true' }; bad(`Put fields in square brackets: [${t.v}].`); }
      if (!(n in FN)) bad(`There is no function "${t.v}".`); i++; const args: Node[] = []; if (!isOp(')')) for (;;) { args.push(level(0)); if (isOp(',')) { i++; continue; } break; } need(')');
      const [min, max] = FN[n].args; if (args.length < min || args.length > max) bad(`${n} needs ${min === max ? min : max === 99 ? `at least ${min}` : `${min} to ${max}`} ${max === 1 ? 'value' : 'values'} in its brackets.`); return { t: 'call', name: n, args };
    }
    return bad(t.k === 'end' ? 'The formula stops too early.' : `"${src.slice(t.at, t.to)}" does not fit here.`);
  };
  const a = level(0); if (peek().k !== 'end') bad(`"${src.slice(peek().at, peek().to)}" does not fit here.`); return a;
}

/* ---- values ---- */
const empty = (v: FormulaValue): boolean => v === null || v === '' || (Array.isArray(v) && !v.length);
const flat = (v: FormulaValue[]): FormulaValue[] => v.flatMap((x) => (Array.isArray(x) ? flat(x) : [x]));
const full = (a: FormulaValue[]) => flat(a).filter((x) => !empty(x));
const num = (v: FormulaValue): number | null => { if (Array.isArray(v)) return v.length === 1 ? num(v[0]) : v.length ? bad('Several values cannot be used as one number. Use sum, average, min or max.') : null; if (empty(v)) return null; if (typeof v === 'boolean') return v ? 1 : 0; if (typeof v === 'number') return v; const n = Number(String(v).trim().replace(',', '.')); return Number.isFinite(n) ? n : bad(`"${String(v).slice(0, 30)}" is not a number.`); };
const nums = (a: FormulaValue[]) => full(a).map((x) => num(x)!) as number[];
const text = (v: FormulaValue): string => (Array.isArray(v) ? v.map(text).filter(Boolean).join(', ') : v === null ? '' : v === true ? 'Yes' : v === false ? 'No' : String(v));
const truth = (v: FormulaValue): boolean => (Array.isArray(v) ? v.length > 0 : typeof v === 'string' ? v !== '' : !!v);
const day = (v: FormulaValue): string | null => { if (Array.isArray(v)) return v.length === 1 ? day(v[0]) : v.length ? bad('Several dates cannot be used as one. Use min or max.') : null; if (empty(v)) return null; return isDay(v) ? v : bad(`"${text(v).slice(0, 30)}" is not a date.`); };
const apart = (a: string, b: string) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8))) / 864e5);
const months = (k: string, n: number) => { const d = toDate(k); const to = new Date(d.getFullYear(), d.getMonth() + n, 1, 12); const last = new Date(to.getFullYear(), to.getMonth() + 1, 0).getDate(); to.setDate(Math.min(d.getDate(), last)); return dayOf(to); };
const fin = (n: number) => (Number.isFinite(n) ? Number(n.toPrecision(15)) : null);
const part = (f: (d: string) => number) => (a: FormulaValue[]) => { const d = day(a[0]); return d === null ? null : f(d); };
const least = (a: FormulaValue[], by: 1 | -1): FormulaValue => { const v = full(a); if (!v.length) return null; if (v.every(isDay)) return (v as string[]).sort()[by > 0 ? 0 : v.length - 1]; const n = nums(v); return n.reduce((x, y) => (by * (x - y) <= 0 ? x : y)); };
const one = (f: (n: number) => number) => (a: FormulaValue[]) => { const n = num(a[0]); return n === null ? null : fin(f(n)); };
const roundTo = (n: number, d: number) => { const p = 10 ** d; return (Math.sign(n) * Math.round(Math.abs(n) * p + 1e-9)) / p; };

interface Fn { args: [number, number]; help: string; group: 'Numbers' | 'Dates' | 'Text' | 'Choices'; run: (a: FormulaValue[], today: string) => FormulaValue }
export const FN: Record<string, Fn> = {
  sum: { args: [1, 99], group: 'Numbers', help: 'sum([Loans.Amount])', run: (a) => fin(nums(a).reduce((x, y) => x + y, 0)) },
  average: { args: [1, 99], group: 'Numbers', help: 'average([Taste], [Looks])', run: (a) => { const n = nums(a); return n.length ? fin(n.reduce((x, y) => x + y, 0) / n.length) : null; } },
  min: { args: [1, 99], group: 'Numbers', help: 'min([Price], 100)', run: (a) => least(a, 1) }, max: { args: [1, 99], group: 'Numbers', help: 'max([Books.Pages])', run: (a) => least(a, -1) },
  count: { args: [1, 99], group: 'Numbers', help: 'count([Books])', run: (a) => full(a).length },
  round: { args: [1, 2], group: 'Numbers', help: 'round([Price] * 1.2, 2)', run: (a) => { const n = num(a[0]); return n === null ? null : roundTo(n, Math.max(0, Math.min(10, num(a[1] ?? 0) ?? 0))); } },
  floor: { args: [1, 1], group: 'Numbers', help: 'floor([Pages] / 30)', run: one(Math.floor) }, ceil: { args: [1, 1], group: 'Numbers', help: 'ceil([Pages] / 30)', run: one(Math.ceil) },
  abs: { args: [1, 1], group: 'Numbers', help: 'abs([Change])', run: one(Math.abs) }, sqrt: { args: [1, 1], group: 'Numbers', help: 'sqrt([Area])', run: one(Math.sqrt) },
  number: { args: [1, 1], group: 'Numbers', help: 'number([Size])', run: (a) => { const m = /-?\d+(?:[.,]\d+)?/.exec(text(a[0])); return m ? Number(m[0].replace(',', '.')) : null; } },
  today: { args: [0, 0], group: 'Dates', help: 'today()', run: (_a, t) => t },
  days: { args: [2, 2], group: 'Dates', help: 'days([Applied], today())', run: (a) => { const x = day(a[0]), y = day(a[1]); return x === null || y === null ? null : apart(x, y); } },
  adddays: { args: [2, 2], group: 'Dates', help: 'adddays([Watered], [Every])', run: (a) => { const x = day(a[0]), n = num(a[1]); return x === null || n === null ? null : shiftDay(x, Math.round(n)); } },
  addmonths: { args: [2, 2], group: 'Dates', help: 'addmonths([Bought], 24)', run: (a) => { const x = day(a[0]), n = num(a[1]); return x === null || n === null ? null : months(x, Math.round(n)); } },
  date: { args: [3, 3], group: 'Dates', help: 'date([Year], 12, 31)', run: (a) => { const [y, m, d] = a.map(num); return y === null || m === null || d === null ? null : dayOf(new Date(y, m - 1, d, 12)); } },
  year: { args: [1, 1], group: 'Dates', help: 'year([Bought])', run: part((d) => +d.slice(0, 4)) }, month: { args: [1, 1], group: 'Dates', help: 'month([Bought])', run: part((d) => +d.slice(5, 7)) }, day: { args: [1, 1], group: 'Dates', help: 'day([Bought])', run: part((d) => +d.slice(8)) },
  weekday: { args: [1, 1], group: 'Dates', help: 'weekday([Bought])', run: (a) => { const d = day(a[0]); return d === null ? null : new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(toDate(d)); } },
  if: { args: [2, 3], group: 'Choices', help: 'if([Pages] > 500, "Long", "Short")', run: (a) => (truth(a[0]) ? a[1] : a[2] ?? null) }, // worked out lazily below
  and: { args: [1, 99], group: 'Choices', help: 'and([Read], [Stars] > 3)', run: (a) => a.every(truth) }, or: { args: [1, 99], group: 'Choices', help: 'or([Lent], [Lost])', run: (a) => a.some(truth) }, not: { args: [1, 1], group: 'Choices', help: 'not([Read])', run: (a) => !truth(a[0]) },
  empty: { args: [1, 1], group: 'Choices', help: 'if(empty([Read on]), "Unread", "Read")', run: (a) => empty(a[0]) || a[0] === false },
  join: { args: [1, 2], group: 'Text', help: 'join([Books], ", ")', run: (a) => full([a[0]]).map(text).join(a[1] === undefined ? ', ' : text(a[1])) },
  length: { args: [1, 1], group: 'Text', help: 'length([Title])', run: (a) => [...text(a[0])].length },
  upper: { args: [1, 1], group: 'Text', help: 'upper([Code])', run: (a) => text(a[0]).toUpperCase() }, lower: { args: [1, 1], group: 'Text', help: 'lower([Code])', run: (a) => text(a[0]).toLowerCase() }, trim: { args: [1, 1], group: 'Text', help: 'trim([Code])', run: (a) => text(a[0]).trim() },
  left: { args: [2, 2], group: 'Text', help: 'left([Code], 3)', run: (a) => [...text(a[0])].slice(0, Math.max(0, num(a[1]) ?? 0)).join('') }, right: { args: [2, 2], group: 'Text', help: 'right([Code], 3)', run: (a) => { const n = Math.max(0, num(a[1]) ?? 0); return n ? [...text(a[0])].slice(-n).join('') : ''; } },
  contains: { args: [2, 2], group: 'Text', help: 'contains([Title], "war")', run: (a) => text(a[0]).toLowerCase().includes(text(a[1]).toLowerCase()) },
  replace: { args: [3, 3], group: 'Text', help: 'replace([Code], "-", " ")', run: (a) => (text(a[1]) ? text(a[0]).split(text(a[1])).join(text(a[2])) : text(a[0])) },
};

/* ---- fields ---- */
/** What [name] means in this box: a field, or a field of the cards a relation points to. */
export function resolve(name: string, box: BoxRec, w: World): { field: Field; far?: { field: Field; box: BoxRec } } | null {
  const by = (b: BoxRec, n: string): Field | undefined => { const l = n.trim().toLowerCase(); if (l === (b.titleName || 'Name').toLowerCase()) return fieldOf(b, 'title'); return b.fields.find((f) => f.name.toLowerCase() === l) ?? (l === 'added on' ? fieldOf(b, 'createdAt') : l === 'changed on' ? fieldOf(b, 'updatedAt') : undefined); };
  const own = by(box, name); if (own) return { field: own };
  for (let i = name.indexOf('.'); i > 0; i = name.indexOf('.', i + 1)) { const f = by(box, name.slice(0, i)); const to = f?.type === 'relation' ? w.boxes.get(f.target || '') : undefined; const far = to && by(to, name.slice(i + 1)); if (f && to && far) return { field: f, far: { field: far, box: to } }; }
  return null;
}
const read = (card: CardRec, f: Field, box: BoxRec, w: World, path: string[]): FormulaValue => {
  if (f.type === 'formula') { const key = `${box.id}/${f.id}`; if (path.includes(key)) bad(`"${f.name}" needs its own result: it goes round in a circle.`); return run(f.formula || '', card, box, w, [...path, key]); }
  const v = valueOf(card, f, w); if (v === null) return f.type === 'check' ? false : null;
  if (f.type === 'relation') return v.map((id: string) => cardTitle(w.cards.get(id))); if (f.type === 'file') return v.map((x: any) => x.name); return v;
};
const trees = new Map<string, Node | FormulaError>();
const tree = (src: string): Node => { let t = trees.get(src); if (!t) { try { t = parse(src); } catch (e) { t = e as FormulaError; } if (trees.size > 500) trees.clear(); trees.set(src, t); } if (t instanceof Error) throw t; return t; };

function run(src: string, card: CardRec, box: BoxRec, w: World, path: string[]): FormulaValue {
  if (!src.trim()) return null;
  const go = (n: Node): FormulaValue => {
    if (n.t === 'v') return n.v; if (n.t === 'neg') { const v = num(go(n.a)); return v === null ? null : -v; }
    if (n.t === 'ref') { const r = resolve(n.name, box, w); if (!r) return bad(`There is no field "${n.name}".`); if (!r.far) return read(card, r.field, box, w, path); return ((valueOf(card, r.field, w) ?? []) as string[]).flatMap((id) => { const v = read(w.cards.get(id)!, r.far!.field, r.far!.box, w, path); return Array.isArray(v) ? v : [v]; }); }
    if (n.t === 'call') { if (n.name === 'if') return truth(go(n.args[0])) ? go(n.args[1]) : n.args[2] ? go(n.args[2]) : null; return FN[n.name].run(n.args.map(go), w.today); }
    const one1 = (v: FormulaValue) => (Array.isArray(v) && v.length <= 1 ? v[0] ?? null : v); const a = one1(go(n.a)), b = one1(go(n.b)), op = n.op;
    if (op === '&') return text(a) + text(b);
    if (LEVELS[0].includes(op)) {
      let c: number;
      if (empty(a) || empty(b)) { if (op === '=') return empty(a) && empty(b); if (op === '<>') return empty(a) !== empty(b); return false; }
      if (Array.isArray(a) || Array.isArray(b)) { const has = Array.isArray(a) ? a.some((x) => text(x).toLowerCase() === text(b).toLowerCase()) : (b as FormulaValue[]).some((x) => text(x).toLowerCase() === text(a).toLowerCase()); return op === '=' ? has : op === '<>' ? !has : bad('Several values cannot be compared this way.'); }
      if (typeof a === 'number' || typeof b === 'number') { const x = typeof a === 'string' && !Number.isFinite(Number(a)) ? NaN : num(a)!, y = typeof b === 'string' && !Number.isFinite(Number(b)) ? NaN : num(b)!; if (Number.isNaN(x) || Number.isNaN(y)) return op === '<>'; c = Math.abs(x - y) < 1e-9 ? 0 : x - y; }
      else { const x = text(a).toLowerCase(), y = text(b).toLowerCase(); c = x < y ? -1 : x > y ? 1 : 0; }
      return op === '=' ? c === 0 : op === '<>' ? c !== 0 : op === '<' ? c < 0 : op === '>' ? c > 0 : op === '<=' ? c <= 0 : c >= 0;
    }
    // A date and a number make a date, two dates make a number of days.
    if (op === '-' && isDay(a) && isDay(b)) return apart(b, a);
    if ((op === '+' || op === '-') && isDay(a) && !isDay(b)) { const d = num(b); return d === null ? null : shiftDay(a, Math.round(op === '+' ? d : -d)); } if (op === '+' && isDay(b)) { const d = num(a); return d === null ? null : shiftDay(b, Math.round(d)); }
    if (op === '+' && typeof a === 'string' && typeof b === 'string' && !(Number.isFinite(Number(a)) && Number.isFinite(Number(b)))) return a + b;
    const x = num(a), y = num(b); if (op === '+') return x === null && y === null ? null : fin((x ?? 0) + (y ?? 0)); if (x === null || y === null) return null;
    if ((op === '/' || op === '%') && y === 0) return bad('This would divide by zero.');
    return fin(op === '-' ? x - y : op === '*' ? x * y : op === '/' ? x / y : op === '%' ? x - y * Math.floor(x / y) : x ** y);
  };
  return go(tree(src));
}
export function compute(src: string, card: CardRec, box: BoxRec, w: World, self: string[]): FormulaValue { return run(src, card, box, w, self.map((f) => `${box.id}/${f}`)); }

/** Says what is wrong with a formula before it is saved, or null. */
export function checkFormula(src: string, box: BoxRec, w: World, self?: string): string | null {
  if (!src.trim()) return 'Write a formula, for example [Price] * 1.2';
  try {
    const seen = (text: string, b: BoxRec, path: string[]) => { const walk = (n: Node) => { if (n.t === 'ref') { const r = resolve(n.name, b, w); if (!r) return void bad(`There is no field "${n.name}".`); const at = r.far ?? { field: r.field, box: b }; if (at.field.type === 'formula') { const key = `${at.box.id}/${at.field.id}`; if (path.includes(key)) bad(`"${at.field.name}" needs this result itself: it would go round in a circle.`); seen(at.field.formula || '0', at.box, [...path, key]); } } else if (n.t === 'op') { walk(n.a); walk(n.b); } else if (n.t === 'neg') walk(n.a); else if (n.t === 'call') n.args.forEach(walk); }; walk(parse(text)); };
    seen(src, box, self ? [`${box.id}/${self}`] : []); return null;
  } catch (e: any) { return e?.message || 'This formula does not work.'; }
}
/** Rewrites the names in square brackets and leaves everything else as it was typed. */
export function renameInFormula(src: string, to: (name: string) => string): string {
  let ts: Tok[]; try { ts = tokens(src); } catch { return src; } let out = '', at = 0;
  for (const t of ts) if (t.k === 'ref') { const n = to(t.v); out += src.slice(at, t.at) + (n === t.v ? src.slice(t.at, t.to) : `[${n}]`); at = t.to; } return out + src.slice(at);
}
export const showResult = (v: FormulaValue, f: Field, w: World) => wordsFor(v, f, w);

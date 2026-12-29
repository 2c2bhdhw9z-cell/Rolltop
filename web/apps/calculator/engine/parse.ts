// From tokens to a small tree. Words are read the way people write them: "20% off 80", "days until 24 Dec", "3 ft in cm".
import { type Num, int } from './num.ts';
import { findUnit, dimsOf, sameDims, type Unit, type UnitDef } from './units.ts';
import { lex, CalcError, type LexOptions, type Tok } from './lex.ts';

export type Target = { k: 'unit'; u: Unit } | { k: 'parts'; us: UnitDef[] } | { k: 'base'; base: 2 | 8 | 10 | 16 } | { k: 'pct' } | { k: 'frac' } | { k: 'sci' } | { k: 'weekday' } | { k: 'date' } | { k: 'week' } | { k: 'roman' };
export type Day = { t: 'date'; y: number | null; m: number; d: number };
export type Node =
  | { t: 'num'; v: Num; base?: number } | { t: 'q'; a: Node; u: Unit } | { t: 'pct'; a: Node } | { t: 'neg'; a: Node } | { t: 'fact'; a: Node }
  | { t: 'bin'; op: string; a: Node; b: Node } | { t: 'call'; fn: string; args: Node[] } | { t: 'const'; w: string } | { t: 'name'; name: string } | { t: 'ref'; n: number } | { t: 'range'; a: number; b: number } | { t: 'prev' } | { t: 'chain' }
  | Day | { t: 'time'; sec: number } | { t: 'day'; w: 'today' | 'now' | 'tomorrow' | 'yesterday' } | { t: 'weekday'; dow: number; how: 'next' | 'last' | 'this' } | { t: 'join'; a: Node; b: Node }
  | { t: 'conv'; a: Node; to: Target } | { t: 'agg'; fn: string } | { t: 'asPct'; a: Node; b: Node } | { t: 'change'; a: Node; b: Node } | { t: 'whole'; part: Node; pct: Node }
  | { t: 'span'; from: Node | null; to: Node | null; unit: UnitDef | 'work' | 'ymd'; dir: 'until' | 'since' | 'between' } | { t: 'x' };

export const FUNCS = ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh', 'sec', 'csc', 'cot', 'arcsin', 'arccos', 'arctan', 'sqrt', 'cbrt', 'root', 'ln', 'log', 'log2', 'log10', 'lg', 'exp', 'abs', 'sign', 'round', 'floor', 'ceil', 'trunc', 'frac', 'fact', 'gcd', 'lcm', 'ncr', 'npr', 'mod', 'pow', 'min', 'max', 'sum', 'total', 'average', 'avg', 'mean', 'median', 'stdev', 'count', 'hypot', 'gamma', 'weekday', 'isprime', 'factors'];
export const CONSTS = ['pi', 'π', 'e', 'tau', 'phi', '∞', 'infinity'];
export const AGGS: Record<string, string> = { total: 'sum', sum: 'sum', subtotal: 'subtotal', average: 'average', avg: 'average', mean: 'average', count: 'count', median: 'median' };
const SCALE: Record<string, bigint> = { k: 1000n, thousand: 1000n, m: 1000000n, million: 1000000n, millions: 1000000n, mio: 1000000n, bn: 1000000000n, billion: 1000000000n, billions: 1000000000n, trillion: 1000000000000n, dozen: 12n, hundred: 100n };
const DOW = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const dowOf = (w: string) => { const l = w.toLowerCase(); return DOW.findIndex((d) => d === l || (l.length === 3 && d.startsWith(l)) || (l === 'thurs' && d === 'thursday') || (l === 'tues' && d === 'tuesday')); };
const BASES: Record<string, 2 | 8 | 10 | 16> = { hex: 16, hexadecimal: 16, bin: 2, binary: 2, oct: 8, octal: 8, dec: 10, decimal: 10 };
const HALVES: Record<string, [bigint, bigint]> = { half: [1n, 2n], third: [1n, 3n], quarter: [1n, 4n], twice: [2n, 1n], double: [2n, 1n], triple: [3n, 1n] };

export interface ParseOptions extends LexOptions { /** Graphs: x is the variable and letters are parameters. */ graph?: boolean; params?: string[] }
class Parser {
  i = 0; toks: Tok[]; o: ParseOptions;
  constructor(toks: Tok[], o: ParseOptions) { this.toks = toks.filter((t) => t.t !== 'comment'); this.o = o; }
  get cur(): Tok | undefined { return this.toks[this.i]; }
  peek(k = 1): Tok | undefined { return this.toks[this.i + k]; }
  w(k = 0): string { const t = this.toks[this.i + k]; return t?.t === 'word' ? t.w.toLowerCase() : ''; }
  op(k = 0): string { const t = this.toks[this.i + k]; return t?.t === 'op' ? t.op : ''; }
  eatOp(o: string) { if (this.op() === o) { this.i++; return true; } return false; }
  eatW(...ws: string[]) { if (ws.includes(this.w())) { this.i++; return true; } return false; }
  fail(m: string, t: Tok | undefined = this.cur): never { throw new CalcError(m, t?.s, t?.e); }
  /** The unit at the place, if there is one. A single "in" is only an inch where a unit has to be. */
  unitAt(k = 0): UnitDef | null { const t = this.toks[this.i + k]; if (!t) return null; if (t.t === 'unit') return t.u; if (t.t !== 'word' || this.o.graph) return null; return findUnit(t.w); }

  line(): Node {
    // a line that starts with an operator, or with "in cm", goes on from the line above
    const o = this.op(); const chain = { t: 'chain' } as const;
    if (/^(\+|-|\*|\/|\^|\^2|\^3|and|or|%|<<|>>)$/.test(o)) { const n = this.more({ t: 'chain' }, 0); return this.done(this.conversions(n)); }
    if (['in', 'to', 'as', 'into', 'mod', 'xor'].includes(this.w()) && this.toks.length > 1) return this.done(this.conversions(this.more(chain, 0)));
    return this.done(this.top());
  }
  done(n: Node) { if (this.cur) { const t = this.cur; this.fail(t.t === 'word' ? `“${t.w}” is not a name, unit or function I know` : t.t === 'op' && t.op === ')' ? 'There is one bracket too many' : `“${t.text}” does not fit here`); } return n; }

  top(): Node {
    const p = this.phrase(); if (p) return this.conversions(p);
    return this.conversions(this.expr(0));
  }
  /** Sentences that start with a word: "days until ...", "change from 80 to 100", "what is ...". */
  phrase(): Node | null {
    const save = this.i;
    while (this.eatW('what', 'whats', 'is', 'the', 'calculate')) { /* politeness */ }
    if (this.w() === 'how' && ['many', 'much', 'long'].includes(this.w(1))) { this.i += 2; const u = this.unitAt(); const at = this.i; if (u) { this.i++; if (this.eatW('in', 'are', 'is')) { this.eatW('in', 'there'); this.eatW('in'); const a = this.expr(0); return { t: 'conv', a, to: { k: 'unit', u: [{ u, p: 1 }] } }; } this.i = at; } }
    if (this.w() === 'change' || (this.w() === 'from' && !this.dateish())) { const s = this.i; this.eatW('change'); if (this.eatW('from')) { const a = this.expr(0); if (this.eatW('to')) return { t: 'change', a, b: this.expr(0) }; } this.i = s; }
    // <unit> until | since | between
    let unit: UnitDef | 'work' | 'ymd' | null = null; const u = this.unitAt();
    if (['working', 'work', 'business'].includes(this.w()) && ['day', 'days'].includes(this.w(1))) { unit = 'work'; this.i += 2; }
    else if (['workdays', 'weekdays', 'workday'].includes(this.w())) { unit = 'work'; this.i++; }
    else if (['time', 'age'].includes(this.w())) { unit = 'ymd'; this.i++; if (this.eatW('of', 'since')) return { t: 'span', from: this.expr(0), to: null, unit, dir: 'since' }; }
    else if (u && u.group === 'Time' && ['until', 'till', 'til', 'to', 'before', 'since', 'after', 'between', 'from', 'left'].includes(this.w(1))) { unit = u; this.i++; }
    else if (['until', 'since'].includes(this.w())) unit = 'ymd';
    if (unit) {
      this.eatW('left');
      if (this.eatW('until', 'till', 'til', 'to', 'before')) return { t: 'span', from: null, to: this.expr(0), unit, dir: 'until' };
      if (this.eatW('since', 'after')) return { t: 'span', from: this.expr(0), to: null, unit, dir: 'since' };
      if (this.eatW('between')) { const a = this.expr(4); if (!this.eatW('and') && !this.eatOp('and')) this.fail('Write “between … and …”'); return { t: 'span', from: a, to: this.expr(4), unit, dir: 'between' }; }
      if (this.eatW('from')) { const a = this.expr(0); if (!this.eatW('to', 'until', 'till')) this.fail('Write “from … to …”'); return { t: 'span', from: a, to: this.expr(0), unit, dir: 'between' }; }
      this.i = save;
    }
    if (['weekday', 'day'].includes(this.w()) && (this.w(1) === 'of' || this.w(1) === 'is') || (this.w() === 'day' && this.w(1) === 'was')) { this.i += 2; return { t: 'conv', a: this.expr(0), to: { k: 'weekday' } }; }
    if (this.w() === 'week' && this.w(1) === 'of') { this.i += 2; return { t: 'conv', a: this.expr(0), to: { k: 'week' } }; }
    this.i = save; while (this.toks[this.i + 1] && this.eatW('what', 'whats', 'is', 'the', 'calculate')) { /* */ }
    return null;
  }
  dateish() { const t = this.peek(); return t?.t === 'date' || t?.t === 'time'; }

  conversions(a: Node): Node {
    for (;;) {
      const w = this.w();
      if (w === 'is' && (this.w(1) === 'what' || this.cur)) { // "50 is what % of 200", "20 is 10% of what"
        const s = this.i; this.i++;
        if (this.eatW('what')) { if (!this.eatOp('%')) this.eatW('percent'); if (!this.eatW('of')) this.fail('Write “50 is what % of 200”'); a = { t: 'asPct', a, b: this.expr(0) }; continue; }
        const p = this.unary(); if (p.t === 'pct' && this.eatW('of') && this.eatW('what')) { a = { t: 'whole', part: a, pct: p }; continue; } this.i = s; return a;
      }
      if (!['in', 'to', 'as', 'into'].includes(w)) return a;
      this.i++; this.eatW('a', 'an', 'the');
      if ((this.op() === '%' || ['percent', 'percentage'].includes(this.w()))) { this.i++; if (this.eatW('of')) a = { t: 'asPct', a, b: this.expr(0) }; else a = { t: 'conv', a, to: { k: 'pct' } }; continue; }
      a = { t: 'conv', a, to: this.target() };
    }
  }
  target(): Target {
    const w = this.w(); if (!this.cur) this.fail('Into which unit?', this.toks[this.i - 1]);
    if (BASES[w]) { this.i++; return { k: 'base', base: BASES[w] }; }
    if (['fraction', 'fractions'].includes(w)) { this.i++; return { k: 'frac' }; } if (['scientific', 'sci'].includes(w)) { this.i++; this.eatW('notation'); return { k: 'sci' }; } if (['roman'].includes(w)) { this.i++; this.eatW('numerals', 'number'); return { k: 'roman' }; }
    if (['weekday', 'weekdays'].includes(w)) { this.i++; return { k: 'weekday' }; } if (w === 'date') { this.i++; return { k: 'date' }; } if (w === 'week' && this.w(1) === 'number') { this.i += 2; return { k: 'week' }; }
    const u = this.unit(true); if (!u) this.fail(this.cur!.t === 'word' ? `“${this.cur!.text}” is not a unit I know` : 'A unit belongs here');
    const us = [u[0].u]; if (u.length === 1 && u[0].p === 1) while (true) { const s = this.i; if (!this.eatW('and')) this.eatOp(','); const n = this.unitAt(); if (n && sameDims(n.dims, us[0].dims)) { us.push(n); this.i++; } else { this.i = s; break; } }
    return us.length > 1 ? { k: 'parts', us } : { k: 'unit', u };
  }
  /** km, km/h, m^2, kg·m/s², € per hour */
  unit(alone = false): Unit | null {
    const first = this.unitAt(); if (!first) return null; this.i++; const u: Unit = [{ u: first, p: 1 }];
    const power = (part: { p: number }) => { const o = this.op(); if (o === '^2' || o === '^3') { this.i++; part.p *= +o[1]; return; } if (o === '^') { const n = this.peek(); const neg = n?.t === 'op' && n.op === '-'; const t = this.peek(neg ? 2 : 1); if (t?.t === 'num' && 'n' in (t.v as any) && (t.v as any).d === 1n && (t.v as any).n < 10n) { this.i += neg ? 3 : 2; part.p *= (neg ? -1 : 1) * Number((t.v as any).n); } } };
    power(u[0]);
    for (;;) {
      const o = this.op(); const per = this.w() === 'per'; const div = o === '/' || per;
      if (!div && !(o === '*' && alone)) break; const n = this.unitAt(1); if (!n || (this.toks[this.i + 1].t === 'word' && ['in', 'to', 'as'].includes(this.w(1)))) { if (per) { this.i++; this.fail('Per what?'); } break; }
      this.i += 2; const part = { u: n, p: div ? -1 : 1 }; power(part); u.push(part);
    }
    return u;
  }

  /** 0 or, 1 xor, 2 and, 3 shift, 4 sum, 5 product */
  expr(min: number): Node { return this.more(this.unary(), min); }
  more(a: Node, min: number): Node {
    for (;;) {
      const o = this.op() || ''; const w = this.w(); let lv = -1, op = '';
      if (o === 'or' || w === 'or') [lv, op] = [0, 'or']; else if (w === 'xor') [lv, op] = [1, 'xor']; else if (o === 'and' || w === 'and') [lv, op] = [2, 'and'];
      else if (o === '<<' || o === '>>') [lv, op] = [3, o]; else if (o === '+' || o === '-') [lv, op] = [4, o]; else if (w === 'plus') [lv, op] = [4, '+']; else if (w === 'minus') [lv, op] = [4, '-'];
      else if (o === '*' || o === '/') [lv, op] = [5, o]; else if (w === 'times') [lv, op] = [5, '*']; else if (w === 'mod') [lv, op] = [5, 'mod']; else if (w === 'divided' && this.w(1) === 'by') { this.i++; [lv, op] = [5, '/']; }
      else if (w === 'x' && !this.o.graph && this.i + 1 < this.toks.length) [lv, op] = [5, '*'];
      else if (['of', 'off', 'on', 'without', 'per'].includes(w)) [lv, op] = [5, w === 'per' ? '/' : w];
      else if (o === '^' || o === '^2' || o === '^3') { a = this.power(a); continue; }
      else if (this.starts()) { if (min > 5) return a; a = { t: 'bin', op: a.t === 'date' && this.cur!.t === 'time' ? 'join' : '*', a, b: this.unary() } as Node; if ((a as any).op === 'join') a = { t: 'join', a: (a as any).a, b: (a as any).b }; continue; }
      if (lv < 0 || lv < min) return a;
      const t = this.cur; this.i++; if (!this.cur) this.fail('Something is missing at the end', t);
      a = { t: 'bin', op, a, b: this.expr(lv + 1) };
    }
  }
  /** Can a value start here? Then it is a product without a sign: 2 pi, 3(4 + 1). */
  starts(): boolean {
    const t = this.cur; if (!t) return false; if (t.t === 'num' || t.t === 'date') return this.o.graph ? t.t === 'num' && this.toks[this.i - 1]?.t !== 'num' : t.t === 'date' ? false : this.toks[this.i - 1]?.text === ')';
    if (t.t === 'time') return this.toks[this.i - 1]?.t === 'date' || ['today', 'tomorrow', 'yesterday'].includes(this.w(-1));
    if (t.t === 'name' || t.t === 'ref') return true; if (t.t === 'op') return t.op === '(' || t.op === '√' || t.op === '∛';
    if (t.t === 'word') { const w = t.w.toLowerCase(); return FUNCS.includes(w) || CONSTS.includes(w) || (!!this.o.graph && (w === 'x' || !!this.o.params?.includes(w) || this.glued(t.w))); }
    return false;
  }
  /** In graphs "ax" is a times x. */
  glued(w: string) { return w.length > 1 && [...w.toLowerCase()].every((c) => c === 'x' || !!this.o.params?.includes(c)); }

  unary(): Node {
    if (this.op() === '-') { this.i++; return { t: 'neg', a: this.unary() }; } if (this.op() === '+') { this.i++; return this.unary(); }
    if (this.op() === 'not' || (this.w() === 'not' && this.cur)) { this.i++; return { t: 'call', fn: 'not', args: [this.unary()] }; }
    if (this.op() === '√' || this.op() === '∛') { const fn = this.op() === '√' ? 'sqrt' : 'cbrt'; this.i++; return this.postfix({ t: 'call', fn, args: [this.op() === '(' ? this.atom() : this.power(this.atom())] }); }
    return this.power(this.postfix(this.atom()));
  }
  power(a: Node): Node {
    const o = this.op(); if (o === '^2' || o === '^3') { this.i++; return this.power(this.postfix({ t: 'bin', op: '^', a, b: { t: 'num', v: int(+o[1]) } })); }
    if (o === '^') { this.i++; if (!this.cur) this.fail('To which power?', this.toks[this.i - 1]); return this.postfix({ t: 'bin', op: '^', a, b: this.unary() }); }
    return a;
  }
  postfix(a: Node): Node {
    for (;;) {
      if (!this.o.graph && a.t !== 'q' && a.t !== 'date' && a.t !== 'time' && a.t !== 'day' && this.toks[this.i - 1]?.t !== 'num' && this.unitAt() && this.w() && this.isInch(0) && !this.isTo(1) && this.op(1) !== '(') { a = { t: 'q', a, u: this.unit()! }; continue; }
      if (this.op() === '!') { this.i++; a = { t: 'fact', a }; continue; }
      if (this.op() === '%' || this.op() === '‰' || (this.w() === 'percent' && !this.o.graph)) { const mille = this.op() === '‰'; this.i++; a = { t: 'pct', a: mille ? { t: 'bin', op: '/', a, b: { t: 'num', v: int(10) } } : a }; continue; }
      return a;
    }
  }
  /** A number with what belongs to it: 5k, 3 million, €20, 5 ft 3 in, 60 km/h. */
  number(): Node {
    const t = this.cur as Tok & { t: 'num' }; this.i++; let a: Node = { t: 'num', v: t.v, base: t.base };
    if (this.o.graph) return a;
    const g = this.cur; const glued = g && g.s === t.e; const w = g?.t === 'word' ? g.w : ''; const sc = w && !(w === 'm') && (w === 'M' || w === 'k' || w === 'K' || w.length > 1) ? SCALE[w === 'M' ? 'm' : w.toLowerCase()] : undefined;
    if (sc && (glued || w.length > 1 || w === 'M' || w === 'k')) { this.i++; a = { t: 'bin', op: '*', a, b: { t: 'num', v: int(sc) } }; }
    if (HALVES[w.toLowerCase()] && ['third', 'quarter', 'half'].includes(w.toLowerCase())) { this.i++; const [n, d] = HALVES[w.toLowerCase()]; a = { t: 'bin', op: '*', a, b: { t: 'bin', op: '/', a: { t: 'num', v: int(n) }, b: { t: 'num', v: int(d) } } }; }
    if (['quarters', 'thirds', 'halves'].includes(w.toLowerCase())) { this.i++; a = { t: 'bin', op: '/', a, b: { t: 'num', v: int(w[0] === 'q' ? 4 : w[0] === 't' ? 3 : 2) } }; }
    return a;
  }
  isTo(k: number) { return ['until', 'since', 'between'].includes(this.w(k)); }
  isInch(k: number) { // is the "in" at k an inch, not the word?
    if (this.w(k) !== 'in') return true; const n = this.toks[this.i + k + 1]; if (!n) return true; if (n.t === 'op') return n.op !== '%'; if (n.t === 'word') return ['in', 'to', 'as', 'into', 'and', 'x', 'per', 'plus', 'minus', 'times'].includes(n.w.toLowerCase()); return n.t === 'num' && false;
  }
  atom(): Node {
    const t = this.cur; if (!t) this.fail('Something is missing at the end', this.toks[this.toks.length - 1]);
    if (t.t === 'num') {
      let a = this.number(); const u = this.unitAt(); const w = this.w();
      if (u && this.isInch(0) && !(w === 'min' && this.op(1) === '(')) {
        const un = this.unit()!; a = { t: 'q', a, u: un };
        // 5 ft 3 in, 1 h 30 min
        while (un.length === 1 && un[0].p === 1 && this.cur?.t === 'num') { const s = this.i; const b = this.number(); const u2 = this.unitAt(); if (u2 && this.isInch(0) && sameDims(u2.dims, dimsOf(un)) && u2 !== un[0].u) { this.i++; a = { t: 'bin', op: '+', a, b: { t: 'q', a: b, u: [{ u: u2, p: 1 }] } }; } else { this.i = s; break; } }
        if (un[0].u.group === 'Time' && this.w() === 'ago') { this.i++; return { t: 'bin', op: '-', a: { t: 'day', w: ['h', 'min', 's'].includes(un[0].u.id) ? 'now' : 'today' }, b: a }; }
        if (un[0].u.group === 'Time' && this.w() === 'from' && ['now', 'today', 'tomorrow'].includes(this.w(1))) { this.i++; return { t: 'bin', op: '+', a: this.atom(), b: a }; }
        if (un[0].u.group === 'Time' && ['from', 'after', 'before'].includes(this.w())) { const op = this.w() === 'before' ? '-' : '+'; this.i++; return { t: 'bin', op, a: this.expr(5), b: a }; }
      }
      return a;
    }
    if (t.t === 'unit' && t.u.money && this.peek()?.t === 'num') { this.i++; const a = this.number(); const u: Unit = [{ u: t.u, p: 1 }]; while ((this.w() === 'per' || this.op() === '/') && this.unitAt(1)) { u.push({ u: this.unitAt(1)!, p: -1 }); this.i += 2; } return { t: 'q', a, u }; }
    if (t.t === 'date') { this.i++; return { t: 'date', y: t.y, m: t.m, d: t.d }; }
    if (t.t === 'time') { this.i++; return { t: 'time', sec: t.sec }; }
    if (t.t === 'name') { this.i++; return { t: 'name', name: t.name }; }
    if (t.t === 'ref') { this.i++; if ((this.op() === ':' || this.op() === '..') && this.peek()?.t === 'ref') { const b = this.peek() as any; this.i += 2; return { t: 'range', a: t.n, b: b.n }; } return { t: 'ref', n: t.n }; }
    if (t.t === 'op' && t.op === '(') { this.i++; const a = this.top(); if (!this.eatOp(')')) { if (this.cur) this.done(a); /* a bracket left open at the end closes itself */ } return a; }
    if (t.t === 'word') {
      const w = t.w.toLowerCase(); const g = !!this.o.graph;
      if (g && w === 'x') { this.i++; return { t: 'x' }; } if (g && this.o.params?.includes(w)) { this.i++; return { t: 'name', name: w }; }
      if (g && this.glued(t.w)) { this.i++; return [...w].map<Node>((c) => (c === 'x' ? { t: 'x' } : { t: 'name', name: c })).reduce((a, b) => ({ t: 'bin', op: '*', a, b })); }
      if (this.op(1) !== '(' && !g) {
        if (AGGS[w]) { this.i++; return { t: 'agg', fn: AGGS[w] }; } if (['ans', 'answer', 'prev', 'previous', 'result', 'that'].includes(w)) { this.i++; return { t: 'prev' }; }
        if (['today', 'now', 'tomorrow', 'yesterday'].includes(w)) { this.i++; return { t: 'day', w: w as any }; }
        if (['next', 'last', 'this'].includes(w) && dowOf(this.w(1)) >= 0) { const dow = dowOf(this.w(1)); this.i += 2; return { t: 'weekday', dow, how: w as any }; }
        if (['next', 'last'].includes(w) && this.unitAt(1)?.group === 'Time') { const u = this.unitAt(1)!; this.i += 2; return { t: 'bin', op: w === 'next' ? '+' : '-', a: { t: 'day', w: 'today' }, b: { t: 'q', a: { t: 'num', v: int(1) }, u: [{ u, p: 1 }] } }; }
        if (dowOf(w) >= 0 && w.length > 3) { this.i++; return { t: 'weekday', dow: dowOf(w), how: 'next' }; }
        if (HALVES[w]) { this.i++; this.eatW('of'); const [n, d] = HALVES[w]; return { t: 'bin', op: '*', a: { t: 'bin', op: '/', a: { t: 'num', v: int(n) }, b: { t: 'num', v: int(d) } }, b: this.expr(6) }; }
        if ((w === 'a' || w === 'an' || w === 'one') && this.unitAt(1)) { this.i++; const u = this.unit()!; return { t: 'q', a: { t: 'num', v: int(1) }, u }; }
      }
      if (FUNCS.includes(w)) {
        this.i++; if (this.op() === '(') { this.i++; const args: Node[] = []; if (this.op() !== ')') do args.push(this.top()); while (this.eatOp(',') || this.eatOp(';')); if (!this.eatOp(')') && this.cur) this.fail('A bracket is not closed'); return { t: 'call', fn: w, args }; }
        if (this.op() === '^' || this.op() === '^2' || this.op() === '^3') { // sin² x
          const p: Node = this.op() === '^' ? (this.i++, this.atom()) : { t: 'num', v: int(+this.op()[1]) }; if (this.op()[0] === '^') this.i++; return { t: 'bin', op: '^', a: { t: 'call', fn: w, args: [this.argument(t)] }, b: p };
        }
        return { t: 'call', fn: w, args: [this.argument(t)] };
      }
      if (CONSTS.includes(w)) { this.i++; return { t: 'const', w }; }
      if (this.unitAt()) this.fail(`How many ${this.unitAt()!.many}?`); this.fail(`“${t.w}” is not a name, unit or function I know`);
    }
    if (t.t === 'unit') this.fail(`How many ${t.u.many}?`);
    this.fail(t.text === ')' ? 'Something is missing before the bracket' : `Something is missing before “${t.text}”`);
  }
  /** sin 30, sqrt 2x: the argument without brackets reaches as far as the product without signs. */
  argument(t: Tok): Node { if (!this.cur) this.fail(`${t.text} of what?`, t); let a = this.unary(); while (this.starts() && !(this.cur!.t === 'word' && FUNCS.includes(this.w())) && this.op() !== '(') a = { t: 'bin', op: '*', a, b: this.unary() }; return a; }
}
export const parse = (src: string, o: ParseOptions = {}, from = 0): Node => { const toks = lex(src, o, from); const p = new Parser(toks, o); if (!p.toks.length) throw new CalcError('Nothing to work out'); return p.line(); };
/** A line that starts with − on its own, with nothing above to take away from. */
export const parseAlone = (toks: Tok[], o: ParseOptions = {}): Node | null => { const p = new Parser(toks, o); if (p.op() !== '-' && p.op() !== '+') return null; try { return p.done(p.top()); } catch { return null; } };
export const parseTokens = (toks: Tok[], o: ParseOptions = {}): Node => new Parser(toks, o).line();

// Works out all formulas: who needs whom, in which order, circles, and results that fill several cells.
import { Area, CYCLE, CellError, DIV0, Lambda, MAX_COLS, MAX_ROWS, Matrix, NUM, REF, VALUE, cellName, err, inRect, isErr, keyOf, meets, tidy, type Rect, type Scalar, type Value } from './core';
import { CH, cellAt, used, type Book, type Cell, type Sheet } from './book';
import { ParseError, parse, type Ast, type RefTok } from './parse';
import { FNS, callFn } from './fn';
import { textToNumber } from './input';

export interface Env { name: string; v: Value; up: Env | null }
export interface Ctx { calc: Calc; st: State; r: number; c: number; env: Env | null }
interface Dep { st: State; r1: number; c1: number; r2: number; c2: number; one: boolean }
interface RangeDep extends Rect { nodes: Set<Node>; pass: number }
export class Node {
  state: 0 | 1 | 2 = 0; value: Scalar = null; spill: Matrix | null = null; want: Rect | null = null; ast: Ast | null = null; bad: CellError | null = null; deps: Dep[] = []; live = false; i = 0;
  constructor(public st: State, public r: number, public c: number, public f: string) {}
}
export class State {
  nodes = new Map<number, Node>(); cellDeps = new Map<number, Set<Node>>(); ranges = new Map<string, RangeDep>(); byCol = new Map<number, Set<RangeDep>>(); wide = new Set<RangeDep>(); spills = new Map<number, Node>(); spillers = new Set<Node>(); blocked = new Set<Node>(); dirtyCols = new Map<number, Set<Node>>();
  constructor(public sheet: Sheet) {}
}
const asts = new Map<string, { ast: Ast | null; bad: CellError | null }>();
function treeOf(f: string) { let a = asts.get(f); if (!a) { try { a = { ast: parse(f), bad: null }; } catch (e) { a = { ast: null, bad: err('#ERROR!', e instanceof ParseError ? e.message : 'This formula cannot be read.') }; } if (asts.size > 60000) asts.clear(); asts.set(f, a); } return a; }

export class Calc {
  book: Book | null = null; states = new Map<string, State>(); byName = new Map<string, State>(); names = new Map<string, string>(); version = 0; private dirty = new Set<Node>(); private pass = 0; private live = new Set<Node>(); cache = new Map<string, any>(); private rounds = 0;
  constructor(book?: Book) { if (book) this.update(book); }

  update(next: Book, force = false) {
    const old = this.book; if (old === next && !force) return; this.book = next; this.pass++; this.cache.clear();
    const shape = (b: Book) => b.sheets.map((s) => `${s.id}|${s.name}`).join('\n'); const fresh = !old || old.names !== next.names || shape(old) !== shape(next);
    const changed: [State, number, number][] = [];
    if (fresh) { this.byName.clear(); this.names.clear(); for (const n of next.names) this.names.set(n.name.toLowerCase(), n.to); for (const id of [...this.states.keys()]) if (!next.sheets.some((s) => s.id === id)) { this.states.get(id)!.nodes.forEach((n) => { this.live.delete(n); this.dirty.delete(n); }); this.states.delete(id); } }
    const add: Node[] = [], was = new Map<State, Sheet | null>();
    for (const s of next.sheets) { let st = this.states.get(s.id); if (!st) { st = new State(s); this.states.set(s.id, st); was.set(st, null); } else { was.set(st, st.sheet); st.sheet = s; } if (fresh) this.byName.set(s.name.toLowerCase(), st); }
    for (const [st, o] of was) this.diff(o, st.sheet, (r, c, a, b) => {
      if (a?.f !== b?.f) { const k = keyOf(r, c); const n = st.nodes.get(k); if (n) this.drop(n); if (b?.f !== undefined) { const m = new Node(st, r, c, b.f); st.nodes.set(k, m); add.push(m); } changed.push([st, r, c]); } else if (b?.f === undefined && a?.v !== b?.v) changed.push([st, r, c]);
    });
    if (fresh) { for (const st of this.states.values()) { st.cellDeps.clear(); st.ranges.clear(); st.byCol.clear(); st.wide.clear(); } for (const st of this.states.values()) for (const n of st.nodes.values()) { this.bind(n); this.markNode(n, null); } }
    else { add.forEach((n) => { this.bind(n); this.markNode(n, null); }); this.spread(changed); }
    for (const [st, o] of was) if (o && (o.filter?.hide !== st.sheet.filter?.hide || o.hideR !== st.sheet.hideR)) for (const q of this.states.values()) for (const n of q.nodes.values()) if (/\b(SUBTOTAL|AGGREGATE)\(/i.test(n.f)) this.spreadNode(n);
    this.live.forEach((n) => { if (n.state !== 1) this.spreadNode(n); });
    this.run(); this.version++;
  }
  /** Works out the formulas with today's date or chance in them again. */
  refresh() { this.pass++; this.cache.clear(); this.live.forEach((n) => this.spreadNode(n)); this.run(); this.version++; }
  /** The clock went on: only formulas with NOW, or with TODAY on a new day, change. */
  tick(day: boolean): boolean { const l = [...this.live].filter((n) => /\bNOW\(/i.test(n.f) || (day && /\bTODAY\(/i.test(n.f))); if (!l.length) return false; this.pass++; this.cache.clear(); l.forEach((n) => this.spreadNode(n)); this.run(); this.version++; return true; }
  get hasLive() { return this.live.size > 0; }

  private diff(a: Sheet | null, b: Sheet, f: (r: number, c: number, x: Cell | undefined, y: Cell | undefined) => void) {
    const n = Math.max(a?.cells.length ?? 0, b.cells.length);
    for (let i = 0; i < n; i++) { const p = a?.cells[i], q = b.cells[i]; if (p === q) continue; for (let j = 0; j < CH; j++) { const x = p?.[j], y = q?.[j]; if (x === y) continue; const m = Math.max(x?.length ?? 0, y?.length ?? 0); for (let c = 0; c < m; c++) if (x?.[c] !== y?.[c]) f(i * CH + j, c, x?.[c], y?.[c]); } }
  }
  private drop(n: Node) { this.unbind(n); n.st.nodes.delete(keyOf(n.r, n.c)); this.dirty.delete(n); this.live.delete(n); this.clean(n); this.setSpill(n, null); n.st.blocked.delete(n); }
  private bind(n: Node) {
    const t = treeOf(n.f); n.ast = t.ast; n.bad = t.bad; n.deps = []; n.live = false; if (!n.ast) return; const seen = new Set<string>();
    const walk = (a: Ast, own: State | null): void => {
      switch (a.t) {
        case 'ref': { const st = a.ref.sheet === undefined ? own : this.byName.get(a.ref.sheet.toLowerCase()); if (st && !a.ref.dead) { const k = `${st.sheet.id}|${a.ref.r1}|${a.ref.c1}|${a.ref.r2}|${a.ref.c2}`; if (!seen.has(k)) { seen.add(k); n.deps.push({ st, r1: a.ref.r1, c1: a.ref.c1, r2: a.ref.r2, c2: a.ref.c2, one: a.ref.kind === 'cell' }); } if (a.ref.spill) n.live = true; } return; }
        case 'name': { const k = a.name.toLowerCase(), to = this.names.get(k); if (to !== undefined && !seen.has('n:' + k)) { seen.add('n:' + k); const x = treeOf(to); if (x.ast) walk(x.ast, own); } return; }
        case 'call': if (FNS.get(a.fn)?.live) n.live = true; if (this.names.has(a.fn.toLowerCase())) walk({ t: 'name', name: a.fn }, own); a.args.forEach((x) => walk(x, own)); return;
        case 'invoke': walk(a.f, own); a.args.forEach((x) => walk(x, own)); return;
        case 'bin': walk(a.a, own); walk(a.b, own); if (a.op === ':') n.live = true; return;
        case 'neg': case 'pos': case 'pct': case 'at': walk(a.a, own); return;
        case 'arr': a.rows.forEach((r) => r.forEach((x) => walk(x, own))); return;
      }
    };
    walk(n.ast, n.st); if (n.live) this.live.add(n); else this.live.delete(n);
    for (const d of n.deps) {
      if (d.one) { const k = keyOf(d.r1, d.c1); let s = d.st.cellDeps.get(k); if (!s) d.st.cellDeps.set(k, (s = new Set())); s.add(n); continue; }
      const k = `${d.r1},${d.c1},${d.r2},${d.c2}`; let g = d.st.ranges.get(k);
      if (!g) { g = { r1: d.r1, c1: d.c1, r2: d.r2, c2: d.c2, nodes: new Set(), pass: 0 }; d.st.ranges.set(k, g); if (d.c2 - d.c1 > 40) d.st.wide.add(g); else for (let c = d.c1; c <= d.c2; c++) { let s = d.st.byCol.get(c); if (!s) d.st.byCol.set(c, (s = new Set())); s.add(g); } } g.nodes.add(n);
    }
  }
  private unbind(n: Node) {
    for (const d of n.deps) {
      if (d.one) { const k = keyOf(d.r1, d.c1), s = d.st.cellDeps.get(k); s?.delete(n); if (s && !s.size) d.st.cellDeps.delete(k); continue; }
      const k = `${d.r1},${d.c1},${d.r2},${d.c2}`, g = d.st.ranges.get(k); if (!g) continue; g.nodes.delete(n); if (!g.nodes.size) { d.st.ranges.delete(k); d.st.wide.delete(g); if (d.c2 - d.c1 <= 40) for (let c = d.c1; c <= d.c2; c++) d.st.byCol.get(c)?.delete(g); }
    }
    n.deps = [];
  }
  private clean(n: Node) { n.state = 0; n.st.dirtyCols.get(n.c)?.delete(n); }
  private markNode(n: Node, queue: [State, number, number][] | null) {
    if (n.state !== 0) return; n.state = 1; this.dirty.add(n); let s = n.st.dirtyCols.get(n.c); if (!s) n.st.dirtyCols.set(n.c, (s = new Set())); s.add(n);
    if (queue) { queue.push([n.st, n.r, n.c]); if (n.spill) for (let i = 0; i < n.spill.rows; i++) for (let j = 0; j < n.spill.cols; j++) if (i || j) queue.push([n.st, n.r + i, n.c + j]); }
  }
  private spreadNode(n: Node) { const q: [State, number, number][] = []; this.markNode(n, q); this.spread(q); }
  private spread(q: [State, number, number][]) {
    let ops = 0; const pass = ++this.pass;
    for (let i = 0; i < q.length; i++) {
      const [st, r, c] = q[i], k = keyOf(r, c); const own = st.nodes.get(k); if (own) this.markNode(own, q);
      st.cellDeps.get(k)?.forEach((n) => this.markNode(n, q)); const see = (g: RangeDep) => { ops++; if (g.pass !== pass && inRect(g, r, c)) { g.pass = pass; g.nodes.forEach((n) => this.markNode(n, q)); } };
      st.byCol.get(c)?.forEach(see); st.wide.forEach(see); const s = st.spills.get(k); if (s) this.markNode(s, q); st.blocked.forEach((n) => { if (n.want && inRect(n.want, r, c)) this.markNode(n, q); });
      if (ops > 4e7) { for (const x of this.states.values()) x.nodes.forEach((n) => this.markNode(n, null)); return; }
    }
  }
  private run() { for (this.rounds = 0; this.dirty.size && this.rounds < 60; this.rounds++) { const l = [...this.dirty]; this.dirty.clear(); this.cache.clear(); for (const n of l) if (n.state === 1) this.solve(n); } for (const n of this.dirty) this.clean(n); this.dirty.clear(); }
  private nextDep(n: Node): Node | null {
    for (; n.i < n.deps.length; n.i++) {
      const d = n.deps[n.i];
      if (d.one) { const m = d.st.nodes.get(keyOf(d.r1, d.c1)); if (m && m.state) return m; continue; }
      if (!d.st.dirtyCols.size) continue; const look = (s: Set<Node> | undefined) => { if (s) for (const m of s) if (m.r >= d.r1 && m.r <= d.r2) return m; return null; };
      if (d.c2 - d.c1 > d.st.dirtyCols.size) { for (const [c, s] of d.st.dirtyCols) if (c >= d.c1 && c <= d.c2) { const m = look(s); if (m) return m; } } else for (let c = d.c1; c <= d.c2; c++) { const m = look(d.st.dirtyCols.get(c)); if (m) return m; }
    }
    return null;
  }
  private solve(root: Node) {
    const stack = [root]; root.state = 2; root.i = 0;
    while (stack.length) {
      const n = stack[stack.length - 1]; const d = this.nextDep(n);
      if (d?.state === 2) { let i = stack.lastIndexOf(d); if (i < 0) i = stack.length - 1; for (const m of stack.splice(i)) { this.clean(m); this.setSpill(m, null); m.value = CYCLE; } continue; }
      if (d) { d.state = 2; d.i = 0; stack.push(d); continue; }
      this.work(n); this.clean(n); stack.pop();
    }
  }
  private work(n: Node) {
    let v: Value; if (!n.ast) v = n.bad!; else try { v = this.deref(this.eval(n.ast, { calc: this, st: n.st, r: n.r, c: n.c, env: null })); } catch (e) { v = isErr(e) ? e : e instanceof RangeError ? err('#NUM!', 'This is too much to work out.') : (console.error(e), VALUE); }
    if (v instanceof Lambda) v = err('#CALC!', 'A LAMBDA needs values: put them in brackets after it.'); if (v instanceof Matrix && v.data.length === 1) v = v.data[0];
    if (v instanceof Matrix) { if (!v.data.length) { this.setSpill(n, null); n.value = err('#CALC!', 'The result is empty.'); return; } this.setSpill(n, v); } else { this.setSpill(n, null); n.value = typeof v === 'number' && !Number.isFinite(v) ? NUM : (v as Scalar); }
  }
  private setSpill(n: Node, m: Matrix | null) {
    const st = n.st, old = n.spill; if (!m && !old && !n.want) return; let bad: CellError | null = null; st.blocked.delete(n); n.want = null;
    if (m) {
      const on = { r1: n.r, c1: n.c, r2: n.r + m.rows - 1, c2: n.c + m.cols - 1 }; n.want = on;
      if (on.r2 >= MAX_ROWS || on.c2 >= MAX_COLS) bad = err('#SPILL!', 'The result does not fit on the sheet.');
      else out: for (let i = 0; i < m.rows; i++) for (let j = 0; j < m.cols; j++) { if (!i && !j) continue; const x = cellAt(st.sheet, n.r + i, n.c + j), o = st.spills.get(keyOf(n.r + i, n.c + j)); if ((x && (x.f !== undefined || (x.v !== undefined && x.v !== ''))) || (o && o !== n)) { bad = err('#SPILL!', `${cellName(n.r + i, n.c + j)} is in the way: this result needs ${m.rows} rows and ${m.cols} columns of empty cells.`); break out; } }
      if (bad) { st.blocked.add(n); m = null; }
    }
    const moved: [State, number, number][] = [];
    if (old) for (let i = 0; i < old.rows; i++) for (let j = 0; j < old.cols; j++) if (i || j) { const k = keyOf(n.r + i, n.c + j); if (st.spills.get(k) === n) st.spills.delete(k); if (!m || i >= m.rows || j >= m.cols || m.at(i, j) !== old.at(i, j)) moved.push([st, n.r + i, n.c + j]); }
    n.spill = m; if (m) { st.spillers.add(n); for (let i = 0; i < m.rows; i++) for (let j = 0; j < m.cols; j++) if (i || j) { st.spills.set(keyOf(n.r + i, n.c + j), n); if (!old || i >= old.rows || j >= old.cols) moved.push([st, n.r + i, n.c + j]); } n.value = m.data[0]; } else { st.spillers.delete(n); if (bad) n.value = bad; }
    if (moved.length) { const q: [State, number, number][] = []; for (const [s, r, c] of moved) { const k = keyOf(r, c); s.cellDeps.get(k)?.forEach((x) => { if (x !== n) this.markNode(x, q); }); const see = (g: RangeDep) => { if (inRect(g, r, c)) g.nodes.forEach((x) => { if (x !== n) this.markNode(x, q); }); }; s.byCol.get(c)?.forEach(see); s.wide.forEach(see); } if (q.length) this.spread(q); }
  }

  // ---- reading
  at(st: State, r: number, c: number): Scalar {
    const x = cellAt(st.sheet, r, c);
    if (x) { if (x.f !== undefined) { const n = st.nodes.get(keyOf(r, c)); if (!n) return null; if (n.state === 1) this.solve(n); else if (n.state === 2) return CYCLE; return n.value; } if (x.v !== undefined) return x.v; }
    if (st.spills.size) { const n = st.spills.get(keyOf(r, c)); if (n?.spill) return n.spill.at(r - n.r, c - n.c); } return null;
  }
  value(id: string, r: number, c: number): Scalar { const st = this.states.get(id); return st ? this.at(st, r, c) : null; }
  /** The cell whose formula fills this one. */
  spillOwner(id: string, r: number, c: number): Node | null { return this.states.get(id)?.spills.get(keyOf(r, c)) ?? null; }
  node(id: string, r: number, c: number) { return this.states.get(id)?.nodes.get(keyOf(r, c)) ?? null; }
  extent(st: State): Rect { const u = { ...used(st.sheet) }; st.spillers.forEach((n) => { u.r2 = Math.max(u.r2, n.r + n.spill!.rows - 1); u.c2 = Math.max(u.c2, n.c + n.spill!.cols - 1); }); return u; }
  extentOf(id: string) { const st = this.states.get(id); return st ? this.extent(st) : { r1: 0, c1: 0, r2: -1, c2: -1 }; }
  /** An area cut to what is used, for whole columns and rows. */
  trim(a: Area): Area { if (a.r2 - a.r1 < 5000 && a.c2 - a.c1 < 200) return a; const st = this.states.get(a.sheet); if (!st) return a; const e = this.extent(st); return new Area(a.sheet, a.r1, a.c1, Math.max(a.r1, Math.min(a.r2, e.r2)), Math.max(a.c1, Math.min(a.c2, e.c2))); }
  each(a: Area, f: (v: Scalar, r: number, c: number) => void) {
    const st = this.states.get(a.sheet); if (!st) return; const cells = st.sheet.cells, r2 = Math.min(a.r2, cells.length * CH - 1);
    for (let r = a.r1; r <= r2; r++) { const ch = cells[(r / CH) | 0]; if (!ch) { r += CH - (r % CH) - 1; continue; } const row = ch[r % CH]; if (!row) continue; const c2 = Math.min(a.c2, row.length - 1); for (let c = a.c1; c <= c2; c++) { const x = row[c]; if (!x) continue; if (x.f !== undefined) f(this.at(st, r, c), r, c); else if (x.v !== undefined) f(x.v, r, c); } }
    if (st.spillers.size) for (const n of [...st.spillers]) { const m = n.spill; if (!m || !meets(a, { r1: n.r, c1: n.c, r2: n.r + m.rows - 1, c2: n.c + m.cols - 1 })) continue; for (let i = Math.max(0, a.r1 - n.r); i < m.rows && n.r + i <= a.r2; i++) for (let j = Math.max(0, a.c1 - n.c); j < m.cols && n.c + j <= a.c2; j++) if (i || j) f(m.at(i, j), n.r + i, n.c + j); }
  }
  read(a: Area): Matrix {
    const t = this.trim(a), k = `m${t.sheet}|${t.r1}|${t.c1}|${t.r2}|${t.c2}`; const had = this.cache.get(k); if (had) return had; const rows = t.r2 - t.r1 + 1, cols = t.c2 - t.c1 + 1; if (rows * cols > 5e6) throw err('#NUM!', 'This range is too large.');
    const d: Scalar[] = new Array(rows * cols).fill(null); this.each(t, (v, r, c) => { d[(r - t.r1) * cols + c - t.c1] = v; }); const m = new Matrix(rows, cols, d); if (rows * cols > 24) this.cache.set(k, m); return m;
  }
  deref(v: Value): Scalar | Matrix | Lambda { if (!(v instanceof Area)) return v; const st = this.states.get(v.sheet); if (!st) return REF; return v.one ? this.at(st, v.r1, v.c1) : this.read(v); }
  area(r: RefTok, ctx: Ctx): Area | CellError {
    if (r.dead) return REF; const st = r.sheet === undefined ? ctx.st : this.byName.get(r.sheet.toLowerCase()); if (!st) return err('#REF!', `There is no sheet called ${r.sheet}.`);
    if (r.spill) { const n = st.nodes.get(keyOf(r.r1, r.c1)); if (n?.state === 1) this.solve(n); if (!n?.spill) return n ? new Area(st.sheet.id, r.r1, r.c1, r.r1, r.c1) : err('#REF!', `${cellName(r.r1, r.c1)} has no result that fills several cells.`); return new Area(st.sheet.id, n.r, n.c, n.r + n.spill.rows - 1, n.c + n.spill.cols - 1); }
    return new Area(st.sheet.id, r.r1, r.c1, r.r2, r.c2);
  }

  // ---- working out
  eval(a: Ast, ctx: Ctx): Value {
    switch (a.t) {
      case 'lit': return a.v; case 'miss': return null; case 'ref': return this.area(a.ref, ctx);
      case 'name': return this.nameValue(a.name, ctx);
      case 'call': { const f = FNS.get(a.fn); if (f) return callFn(f, a.args, ctx); const l = this.lookEnv(a.fn, ctx) ?? (this.names.has(a.fn.toLowerCase()) ? this.nameValue(a.fn, ctx) : undefined); if (l instanceof Lambda) return this.apply(l, a.args.map((x) => this.eval(x, ctx)), ctx); return err('#NAME?', `There is no function called ${a.fn}.`); }
      case 'invoke': { const l = this.eval(a.f, ctx); if (isErr(l)) return l; if (!(l instanceof Lambda)) return err('#VALUE!', 'Only a LAMBDA can be called like this.'); return this.apply(l, a.args.map((x) => this.eval(x, ctx)), ctx); }
      case 'bin': if (a.op === ':') { const x = this.eval(a.a, ctx), y = this.eval(a.b, ctx); if (isErr(x)) return x; if (isErr(y)) return y; if (!(x instanceof Area) || !(y instanceof Area) || x.sheet !== y.sheet) return REF; return new Area(x.sheet, Math.min(x.r1, y.r1), Math.min(x.c1, y.c1), Math.max(x.r2, y.r2), Math.max(x.c2, y.c2)); } return this.pair(this.eval(a.a, ctx), this.eval(a.b, ctx), OPS[a.op]);
      case 'neg': return this.pair(this.eval(a.a, ctx), 0, (x) => { const n = toNum(x); return isErr(n) ? n : n === 0 ? 0 : -n; });
      case 'pos': return this.eval(a.a, ctx);
      case 'pct': return this.pair(this.eval(a.a, ctx), 0, (x) => { const n = toNum(x); return isErr(n) ? n : tidy(n / 100); });
      case 'at': { const v = this.eval(a.a, ctx); if (v instanceof Area && !v.one) { if (v.c1 === v.c2 && ctx.r >= v.r1 && ctx.r <= v.r2) return this.at(this.states.get(v.sheet)!, ctx.r, v.c1); if (v.r1 === v.r2 && ctx.c >= v.c1 && ctx.c <= v.c2) return this.at(this.states.get(v.sheet)!, v.r1, ctx.c); return VALUE; } return v instanceof Matrix ? v.data[0] : v; }
      case 'arr': return Matrix.of(a.rows.map((r) => r.map((x) => { const v = this.deref(this.eval(x, ctx)); return v instanceof Matrix ? v.data[0] : v instanceof Lambda ? VALUE : v; })));
    }
  }
  private lookEnv(name: string, ctx: Ctx): Value | undefined { const k = name.toLowerCase(); for (let e = ctx.env; e; e = e.up) if (e.name === k) return e.v; return undefined; }
  private depth = 0;
  private nameValue(name: string, ctx: Ctx): Value {
    const v = this.lookEnv(name, ctx); if (v !== undefined) return v; const to = this.names.get(name.toLowerCase()); if (to === undefined) return err('#NAME?', `Nothing here is called ${name}. Text needs "quotes".`); const t = treeOf(to); if (!t.ast) return t.bad!;
    if (this.depth > 60) return CYCLE; this.depth++; try { return this.eval(t.ast, { ...ctx, env: null }); } finally { this.depth--; }
  }
  apply(l: Lambda, args: Value[], ctx: Ctx): Value { if (args.length > l.params.length) return err('#VALUE!', `This LAMBDA takes ${l.params.length} values.`); let env: Env | null = l.env; l.params.forEach((p, i) => { env = { name: p, v: args[i] ?? null, up: env }; }); if (this.depth > 400) return err('#NUM!', 'This LAMBDA calls itself too often.'); this.depth++; try { return this.eval(l.body, { ...ctx, env }); } finally { this.depth--; } }
  pair(a: Value, b: Value, f: (x: Scalar, y: Scalar) => Scalar): Value {
    const x = this.deref(a), y = this.deref(b); if (x instanceof Lambda || y instanceof Lambda) return VALUE; if (!(x instanceof Matrix) && !(y instanceof Matrix)) return f(x, y);
    const p = x instanceof Matrix ? x : new Matrix(1, 1, [x]), q = y instanceof Matrix ? y : new Matrix(1, 1, [y]); const rows = Math.max(p.rows, q.rows), cols = Math.max(p.cols, q.cols);
    return Matrix.make(rows, cols, (r, c) => { const pr = p.rows === 1 ? 0 : r, pc = p.cols === 1 ? 0 : c, qr = q.rows === 1 ? 0 : r, qc = q.cols === 1 ? 0 : c; return pr >= p.rows || pc >= p.cols || qr >= q.rows || qc >= q.cols ? err('#N/A', 'These two ranges are not the same size.') : f(p.at(pr, pc), q.at(qr, qc)); });
  }
}
export function toNum(v: Scalar): number | CellError { if (typeof v === 'number') return v; if (v === null) return 0; if (typeof v === 'boolean') return v ? 1 : 0; if (typeof v === 'string') { const n = textToNumber(v); return n === null ? VALUE : n; } return v; }
export function toText(v: Scalar): string { if (v === null) return ''; if (typeof v === 'string') return v; if (typeof v === 'number') return String(tidy(v)).replace('e', 'E').replace(/E(\d)/, 'E+$1'); if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'; return v.code; }
const rank = (v: Scalar) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : typeof v === 'boolean' ? 2 : 3);
const coll = new Intl.Collator('en', { sensitivity: 'accent' });
/** Order of values: numbers, then text without regard to capitals, then TRUE and FALSE. */
export function cmp(a: Scalar, b: Scalar): number { if (a === null) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0; if (b === null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0; const x = rank(a), y = rank(b); if (x !== y) return x - y; if (x === 0) { const p = tidy(a as number), q = tidy(b as number); return p < q ? -1 : p > q ? 1 : 0; } if (x === 1) { const s = (a as string).toLowerCase(), t = (b as string).toLowerCase(); return s === t ? 0 : coll.compare(s, t) || (s < t ? -1 : 1); } return Number(a) - Number(b); }
const math = (f: (a: number, b: number) => number | CellError) => (x: Scalar, y: Scalar): Scalar => { if (typeof x === 'number' && typeof y === 'number') return f(x, y); const a = toNum(x); if (isErr(a)) return a; const b = toNum(y); return isErr(b) ? b : f(a, b); };
const comp = (f: (n: number) => boolean) => (x: Scalar, y: Scalar): Scalar => (isErr(x) ? x : isErr(y) ? y : f(cmp(x, y)));
const sum2 = (a: number, b: number) => { const s = a + b; return Math.abs(s) < 1e-15 * Math.max(Math.abs(a), Math.abs(b)) ? 0 : s; };
const OPS: Record<string, (x: Scalar, y: Scalar) => Scalar> = {
  '+': math(sum2), '-': math((a, b) => sum2(a, -b)), '*': math((a, b) => a * b), '/': math((a, b) => (b === 0 ? DIV0 : a / b)), '^': math((a, b) => (a === 0 && b === 0 ? NUM : a === 0 && b < 0 ? DIV0 : fin(a ** b))),
  '&': (x, y) => (isErr(x) ? x : isErr(y) ? y : toText(x) + toText(y)), '=': comp((n) => n === 0), '<>': comp((n) => n !== 0), '<': comp((n) => n < 0), '>': comp((n) => n > 0), '<=': comp((n) => n <= 0), '>=': comp((n) => n >= 0),
};
const fin = (n: number) => (Number.isFinite(n) ? n : NUM);
/** Works out a formula as if it stood in a cell, for rules and previews. Nothing is kept. */
export function evalAt(calc: Calc, src: string, sheet: string, r: number, c: number): Scalar | Matrix {
  const st = calc.states.get(sheet); if (!st) return REF; const t = treeOf(src); if (!t.ast) return t.bad!;
  try { const v = calc.deref(calc.eval(t.ast, { calc, st, r, c, env: null })); return v instanceof Lambda ? VALUE : v; } catch (e) { return isErr(e) ? e : VALUE; }
}
export const formulaError = (src: string): ParseError | null => { try { parse(src); return null; } catch (e) { return e as ParseError; } };

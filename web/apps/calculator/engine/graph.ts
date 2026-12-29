// Curves: a tree becomes a fast function of x; roots, turning points and crossings are found on what is visible.
import { parse, type Node } from './parse.ts';
import { toNumber } from './num.ts';
import { gamma } from './evaluate.ts';
import { CalcError } from './lex.ts';

export type Fn = (x: number, p: Record<string, number>) => number;
const F: Record<string, (...a: number[]) => number> = { sin: Math.sin, cos: Math.cos, tan: Math.tan, sec: (x) => 1 / Math.cos(x), csc: (x) => 1 / Math.sin(x), cot: (x) => 1 / Math.tan(x), asin: Math.asin, acos: Math.acos, atan: Math.atan, arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan, atan2: Math.atan2, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh, sqrt: Math.sqrt, cbrt: Math.cbrt, root: (k, x) => (x < 0 && k % 2 ? -((-x) ** (1 / k)) : x ** (1 / k)), ln: Math.log, log: (x, b) => (b === undefined ? Math.log10(x) : Math.log(x) / Math.log(b)), lg: Math.log10, log10: Math.log10, log2: Math.log2, exp: Math.exp, abs: Math.abs, sign: Math.sign, round: Math.round, floor: Math.floor, ceil: Math.ceil, trunc: Math.trunc, frac: (x) => x - Math.trunc(x), fact: (x) => gamma(x + 1), gamma, mod: (a, b) => a - b * Math.floor(a / b), pow: Math.pow, min: Math.min, max: Math.max, sum: (...a) => a.reduce((x, y) => x + y, 0), average: (...a) => a.reduce((x, y) => x + y, 0) / a.length, hypot: Math.hypot };
const C: Record<string, number> = { pi: Math.PI, 'π': Math.PI, e: Math.E, tau: 2 * Math.PI, phi: (1 + Math.sqrt(5)) / 2, '∞': Infinity, infinity: Infinity };
function compile(n: Node): Fn {
  switch (n.t) {
    case 'num': { const v = toNumber(n.v); return () => v; } case 'x': return (x) => x; case 'name': { const k = n.name; return (_, p) => p[k] ?? 1; } case 'const': { const v = C[n.w]; return () => v; }
    case 'neg': { const a = compile(n.a); return (x, p) => -a(x, p); } case 'pct': { const a = compile(n.a); return (x, p) => a(x, p) / 100; } case 'fact': { const a = compile(n.a); return (x, p) => gamma(a(x, p) + 1); }
    case 'call': { const f = F[n.fn]; if (!f) throw new CalcError(`${n.fn} cannot be drawn`); const as = n.args.map(compile); if (as.length === 1) { const a = as[0]; return (x, p) => f(a(x, p)); } return (x, p) => f(...as.map((a) => a(x, p))); }
    case 'bin': { const a = compile(n.a), b = compile(n.b); switch (n.op) { case '+': return (x, p) => a(x, p) + b(x, p); case '-': return (x, p) => a(x, p) - b(x, p); case '*': return (x, p) => a(x, p) * b(x, p); case '/': return (x, p) => a(x, p) / b(x, p); case 'mod': return (x, p) => F.mod(a(x, p), b(x, p)); case '^': { const e = n.b; const third = e.t === 'bin' && e.op === '/' && e.a.t === 'num' && e.b.t === 'num' && toNumber(e.b.v) % 2 === 1 ? [toNumber(e.a.v), toNumber(e.b.v)] : null; return third ? (x, p) => { const v = a(x, p); return v < 0 ? (-1) ** third[0] * (-v) ** (third[0] / third[1]) : v ** (third[0] / third[1]); } : (x, p) => a(x, p) ** b(x, p); } } }
  }
  throw new CalcError('This cannot be drawn');
}
export interface Curve { fn: Fn | null; params: string[]; error: string | null }
/** "y = a sin(x) + b": letters that mean nothing else become sliders. */
export function curve(text: string, decimal: '.' | ',' = '.'): Curve {
  const src = text.replace(/^\s*(?:y|[a-z]\s*\(\s*x\s*\))\s*=/i, ''); if (!src.trim()) return { fn: null, params: [], error: null };
  const params = [...new Set([...src.toLowerCase().matchAll(/\p{L}+/gu)].flatMap(([w]) => (w in F || w in C || ['mod', 'x', 'not', 'and', 'or'].includes(w) ? [] : [...w].every((c) => /[a-z]/.test(c)) && w.length <= 3 ? [...w].filter((c) => c !== 'x' && c !== 'e') : [])))].slice(0, 6);
  try { return { fn: compile(parse(src, { graph: true, params, decimal })), params, error: null }; } catch (e: any) { return { fn: null, params: [], error: e.message }; }
}
export interface Point { x: number; y: number; kind: 'root' | 'top' | 'bottom' | 'cross' | 'start'; of: number; and?: number }
const bisect = (g: (x: number) => number, a: number, b: number) => { let fa = g(a); for (let i = 0; i < 80; i++) { const m = (a + b) / 2, fm = g(m); if (fm === 0) return m; if (fa < 0 === fm < 0) { a = m; fa = fm; } else b = m; } return (a + b) / 2; };
const golden = (g: (x: number) => number, a: number, b: number) => { const k = (Math.sqrt(5) - 1) / 2; let c = b - k * (b - a), d = a + k * (b - a); for (let i = 0; i < 90; i++) { if (g(c) < g(d)) b = d; else a = c; c = b - k * (b - a); d = a + k * (b - a); } return (a + b) / 2; };
/** Close to a round number? Then it is that number. */
export const tidy = (x: number, span: number) => { const u = 10 ** Math.floor(Math.log10(span) - 6); const r = Math.round(x / u) * u; const s = Number(r.toPrecision(12)); return Math.abs(s) < span * 1e-9 ? 0 : Math.abs(s - x) < span * 1e-7 ? s : x; };
export function points(fns: { f: (x: number) => number; of: number }[], a: number, b: number, n = 1200): Point[] {
  const out: Point[] = []; const h = (b - a) / n; const span = b - a; const xs = Array.from({ length: n + 1 }, (_, i) => a + i * h); const ys = fns.map(({ f }) => xs.map(f));
  const put = (x: number, y: number, kind: Point['kind'], of: number, and?: number) => { x = tidy(x, span); if (!out.some((p) => p.of === of && p.and === and && p.kind === kind && Math.abs(p.x - x) < h * 1.5)) out.push({ x, y, kind, of, and }); };
  const zero = (g: (x: number) => number, y: number[], found: (x: number) => void) => { for (let i = 0; i < n; i++) { const p = y[i], q = y[i + 1]; if (p === 0) { found(xs[i]); continue; } if (Number.isFinite(p) && Number.isFinite(q) && p < 0 !== q < 0 && q !== 0) { const x = bisect(g, xs[i], xs[i + 1]); const v = Math.abs(g(x)); if (v < Math.max(Math.abs(p), Math.abs(q)) * 0.01 + 1e-12) found(x); } else if (i && Math.abs(p) < Math.abs(y[i - 1]) && Math.abs(p) <= Math.abs(q) && p < 0 === q < 0) { const x = golden((t) => Math.abs(g(t)), xs[i - 1], xs[i + 1]); if (Math.abs(g(x)) < 1e-10 * Math.max(1, Math.abs(y[i - 1]))) found(x); } } };
  fns.forEach(({ f, of }, k) => {
    const y = ys[k]; const flat = y.every((v) => v === y[0]); if (flat) return; zero(f, y, (x) => put(x, 0, 'root', of));
    for (let i = 1; i < n; i++) { const [p, q, r] = [y[i - 1], y[i], y[i + 1]]; if (![p, q, r].every(Number.isFinite)) continue; if (q > p && q >= r || q < p && q <= r) { const up = q > p; const x = tidy(golden((t) => (up ? -f(t) : f(t)), xs[i - 1], xs[i + 1]), span * 1e-2); const v = f(x); const near = Math.max(Math.abs(p - q), Math.abs(r - q)); if (Math.abs(v - q) <= near * 2 + 1e-12) put(x, v, up ? 'top' : 'bottom', of); } }
    if (a <= 0 && b >= 0 && Number.isFinite(f(0))) put(0, f(0), 'start', of);
  });
  for (let i = 0; i < fns.length; i++) for (let j = i + 1; j < fns.length; j++) { const g = (x: number) => fns[i].f(x) - fns[j].f(x); const y = ys[i].map((v, k) => v - ys[j][k]); if (y.every((v) => Math.abs(v) < 1e-12)) continue; zero(g, y, (x) => put(x, fns[i].f(tidy(x, span)), 'cross', fns[i].of, fns[j].of)); }
  return out.filter((p) => Math.abs(p.y) < 1e12).slice(0, 400);
}
export const area = (f: (x: number) => number, a: number, b: number) => { const n = 2000; const h = (b - a) / n; let s = f(a) + f(b); for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2); return (s * h) / 3; };
export const slope = (f: (x: number) => number, x: number) => { const h = Math.max(1e-5, Math.abs(x) * 1e-5); return (f(x - 2 * h) - 8 * f(x - h) + 8 * f(x + h) - f(x + 2 * h)) / (12 * h); };
export function ticks(a: number, b: number, target: number) { const raw = (b - a) / target; const p = 10 ** Math.floor(Math.log10(raw)); const m = raw / p; const step = (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; const l: number[] = []; for (let i = Math.ceil(a / step - 1e-9); i * step <= b + step * 1e-9; i++) l.push(Number((i * step).toPrecision(12))); return { step, list: l }; }

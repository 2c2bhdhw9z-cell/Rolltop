// Works out one tree. Everything it needs from outside (other lines, today, rates) comes through the context.
import * as N from './num.ts';
import { type Num, int } from './num.ts';
import { type Unit, type UnitDef, dimsOf, sameDims, factorOf, affine, single, findUnit } from './units.ts';
import { CalcError } from './lex.ts';
import type { Node, Target } from './parse.ts';

/** Days and times are kept as UTC milliseconds of the wall clock, so that summer time never bends a day count. */
export type Value =
  | { k: 'num'; v: Num; u: Unit | null; pct?: boolean; base?: number; fmt?: 'frac' | 'sci' | 'clock' | 'roman'; parts?: UnitDef[] }
  | { k: 'date'; ms: number; time: boolean } | { k: 'time'; sec: number; plus: number } | { k: 'text'; text: string };
export interface Ctx {
  now: number; rad: boolean;
  line(n: number): Value; range(a: number, b: number): Value[]; name(n: string): Value; prev(): Value; chain(): Value; block(sub: boolean): Value[];
  rate(from: string, to: string): Num | null;
}
const DAY = 86400000; const num = (v: Num, u: Unit | null = null, x: any = {}): Value => ({ k: 'num', v, u: u && u.length ? u : null, ...x });
const err = (m: string): never => { throw new CalcError(m); };
const unitOf = (id: string): Unit => [{ u: findUnit(id)!, p: 1 }];
const need = (v: Value, what = 'This'): Extract<Value, { k: 'num' }> => (v.k === 'num' ? v : err(v.k === 'text' ? `${what} needs a number` : `${what} needs a number, not a ${v.k}`));
const kind = (u: Unit | null) => { if (!u) return 'a plain number'; const s = single(u); return s ? s.many : 'this unit'; };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Money in different currencies: the factor that brings `from` to `to`, when only currencies differ. */
function moneyFactor(from: Unit, to: Unit, c: Ctx): Num | null {
  const a = dimsOf(from), b = dimsOf(to); let f: Num = N.ONE; const lost: [string, number][] = [], won: [string, number][] = [];
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = (a[k] || 0) - (b[k] || 0); if (!d) continue; if (k[0] !== '$') return null; (d > 0 ? lost : won).push([k.slice(1), d]); }
  if (lost.length !== 1 || won.length !== 1 || lost[0][1] !== -won[0][1]) return null;
  const r = c.rate(lost[0][0], won[0][0]); if (r === null) return err(`No rate yet. Write one as a line: 1 ${lost[0][0]} = 1.10 ${won[0][0]}`);
  for (let i = 0; i < lost[0][1]; i++) f = N.mul(f, r); return f;
}
export function convert(v: Num, from: Unit, to: Unit, c: Ctx): Num {
  const a = affine(from), b = affine(to); if (a || b) { const base = a ? N.add(N.mul(v, a.f), a.offset!) : N.mul(v, factorOf(from)); if (!sameDims(dimsOf(from), dimsOf(to))) return err(`${cap(kind(from))} cannot be turned into ${kind(to)}`); return b ? N.div(N.sub(base, b.offset!), b.f) : N.div(base, factorOf(to)); }
  let k: Num = N.ONE; if (!sameDims(dimsOf(from), dimsOf(to))) { const m = moneyFactor(from, to, c); if (m === null) return err(`${cap(kind(from))} cannot be turned into ${kind(to)}`); k = m; }
  return N.div(N.mul(N.mul(v, k), factorOf(from)), factorOf(to));
}
// km/h is a unit of its own when typed, but takes part in products as km and h.
const OPEN: Record<string, [string, number][]> = { 'km/h': [['km', 1], ['h', -1]], mph: [['mi', 1], ['h', -1]], kn: [['nmi', 1], ['h', -1]], Mbps: [['Mbit', 1], ['s', -1]], kbps: [['kbit', 1], ['s', -1]], Gbps: [['Gbit', 1], ['s', -1]], 'm²': [['m', 2]], 'km²': [['km', 2]], 'cm²': [['cm', 2]], 'mm²': [['mm', 2]], 'ft²': [['ft', 2]], 'in²': [['in', 2]], 'yd²': [['yd', 2]], 'mi²': [['mi', 2]], 'm³': [['m', 3]], 'cm³': [['cm', 3]], 'ft³': [['ft', 3]], 'in³': [['in', 3]], kWh: [['kW', 1], ['h', 1]], Wh: [['W', 1], ['h', 1]], mAh: [['mA', 1], ['h', 1]], Ah: [['A', 1], ['h', 1]] };
const open = (u: Unit): Unit => u.flatMap(({ u: x, p }) => (OPEN[x.id] ? OPEN[x.id].map(([id, q]) => ({ u: findUnit(id)!, p: p * q })) : [{ u: x, p }]));
const CLOSE: [string, string, string][] = [['kW', 'h', 'kWh'], ['W', 'h', 'Wh'], ['mA', 'h', 'mAh'], ['A', 'h', 'Ah']];
/** Multiply units; same kinds are brought to the first one and cancel. */
function times(a: Unit | null, b: Unit | null, sign: 1 | -1): { u: Unit | null; f: Num } {
  if (!a && !b) return { u: null, f: N.ONE }; if (!b) return { u: a, f: N.ONE }; if (!a && sign === 1) return { u: b, f: N.ONE };
  let f: Num = N.ONE; const out: Unit = open(a || []).map((x) => ({ ...x }));
  for (const y of open(b)) {
    const p = y.p * sign; const same = out.find((x) => sameDims(x.u.dims, y.u.dims) && x.p);
    if (same) { if (same.u !== y.u) { const r = N.div(y.u.f, same.u.f); f = N.mul(f, N.pow(r, int(p))); } same.p += p; } else out.push({ u: y.u, p });
  }
  let u = out.filter((x) => x.p); for (const [x, y, z] of CLOSE) if (u.length === 2 && u.some((q) => q.u.id === x && q.p === 1) && u.some((q) => q.u.id === y && q.p === 1)) u = unitOf(z);
  if (u.length === 1 && u[0].p !== 1) { const s = findUnit(u[0].u.id + (u[0].p === 2 ? '²' : u[0].p === 3 ? '³' : '?')); if (s) u = [{ u: s, p: 1 }]; }
  return { u: u.length ? u : null, f };
}

// ---- days
const civil = (ms: number) => new Date(ms); export const dayStart = (ms: number) => Math.floor(ms / DAY) * DAY;
export const ymd = (y: number, m: number, d: number) => { const t = new Date(0); t.setUTCFullYear(y, m - 1, d); return +t; };
function addMonths(ms: number, n: number) { const d = civil(ms); const day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return +d; }
const MONTH_S = 2629746;
function addToDate(a: Extract<Value, { k: 'date' }>, q: Extract<Value, { k: 'num' }>, sign: 1 | -1): Value {
  if (q.pct) return err('A percentage cannot be added to a day'); const u = q.u || unitOf('day'); if (!sameDims(dimsOf(u), { T: 1 })) return err('Only a length of time can be added to a day');
  const s = single(u); let v = sign < 0 ? N.neg(q.v) : q.v; let ms = a.ms; let time = a.time;
  if (s && ['month', 'year', 'decade', 'century'].includes(s.id)) { const months = N.mul(v, N.div(s.f, int(MONTH_S))); const whole = N.trunc(months); ms = addMonths(ms, N.toNumber(whole)); const rest = N.toNumber(N.mul(N.sub(months, whole), int(MONTH_S))); if (Math.abs(rest) >= 1) ms += Math.round(rest / 86400) * DAY; }
  else { const sec = N.toNumber(N.mul(v, factorOf(u))); if (!time && Math.abs(sec % 86400) > 0.5) time = true; ms += Math.round(sec * 1000); }
  if (!Number.isFinite(ms) || Math.abs(ms) > 8.6e15) return err('That is too far away'); return { k: 'date', ms, time };
}
function between(a: Value, b: Value, unit: UnitDef | 'work' | 'ymd', now: number): Value {
  const d = (v: Value) => (v.k === 'date' ? v : v.k === 'time' ? { k: 'date' as const, ms: dayStart(now) + v.sec * 1000 + v.plus * DAY, time: true } : err('This needs two days')); const x = d(a), y = d(b);
  if (unit === 'work') { let s = dayStart(x.ms), e = dayStart(y.ms); const sg = e < s ? -1 : 1; if (sg < 0) [s, e] = [e, s]; const n = Math.round((e - s) / DAY); let w = Math.floor(n / 7) * 5; for (let i = 0; i < n % 7; i++) { const g = civil(s + (i + 1) * DAY).getUTCDay(); if (g && g !== 6) w++; } return num(int(w * sg), unitOf('day')); }
  if (unit === 'ymd') { let p = x.ms, q = y.ms; if (!x.time || !y.time) { p = dayStart(p); q = dayStart(q); } const back = q < p; if (back) [p, q] = [q, p]; let m = (civil(q).getUTCFullYear() - civil(p).getUTCFullYear()) * 12 + civil(q).getUTCMonth() - civil(p).getUTCMonth(); if (addMonths(p, m) > q) m--; const days = Math.floor((q - addMonths(p, m)) / DAY); const yrs = Math.floor(m / 12); const say = (n: number, w: string) => (n ? `${n} ${w}${n === 1 ? '' : 's'}` : ''); const t = [say(yrs, 'year'), say(m % 12, 'month'), say(days, 'day')].filter(Boolean).join(' '); return { k: 'text', text: t ? (back ? `${t} ago` : t) : (q - p >= 60000 ? showClock((q - p) / 1000) : 'today') }; }
  const s = unit; const whole = !(x.time && y.time) && s.f && N.toNumber(s.f) >= 86400; const sec = whole ? (dayStart(y.ms) - dayStart(x.ms)) / 1000 : (y.ms - x.ms) / 1000;
  if (s.id === 'month' || s.id === 'year') { let p = dayStart(x.ms), q = dayStart(y.ms); const sg = q < p ? -1 : 1; if (sg < 0) [p, q] = [q, p]; let m = (civil(q).getUTCFullYear() - civil(p).getUTCFullYear()) * 12 + civil(q).getUTCMonth() - civil(p).getUTCMonth(); if (addMonths(p, m) > q) m--; const from = addMonths(p, m), next = addMonths(p, m + 1); const v = N.add(int(m), N.frac(BigInt(Math.round((q - from) / DAY)), BigInt(Math.round((next - from) / DAY)))); return num(N.div(sg < 0 ? N.neg(v) : v, int(s.id === 'year' ? 12 : 1)), [{ u: s, p: 1 }]); }
  return num(N.div(int(Math.round(sec)), s.f), [{ u: s, p: 1 }]);
}
export function showClock(sec: number) { const neg = sec < 0; sec = Math.round(Math.abs(sec)); const d = 0; const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60; const t = [d ? `${d} d` : '', h ? `${h} h` : '', m ? `${m} min` : '', s ? `${s} s` : ''].filter(Boolean).join(' ') || '0 min'; return (neg ? '−' : '') + t; }
export function weekNumber(ms: number) { const d = civil(dayStart(ms)); const day = d.getUTCDay() || 7; d.setUTCDate(d.getUTCDate() + 4 - day); return { week: Math.ceil(((+d - Date.UTC(d.getUTCFullYear(), 0, 1)) / DAY + 1) / 7), year: d.getUTCFullYear() }; }
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// ---- the tree
export function add(a: Value, b: Value, sign: 1 | -1, c: Ctx): Value {
  if (a.k === 'date' && b.k === 'num') return addToDate(a, b, sign);
  if (b.k === 'date' && a.k === 'num' && sign > 0) return addToDate(b, a, 1);
  if ((a.k === 'date' || a.k === 'time') && (b.k === 'date' || b.k === 'time')) { if (sign > 0) return err('Two days cannot be added. Did you mean −?'); if (a.k === 'time' && b.k === 'time') { let s = a.sec + a.plus * 86400 - b.sec - b.plus * 86400; return num(N.div(int(s), int(3600)), unitOf('h'), { fmt: 'clock' }); } const t = a.k === 'date' && a.time && b.k === 'date' && b.time; if (t) return num(N.div(int(Math.round((a.ms - b.ms) / 1000)), int(3600)), unitOf('h'), { fmt: 'clock' }); return between(b, a, findUnit('day')!, c.now); }
  if (a.k === 'time' && b.k === 'num' || a.k === 'num' && b.k === 'time' && sign > 0) { const t = (a.k === 'time' ? a : b) as Extract<Value, { k: 'time' }>; const q = (a.k === 'time' ? b : a) as Extract<Value, { k: 'num' }>; const u = q.u || unitOf('h'); if (!sameDims(dimsOf(u), { T: 1 })) return err('Only a length of time can be added to a time'); const s = t.sec + t.plus * 86400 + sign * Math.round(N.toNumber(N.mul(q.v, factorOf(u)))); return { k: 'time', sec: ((s % 86400) + 86400) % 86400, plus: Math.floor(s / 86400) }; }
  const x = need(a, 'Adding'), y = need(b, 'Adding'); const op = sign > 0 ? N.add : N.sub;
  if (y.pct && !x.pct) return num(N.mul(x.v, op(N.ONE, N.div(y.v, N.HUNDRED))), x.u, keep(x));
  if (x.pct && !y.pct) return y.u ? err('A percentage and an amount cannot be added this way round') : num(op(N.div(x.v, N.HUNDRED), y.v));
  if (x.pct && y.pct) return num(op(x.v, y.v), null, { pct: true });
  if (!x.u || !y.u) return num(op(x.v, y.v), x.u || y.u, keep(x.u ? x : y.u ? y : x));
  const t = affine(x.u), w = affine(y.u); if (t && w) return num(op(x.v, t === w ? y.v : convert(y.v, y.u, x.u, c)), x.u);
  if (!sameDims(dimsOf(x.u), dimsOf(y.u)) && moneyFactor(y.u, x.u, c) === null) return err(`${cap(kind(x.u))} and ${kind(y.u)} cannot be added`);
  const s1 = single(x.u), s2 = single(y.u); const clock = s1 && s2 && s1 !== s2 && s1.group === 'Time' && ['h', 'min', 's'].includes(s1.id) && ['h', 'min', 's'].includes(s2.id);
  const extra = s1 && s2 && s1 !== s2 && s1.id === 'ft' && s2.id === 'in' ? { parts: [s1, s2] } : s1 && s2 && s1 !== s2 && s1.id === 'lb' && s2.id === 'oz' ? { parts: [s1, s2] } : clock ? { fmt: 'clock' } : keep(x);
  return num(op(x.v, convert(y.v, y.u, x.u, c)), x.u, extra);
}
const keep = (x: Extract<Value, { k: 'num' }>) => ({ ...(x.fmt && x.fmt !== 'roman' ? { fmt: x.fmt } : {}), ...(x.base ? { base: x.base } : {}), ...(x.parts ? { parts: x.parts } : {}) });
function mul(a: Value, b: Value): Value {
  const x = need(a, 'Multiplying'), y = need(b, 'Multiplying'); if (x.pct && y.pct) return num(N.div(N.mul(x.v, y.v), N.HUNDRED), null, { pct: true });
  const p = x.pct ? N.div(x.v, N.HUNDRED) : x.v, q = y.pct ? N.div(y.v, N.HUNDRED) : y.v; const { u, f } = times(x.u, y.u, 1); return num(N.mul(N.mul(p, q), f), u, x.u && y.u ? {} : keep(x.u ? x : y.u ? y : x));
}
function div(a: Value, b: Value, c: Ctx): Value {
  const x = need(a, 'Dividing'), y = need(b, 'Dividing'); if (x.pct && !y.pct && !y.u) return num(N.div(x.v, y.v), null, { pct: true }); if (x.pct && y.pct) return num(N.div(x.v, y.v));
  const q = y.pct ? N.div(y.v, N.HUNDRED) : y.v; const p = x.pct ? N.div(x.v, N.HUNDRED) : x.v;
  if (x.u && y.u && !sameDims(dimsOf(x.u), dimsOf(y.u))) { let m: Num | null = null; try { m = moneyFactor(y.u, x.u, c); } catch { /* two currencies without a rate: a price in another */ } if (m) return num(N.div(p, N.mul(q, m))); }
  const { u, f } = times(x.u, y.u, -1); return num(N.mul(N.div(p, q), f), u, x.u && !y.u ? keep(x) : {});
}
const plain = (v: Value, fn: string): Num => { const x = need(v, fn); if (x.u) { if (sameDims(dimsOf(x.u), {})) return N.mul(x.v, factorOf(x.u)); return err(`${fn} works on plain numbers`); } return x.pct ? N.div(x.v, N.HUNDRED) : x.v; };
const angle = (v: Value, c: Ctx): number => { const x = need(v, 'An angle'); if (x.u) { if (!sameDims(dimsOf(x.u), { ang: 1 })) return err('An angle belongs here'); const s = single(x.u); return s?.id === '°' ? rad(N.toNumber(x.v)) : N.toNumber(N.mul(x.v, factorOf(x.u))); } return c.rad ? N.toNumber(x.v) : rad(N.toNumber(x.v)); };
const rad = (d: number) => (d * Math.PI) / 180;
/** Exact at the whole tens of degrees where people expect 0, 1/2 or 1. */
const neat = (x: number): Num => { const r = Math.round(x * 2) / 2; return Math.abs(x - r) < 1e-15 ? N.fromFloat(r) : x; };
const fromAngle = (x: number, c: Ctx): Value => { if (Number.isNaN(x)) return err('This angle does not exist'); return c.rad ? num(x) : num(neat10((x * 180) / Math.PI), unitOf('°')); };
const neat10 = (x: number): Num => (Math.abs(x - Math.round(x)) < 1e-12 ? int(Math.round(x)) : x);
const ok = (x: number): Num => (Number.isNaN(x) ? err('This has no real answer') : !Number.isFinite(x) ? err('This is too large or not defined') : Number.isInteger(x) && Math.abs(x) < 2 ** 53 ? int(x) : x);
export function gamma(x: number): number { if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x)); x -= 1; const g = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]; let a = g[0]; const t = x + 7.5; for (let i = 1; i < 9; i++) a += g[i] / (x + i); return Math.sqrt(2 * Math.PI) * t ** (x + 0.5) * Math.exp(-t) * a; }

function stats(fn: string, list: Value[], c: Ctx): Value {
  const xs = list.filter((v) => v.k === 'num') as Extract<Value, { k: 'num' }>[]; if (fn === 'count') return num(int(list.length)); if (!xs.length) { if (fn === 'sum') return num(N.ZERO); return err('There are no numbers above'); }
  if (fn === 'sum' || fn === 'average') { let s: Value = xs[0]; for (const x of xs.slice(1)) s = x.pct && !(s as any).pct ? num(N.add((s as any).v, N.div(x.v, N.HUNDRED)), (s as any).u) : add(s, x, 1, c); return fn === 'sum' ? s : div(s, num(int(xs.length)), c); }
  const u = xs.find((x) => x.u)?.u || null; const v = xs.map((x) => (x.u && u && x.u !== u ? convert(x.v, x.u, u, c) : x.v)); const sorted = [...v].sort(N.cmp); const extra = xs.every((x) => x.pct) ? { pct: true } : {};
  if (fn === 'min') return num(sorted[0], u, extra); if (fn === 'max') return num(sorted[v.length - 1], u, extra);
  if (fn === 'median') { const m = v.length >> 1; return num(v.length % 2 ? sorted[m] : N.div(N.add(sorted[m - 1], sorted[m]), int(2)), u, extra); }
  if (fn === 'stdev') { if (v.length < 2) return err('This needs at least two numbers'); const mean = N.div(v.reduce(N.add), int(v.length)); const s = v.map((x) => N.pow(N.sub(x, mean), int(2))).reduce(N.add); return num(N.root(N.div(s, int(v.length - 1)), 2), u, extra); }
  return err('This is not known');
}
function call(fn: string, args: Value[], c: Ctx, nodes: Node[]): Value {
  const f = ({ arcsin: 'asin', arccos: 'acos', arctan: 'atan', avg: 'average', mean: 'average', total: 'sum', lg: 'log10', pow: '^' } as any)[fn] || fn; const n = args.length;
  if (['sum', 'average', 'min', 'max', 'median', 'stdev', 'count'].includes(f)) return stats(f, args, c);
  if (!n) return err(`${fn} of what?`); const a = args[0]; const want = (k: number) => { if (n !== k) err(`${fn} takes ${k === 1 ? 'one value' : `${k} values`}`); };
  const one = (g: (x: number) => number) => { want(1); return num(ok(g(N.toNumber(plain(a, fn))))); };
  switch (f) {
    case 'sin': want(1); return num(neat(Math.sin(angle(a, c)))); case 'cos': want(1); return num(neat(Math.cos(angle(a, c))));
    case 'tan': case 'sec': case 'csc': case 'cot': { want(1); const x = angle(a, c); const s = neat(Math.sin(x)), k = neat(Math.cos(x)); const low = f === 'tan' || f === 'sec' ? k : s; if (Math.abs(N.toNumber(low)) < 1e-15) return err(`${fn} is not defined here`); if (f === 'tan') return num(Math.abs(Math.abs(Math.tan(x)) - 1) < 1e-14 ? int(Math.sign(Math.tan(x))) : neat(Math.tan(x))); return num(f === 'cot' ? N.div(k, s) : N.div(N.ONE, low)); }
    case 'asin': want(1); return fromAngle(Math.asin(N.toNumber(plain(a, fn))), c); case 'acos': want(1); return fromAngle(Math.acos(N.toNumber(plain(a, fn))), c); case 'atan': want(1); return fromAngle(Math.atan(N.toNumber(plain(a, fn))), c);
    case 'atan2': want(2); return fromAngle(Math.atan2(N.toNumber(plain(a, fn)), N.toNumber(plain(args[1], fn))), c);
    case 'sinh': return one(Math.sinh); case 'cosh': return one(Math.cosh); case 'tanh': return one(Math.tanh); case 'asinh': return one(Math.asinh); case 'acosh': return one(Math.acosh); case 'atanh': return one(Math.atanh);
    case 'sqrt': case 'cbrt': case 'root': { let k = f === 'sqrt' ? 2 : 3; let x = need(a, fn); if (f === 'root') { want(2); k = N.toNumber(plain(a, fn)); x = need(args[1], fn); } else want(1); const u = x.u && open(x.u).map((q) => ({ u: q.u, p: q.p / k })); if (u && u.some((q) => !Number.isInteger(q.p))) return err('The unit has no whole root'); const t = u && times(null, u, 1); return num(N.root(x.pct ? N.div(x.v, N.HUNDRED) : x.v, k), t ? t.u : null); }
    case 'ln': return one((x) => (x > 0 ? Math.log(x) : err('A logarithm needs a number above 0')));
    case 'log': case 'log10': case 'log2': { let x = plain(a, fn), b: Num = int(f === 'log2' ? 2 : 10); if (n === 2) b = plain(args[1], fn); else want(1); if (N.sign(x) <= 0 || N.sign(b) <= 0) return err('A logarithm needs a number above 0'); const r = Math.log(N.toNumber(x)) / Math.log(N.toNumber(b)); const k = Math.round(r); if (Math.abs(r - k) < 1e-9 && Math.abs(k) < 400 && N.cmp(N.pow(b, int(k)), x) === 0) return num(int(k)); return num(f === 'log2' && n === 1 ? Math.log2(N.toNumber(x)) : N.toNumber(b) === 10 ? Math.log10(N.toNumber(x)) : r); }
    case 'exp': return one(Math.exp); case 'gamma': return one(gamma);
    case 'abs': { want(1); const x = need(a, fn); return num(N.absNum(x.v), x.u, { ...keep(x), pct: x.pct }); } case 'sign': want(1); return num(int(N.sign(need(a, fn).v)));
    case 'round': case 'floor': case 'ceil': case 'trunc': case 'frac': { const x = need(a, fn); const p = n > 1 ? N.toNumber(plain(args[1], fn)) : 0; if (p < -300 || p > 300) return err('Too many places'); const k = N.pow(int(10), int(Math.round(p))); const g = f === 'floor' ? N.floor : f === 'ceil' ? N.ceil : N.trunc; const v = f === 'round' ? N.round(x.v, Math.round(p)) : f === 'frac' ? N.sub(x.v, N.trunc(x.v)) : N.div(g(N.mul(x.v, k)), k); return num(v, x.u, { ...keep(x), pct: x.pct }); }
    case 'fact': want(1); return num(N.factorial(plain(a, fn))); case 'gcd': return num(args.map((x) => plain(x, fn)).reduce(N.gcdNum)); case 'lcm': return num(args.map((x) => plain(x, fn)).reduce(N.lcmNum));
    case 'ncr': want(2); return num(N.choose(plain(a, fn), plain(args[1], fn))); case 'npr': { want(2); const k = plain(args[1], fn); return num(N.mul(N.choose(plain(a, fn), k), N.factorial(k))); }
    case 'mod': want(2); return bin('mod', a, args[1], c); case '^': want(2); return bin('^', a, args[1], c);
    case 'hypot': { const x = args.map((v) => bin('^', v, num(int(2)), c)).reduce((p, q) => add(p, q, 1, c)); return call('sqrt', [x], c, nodes); }
    case 'not': { want(1); const x = need(a, fn); return num(int(~N.toBig(plain(a, fn))), null, keep(x)); }
    case 'weekday': return conv(a, { k: 'weekday' }, c);
    case 'isprime': case 'factors': { want(1); let x = N.toBig(plain(a, fn)); if (x < 2n || x > 10n ** 14n) return err('This works from 2 to 100 trillion'); const out: string[] = []; let y = Number(x); for (let p = 2; p * p <= y; p += p === 2 ? 1 : 2) { let k = 0; while (y % p === 0) { y /= p; k++; } if (k) out.push(k > 1 ? `${p}${N.superscript(String(k))}` : `${p}`); } if (y > 1) out.push(String(y)); const prime = out.length === 1 && out[0] === String(x); return { k: 'text', text: f === 'isprime' ? (prime ? 'prime' : 'not prime') : prime ? `${x} is prime` : out.join(' × ') }; }
  }
  return err(`${fn} is not known`);
}
function bin(op: string, a: Value, b: Value, c: Ctx): Value {
  if (op === '+') return add(a, b, 1, c); if (op === '-') return add(a, b, -1, c); if (op === '*') return mul(a, b); if (op === '/') return div(a, b, c);
  if (op === '^') { const x = need(a, 'A power'), y = plain(b, 'A power'); if (x.pct && !x.u) return num(N.pow(N.div(x.v, N.HUNDRED), y)); if (!x.u) return num(N.pow(x.v, y), null, keep(x)); const k = N.toNumber(y); if (!Number.isInteger(k)) return err('A unit needs a whole power'); const u = open(x.u).map((p) => ({ u: p.u, p: p.p * k })); return num(N.pow(x.v, y), k ? times(null, u, 1).u : null); }
  if (op === 'of') { return mul(a, b); } if (op === 'off') { const p = need(a, '“off”'); return add(b, p.pct ? p : { ...p }, -1, c); } if (op === 'on') return add(b, a, 1, c);
  if (op === 'without') { const p = need(b, '“without”'); if (!p.pct) return add(a, b, -1, c); const x = need(a); return num(N.div(x.v, N.add(N.ONE, N.div(p.v, N.HUNDRED))), x.u, keep(x)); }
  if (op === 'mod') { const x = need(a, 'mod'), y = need(b, 'mod'); if (x.u && y.u) return num(N.mod(x.v, convert(y.v, y.u, x.u, c)), x.u); return num(N.mod(x.v, y.v), x.u); }
  const x = N.toBig(plain(a, op)), y = N.toBig(plain(b, op)); const k = keep((a as any).base ? (a as any) : (b as any));
  if ((op === '<<' || op === '>>') && (y < 0n || y > 4096n)) return err('Shift by 0 to 4096');
  return num(int(op === 'and' ? x & y : op === 'or' ? x | y : op === 'xor' ? x ^ y : op === '<<' ? x << y : x >> y), null, k);
}
function conv(a: Value, to: Target, c: Ctx): Value {
  if (to.k === 'weekday') return a.k === 'date' ? { k: 'text', text: WEEKDAYS[civil(a.ms).getUTCDay()] } : err('A weekday needs a day'); if (to.k === 'week') { if (a.k !== 'date') return err('A week number needs a day'); const w = weekNumber(a.ms); return { k: 'text', text: `week ${w.week} of ${w.year}` }; }
  if (to.k === 'date') return a.k === 'date' ? { ...a, time: false, ms: dayStart(a.ms) } : a.k === 'num' && !a.u ? { k: 'date', ms: N.toNumber(a.v) * 1000, time: true } : err('This is not a day');
  if (a.k === 'time') a = num(N.div(int(a.sec), int(3600)), unitOf('h')); const x = need(a, 'Converting');
  if (to.k === 'base') { if (x.u) return err('Only plain numbers have other bases'); N.toBig(x.v); return num(x.v, null, to.base === 10 ? {} : { base: to.base }); } if (to.k === 'pct') return x.u ? err('Only plain numbers can be a percentage') : num(x.pct ? x.v : N.mul(x.v, N.HUNDRED), null, { pct: true });
  if (to.k === 'frac') return num(N.isExact(x.v) ? x.v : near(x.v), x.u, { fmt: 'frac' }); if (to.k === 'sci') return num(x.v, x.u, { fmt: 'sci' }); if (to.k === 'roman') { const n = N.toNumber(x.v); return Number.isInteger(n) && n > 0 && n < 4000 ? { k: 'text', text: roman(n) } : err('Roman numerals go from 1 to 3999'); }
  if (to.k === 'parts') { const u: Unit = [{ u: to.us[0], p: 1 }]; return num(x.u ? convert(x.v, x.u, u, c) : x.v, u, { parts: to.us }); }
  if (x.pct) return err('A percentage has no unit'); return num(x.u ? convert(x.v, x.u, to.u, c) : x.v, to.u);
}
const near = (x: number): Num => { let [h0, h1, k0, k1] = [0, 1, 1, 0]; let y = x; for (let i = 0; i < 30; i++) { const a = Math.floor(y); [h0, h1, k0, k1] = [h1, a * h1 + h0, k1, a * k1 + k0]; if (Math.abs(x - h1 / k1) < 1e-10 || k1 > 1e6) break; y = 1 / (y - a); } return N.frac(BigInt(h1), BigInt(k1)); };
export const roman = (n: number) => { let s = ''; for (const [v, r] of [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']] as const) while (n >= v) { s += r; n -= v; } return s; };

export function evaluate(n: Node, c: Ctx): Value {
  const ev = (x: Node) => evaluate(x, c); const today = dayStart(c.now);
  switch (n.t) {
    case 'num': return num(n.v, null, n.base ? { base: n.base } : {}); case 'q': { const x = need(ev(n.a)); if (x.u) return err('This has a unit already. Write “in” before the new one'); if (x.pct) return err('A percentage has no unit'); return num(x.v, n.u); }
    case 'pct': { const x = need(ev(n.a), 'A percentage'); return x.u ? err('A percentage has no unit') : num(x.v, null, { pct: true }); } case 'neg': { const x = need(ev(n.a), 'A minus sign'); return { ...x, v: N.neg(x.v) }; } case 'fact': { const v = plain(ev(n.a), 'A factorial'); return num(N.isInt(v) ? N.factorial(v) : ok(gamma(N.toNumber(v) + 1))); }
    case 'bin': return bin(n.op, ev(n.a), ev(n.b), c); case 'const': return num(({ pi: Math.PI, 'π': Math.PI, e: Math.E, tau: 2 * Math.PI, phi: (1 + Math.sqrt(5)) / 2 } as any)[n.w] ?? err('Infinity is not a number to work with'));
    case 'name': return c.name(n.name); case 'ref': return c.line(n.n); case 'prev': return c.prev(); case 'chain': return c.chain();
    case 'range': return stats('sum', c.range(n.a, n.b), c);
    case 'call': return call(n.fn, n.args.flatMap((a) => (a.t === 'range' ? c.range(a.a, a.b) : [ev(a)])), c, n.args);
    case 'date': return { k: 'date', ms: ymd(n.y ?? civil(c.now).getUTCFullYear(), n.m, n.d), time: false }; case 'time': return { k: 'time', sec: n.sec % 86400, plus: 0 };
    case 'day': return n.w === 'now' ? { k: 'date', ms: Math.floor(c.now / 60000) * 60000, time: true } : { k: 'date', ms: today + (n.w === 'tomorrow' ? DAY : n.w === 'yesterday' ? -DAY : 0), time: false };
    case 'weekday': { const d = (n.dow - civil(today).getUTCDay() + 7) % 7; return { k: 'date', ms: today + (n.how === 'last' ? (d || 7) - 7 : n.how === 'this' ? d : d || 7) * DAY, time: false }; }
    case 'join': { const a = ev(n.a), b = ev(n.b); if (a.k !== 'date' || b.k !== 'time') return err('A day and a time belong together'); return { k: 'date', ms: dayStart(a.ms) + b.sec * 1000, time: true }; }
    case 'conv': return conv(ev(n.a), n.to, c); case 'agg': return n.fn === 'subtotal' ? stats('sum', c.block(true), c) : stats(n.fn, c.block(false), c);
    case 'asPct': { const r = need(div(ev(n.a), ev(n.b), c)); return r.u ? err('These cannot be compared') : num(N.mul(r.v, N.HUNDRED), null, { pct: true }); }
    case 'change': { const a = ev(n.a), b = ev(n.b); const r = need(div(add(b, a, -1, c), a, c)); return num(N.mul(r.v, N.HUNDRED), null, { pct: true }); }
    case 'whole': { const p = need(ev(n.pct)); return div(ev(n.part), num(N.div(p.v, N.HUNDRED)), c); }
    case 'span': {
      // a day without a year means the one that is still to come, or the one that was last
      const near = (x: Node, dir: 'until' | 'since'): Value => { const v = ev(x); if (x.t === 'date' && x.y === null && v.k === 'date') { const y = civil(c.now).getUTCFullYear(); if (dir === 'until' && v.ms < today) return { ...v, ms: ymd(y + 1, x.m, x.d) }; if (dir === 'since' && v.ms > today) return { ...v, ms: ymd(y - 1, x.m, x.d) }; } if (v.k === 'time' && dir === 'until' && today + v.sec * 1000 < c.now) return { ...v, plus: 1 }; return v; };
      const nowV: Value = { k: 'date', ms: Math.floor(c.now / 60000) * 60000, time: true };
      if (n.dir === 'between') return between(ev(n.from!), ev(n.to!), n.unit, c.now); const other = n.dir === 'until' ? near(n.to!, 'until') : near(n.from!, 'since'); return n.dir === 'until' ? between(nowV, other, n.unit, c.now) : between(other, nowV, n.unit, c.now);
    }
    case 'x': return err('x only means something in a graph');
  }
}

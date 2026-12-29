// Numbers that stay exact as long as they can: a fraction of two big integers, or a float once something irrational came in.
export interface Frac { n: bigint; d: bigint }
export type Num = Frac | number;

const LIMIT = 1n << 24000n; // beyond this an exact number is slower than it is useful
const abs = (x: bigint) => (x < 0n ? -x : x);
const gcd = (a: bigint, b: bigint) => { a = abs(a); b = abs(b); while (b) [a, b] = [b, a % b]; return a; };
export const isExact = (x: Num): x is Frac => typeof x !== 'number';

export function frac(n: bigint, d = 1n): Num {
  if (d === 0n) throw new Error('Dividing by zero has no answer');
  if (d < 0n) { n = -n; d = -d; }
  if (d !== 1n) { const g = gcd(n, d); if (g > 1n) { n /= g; d /= g; } }
  const f = { n, d };
  return abs(n) > LIMIT || d > LIMIT ? toNumber(f) : f;
}
export const int = (n: number | bigint): Num => ({ n: BigInt(n), d: 1n });
export const ZERO = int(0), ONE = int(1), HUNDRED = int(100);

/** "12.50", "1e3", ".5" without any grouping. */
export function parseNum(s: string): Num {
  const m = /^(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(s);
  if (!m || (!m[1] && !m[2])) throw new Error(`“${s}” is not a number`);
  const exp = Number(m[3] || 0) - (m[2]?.length || 0);
  if (Math.abs(exp) > 5000) return Number(s);
  const n = BigInt((m[1] || '') + (m[2] || '') || '0');
  return exp >= 0 ? frac(n * 10n ** BigInt(exp)) : frac(n, 10n ** BigInt(-exp));
}

const bits = (x: bigint) => abs(x).toString(16).length * 4;
export function toNumber(x: Num): number {
  if (typeof x === 'number') return x;
  const { n, d } = x;
  const a = bits(n), b = bits(d);
  if (a < 1000 && b < 1000) return Number(n) / Number(d);
  // scale so that the quotient has about 80 significant bits
  const shift = a - b - 80;
  const q = shift >= 0 ? n / (d << BigInt(shift)) : (n << BigInt(-shift)) / d;
  return Number(q) * 2 ** shift;
}
/** Any float to a fraction, exactly as it prints (0.1 is one tenth). */
export function fromFloat(x: number): Num {
  if (!Number.isFinite(x)) return x;
  const s = String(Math.abs(x));
  const v = parseNum(s);
  return x < 0 ? neg(v) : v;
}

const both = (a: Num, b: Num): [Frac, Frac] | null => (isExact(a) && isExact(b) ? [a, b] : null);
export const add = (a: Num, b: Num): Num => { const p = both(a, b); return p ? frac(p[0].n * p[1].d + p[1].n * p[0].d, p[0].d * p[1].d) : toNumber(a) + toNumber(b); };
export const neg = (a: Num): Num => (isExact(a) ? { n: -a.n, d: a.d } : -a);
export const sub = (a: Num, b: Num): Num => add(a, neg(b));
export const mul = (a: Num, b: Num): Num => { const p = both(a, b); return p ? frac(p[0].n * p[1].n, p[0].d * p[1].d) : isZero(a) || isZero(b) ? ZERO : toNumber(a) * toNumber(b); };
export const div = (a: Num, b: Num): Num => {
  if (isZero(b)) throw new Error('Dividing by zero has no answer');
  const p = both(a, b); return p ? frac(p[0].n * p[1].d, p[0].d * p[1].n) : toNumber(a) / toNumber(b);
};
export const isZero = (a: Num) => (isExact(a) ? a.n === 0n : a === 0);
export const isInt = (a: Num) => (isExact(a) ? a.d === 1n : Number.isInteger(a));
export const sign = (a: Num) => (isExact(a) ? (a.n > 0n ? 1 : a.n < 0n ? -1 : 0) : Math.sign(a));
export const absNum = (a: Num): Num => (sign(a) < 0 ? neg(a) : a);
export const cmp = (a: Num, b: Num): number => { const p = both(a, b); return p ? sign(sub(p[0], p[1])) : Math.sign(toNumber(a) - toNumber(b)); };
export const floor = (a: Num): Num => { if (!isExact(a)) return Math.floor(a); const q = a.n / a.d; return int(a.n < 0n && a.n % a.d !== 0n ? q - 1n : q); };
export const ceil = (a: Num): Num => neg(floor(neg(a)));
export const trunc = (a: Num): Num => (sign(a) < 0 ? ceil(a) : floor(a));
/** Half away from zero, as people do on paper. */
export function round(a: Num, places = 0): Num {
  const x = isExact(a) ? a : fromFloat(a); if (!isExact(x)) return x;
  const k = int(10n ** BigInt(Math.abs(places))); const s = places >= 0 ? mul(x, k) : div(x, k);
  const r = sign(s) < 0 ? neg(floor(add(neg(s), frac(1n, 2n)))) : floor(add(s, frac(1n, 2n)));
  return places >= 0 ? div(r, k) : mul(r, k);
}
export const mod = (a: Num, b: Num): Num => { if (isZero(b)) throw new Error('Dividing by zero has no answer'); return sub(a, mul(b, floor(div(a, b)))); };
export const toBig = (a: Num): bigint => { const x = isExact(a) ? a : fromFloat(a); if (!isExact(x) || x.d !== 1n) throw new Error('This needs a whole number'); return x.n; };

const isqrt = (n: bigint): bigint => { if (n < 2n) return n; let x = 1n << BigInt((n.toString(2).length + 1) >> 1); for (;;) { const y = (x + n / x) >> 1n; if (y >= x) return x; x = y; } };
const iroot = (n: bigint, k: number): bigint | null => { // exact k-th root or null
  if (n < 0n) return k % 2 ? ((r) => (r === null ? null : -r))(iroot(-n, k)) : null;
  if (n < 2n) return n;
  if (k === 2) { const r = isqrt(n); return r * r === n ? r : null; }
  const guess = BigInt(Math.round(toNumber({ n, d: 1n }) ** (1 / k)) || 0);
  for (const r of [guess - 1n, guess, guess + 1n]) if (r > 0n && r ** BigInt(k) === n) return r;
  return null;
};
export function root(a: Num, k: number): Num {
  if (!Number.isInteger(k) || k === 0) return pow(a, div(ONE, fromFloat(k)));
  if (sign(a) < 0 && k % 2 === 0) throw new Error('A negative number has no real square root');
  if (k < 0) return div(ONE, root(a, -k));
  if (isExact(a)) { const n = iroot(a.n, k), d = iroot(a.d, k); if (n !== null && d !== null) return frac(n, d); }
  const x = toNumber(a); return k === 2 ? Math.sqrt(x) : k === 3 ? Math.cbrt(x) : x < 0 ? -((-x) ** (1 / k)) : x ** (1 / k);
}
export function pow(a: Num, b: Num): Num {
  if (isExact(b) && b.d === 1n && isExact(a)) {
    const e = abs(b.n);
    if (isZero(a) && b.n < 0n) throw new Error('Dividing by zero has no answer');
    if (a.d === 1n && abs(a.n) <= 1n) return a.n === -1n ? int(e % 2n ? -1 : 1) : a.n === 0n ? (b.n === 0n ? ONE : ZERO) : ONE;
    if (e < 20000n && BigInt(Math.max(bits(a.n), bits(a.d))) * e < 40000n) { const r = frac(a.n ** e, a.d ** e); return b.n < 0n ? div(ONE, r) : r; }
  }
  if (isExact(b) && b.d <= 12n && b.d > 1n && isExact(a) && (sign(a) >= 0 || b.d % 2n === 1n)) { const r = root(a, Number(b.d)); if (isExact(r)) return pow(r, int(b.n)); if (sign(a) < 0) return toNumber(r) ** Number(b.n); }
  const r = toNumber(a) ** toNumber(b);
  if (Number.isNaN(r)) throw new Error('This power has no real answer');
  if (!Number.isFinite(r)) throw new Error('This is too large to work out');
  return r;
}
export function factorial(a: Num): Num {
  const n = toBig(a); if (n < 0n) throw new Error('A factorial needs a whole number from 0'); if (n > 3000n) throw new Error('This is too large to work out');
  let r = 1n; for (let i = 2n; i <= n; i++) r *= i; return int(r);
}
export const gcdNum = (a: Num, b: Num): Num => int(gcd(toBig(a), toBig(b)));
export const lcmNum = (a: Num, b: Num): Num => { const x = toBig(a), y = toBig(b); return x && y ? int(abs(x * y) / gcd(x, y)) : ZERO; };
export const choose = (n: Num, k: Num): Num => { const a = toBig(n), b = toBig(k); if (a < 0n || b < 0n) throw new Error('This needs whole numbers from 0'); if (b > a) return ZERO; const m = b * 2n > a ? a - b : b; if (m > 5000n) throw new Error('This is too large to work out'); let r = 1n; for (let i = 1n; i <= m; i++) r = (r * (a - m + i)) / i; return int(r); };

export interface NumStyle { decimal: '.' | ','; group: string; places: number | null; digits?: number }
export const PLAIN: NumStyle = { decimal: '.', group: '', places: null };
const grouped = (s: string, g: string) => (g && s.length > 3 ? s.replace(/\B(?=(\d{3})+(?!\d))/g, g) : s);
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹'; export const superscript = (s: string) => s.replace(/[-0-9]/g, (c) => (c === '-' ? '⁻' : SUP[+c]));

/** For people: at most 12 significant digits, or a fixed number of places. */
export function showNum(a: Num, st: NumStyle = PLAIN): string {
  if (!isExact(a)) { if (Number.isNaN(a)) return 'no number'; if (!Number.isFinite(a)) return a < 0 ? '−∞' : '∞'; a = Number(a.toPrecision(st.digits ?? 12)); }
  let x = isExact(a) ? a : fromFloat(a); if (!isExact(x)) return String(x);
  if (x.n === 0n) return st.places ? `0${st.decimal}${'0'.repeat(st.places)}` : '0';
  const minus = x.n < 0n ? '−' : ''; const m: Frac = { n: abs(x.n), d: x.d }; const size = Math.abs(toNumber(m)); const digits = st.digits ?? 12;
  const whole = m.d === 1n ? m.n.toString() : null;
  if ((whole ? whole.length > 21 : size >= 1e15) || (size < 1e-6 && (st.places === null || size < 10 ** -st.places / 2))) {
    if (whole === null || whole.length > 21) return minus + sci(m, digits, st);
  }
  if (whole !== null && st.places === null) return minus + grouped(whole, st.group);
  const places = st.places ?? Math.max(0, Math.min(18, digits - (m.n < m.d ? 0 : (m.n / m.d).toString().length)));
  const r = round(m, places) as Frac; const all = ((r.n * 10n ** BigInt(places)) / r.d).toString().padStart(places + 1, '0');
  const i = places ? all.slice(0, -places) : all; let f = places ? all.slice(-places) : ''; if (st.places === null) f = f.replace(/0+$/, '');
  return (r.n === 0n ? '' : minus) + grouped(i, st.group) + (f ? st.decimal + f : '');
}
export function sci(m: Frac, digits: number, st: NumStyle): string {
  // decimal exponent from the sizes of the two integers, then corrected
  let e = m.n.toString().length - m.d.toString().length; const ten = (k: number): Num => (k >= 0 ? int(10n ** BigInt(k)) : frac(1n, 10n ** BigInt(-k)));
  if (cmp(m, ten(e)) < 0) e--; let r = round(div(m, ten(e)), digits - 1); if (cmp(r, int(10)) >= 0) { e++; r = div(r, int(10)); }
  return `${showNum(r, { ...st, places: null, digits })} × 10${superscript(String(e))}`;
}
/** Exactly, for the clipboard: full digits, point as decimal mark, no groups. */
export const plainNum = (a: Num, digits = 15): string => { const s = showNum(a, { ...PLAIN, digits }).replace('−', '-'); if (!s.includes('×')) return s; if (isExact(a) && a.d === 1n && a.n.toString().length < 400) return a.n.toString(); return String(toNumber(a)); };

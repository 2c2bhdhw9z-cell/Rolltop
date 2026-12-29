// Money. Every amount is a whole number of the currency's smallest unit (cents for euros, yen for yen).
// Nothing in here ever puts an amount through a fraction: sums typed by the person are worked out exactly with whole numbers.

export interface Currency { code: string; name: string; symbol: string; digits: number }
export const CURRENCIES: Currency[] = ([
  ['EUR', 'Euro', '€', 2], ['USD', 'US dollar', '$', 2], ['GBP', 'Pound sterling', '£', 2], ['CHF', 'Swiss franc', 'CHF', 2], ['JPY', 'Japanese yen', '¥', 0], ['CAD', 'Canadian dollar', 'CA$', 2], ['AUD', 'Australian dollar', 'A$', 2], ['NZD', 'New Zealand dollar', 'NZ$', 2],
  ['SEK', 'Swedish krona', 'SEK', 2], ['NOK', 'Norwegian krone', 'NOK', 2], ['DKK', 'Danish krone', 'DKK', 2], ['ISK', 'Icelandic króna', 'ISK', 0], ['PLN', 'Polish złoty', 'zł', 2], ['CZK', 'Czech koruna', 'Kč', 2], ['HUF', 'Hungarian forint', 'Ft', 2], ['RON', 'Romanian leu', 'lei', 2], ['BGN', 'Bulgarian lev', 'лв', 2],
  ['TRY', 'Turkish lira', '₺', 2], ['UAH', 'Ukrainian hryvnia', '₴', 2], ['ILS', 'Israeli shekel', '₪', 2], ['AED', 'UAE dirham', 'AED', 2], ['SAR', 'Saudi riyal', 'SAR', 2], ['KWD', 'Kuwaiti dinar', 'KWD', 3], ['TND', 'Tunisian dinar', 'TND', 3], ['MAD', 'Moroccan dirham', 'MAD', 2], ['EGP', 'Egyptian pound', 'E£', 2],
  ['ZAR', 'South African rand', 'R', 2], ['NGN', 'Nigerian naira', '₦', 2], ['KES', 'Kenyan shilling', 'KSh', 2], ['INR', 'Indian rupee', '₹', 2], ['PKR', 'Pakistani rupee', 'Rs', 2], ['CNY', 'Chinese yuan', 'CN¥', 2], ['HKD', 'Hong Kong dollar', 'HK$', 2], ['TWD', 'New Taiwan dollar', 'NT$', 2], ['KRW', 'South Korean won', '₩', 0],
  ['SGD', 'Singapore dollar', 'S$', 2], ['MYR', 'Malaysian ringgit', 'RM', 2], ['THB', 'Thai baht', '฿', 2], ['IDR', 'Indonesian rupiah', 'Rp', 2], ['PHP', 'Philippine peso', '₱', 2], ['VND', 'Vietnamese dong', '₫', 0], ['BRL', 'Brazilian real', 'R$', 2], ['ARS', 'Argentine peso', 'ARS', 2], ['CLP', 'Chilean peso', 'CLP', 0], ['COP', 'Colombian peso', 'COP', 2], ['MXN', 'Mexican peso', 'MX$', 2],
] as [string, string, string, number][]).map(([code, name, symbol, digits]) => ({ code, name, symbol, digits }));
const byCode = new Map(CURRENCIES.map((c) => [c.code, c]));
export const currency = (code: string): Currency => byCode.get(code) ?? { code, name: code, symbol: code, digits: 2 };

const ten = (n: number) => 10n ** BigInt(n);
/** Rounds n/d to a whole number, halves away from zero. */
export function divRound(n: bigint, d: bigint): bigint { if (d < 0n) { n = -n; d = -d; } const neg = n < 0n; const a = neg ? -n : n; const r = (2n * a + d) / (2n * d); return neg ? -r : r; }

/** How this person's language writes numbers. */
export interface Marks { decimal: string; group: string }
export function marksOf(locale?: string): Marks { const p = new Intl.NumberFormat(locale).formatToParts(1234567.8); return { decimal: p.find((x) => x.type === 'decimal')?.value || '.', group: p.find((x) => x.type === 'group')?.value || ',' }; }
const own = marksOf();

/** '1,234.50' from 123450. */
export function plainAmount(minor: number, digits = 2, marks: Marks = own, group = true): string {
  const neg = minor < 0; const s = String(Math.abs(Math.trunc(minor))).padStart(digits + 1, '0'); const whole = digits ? s.slice(0, -digits) : s; const rest = digits ? s.slice(-digits) : '';
  return `${neg ? '−' : ''}${group ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, marks.group) : whole}${digits ? marks.decimal + rest : ''}`;
}
/** With the sign of the currency: '€1,234.50', '−€3.00', '12.00 CHF'. */
export function money(minor: number, code: string, o: { plus?: boolean } = {}): string {
  const c = currency(code); const n = plainAmount(Math.abs(minor), c.digits); const sign = minor < 0 ? '−' : o.plus && minor > 0 ? '+' : '';
  return c.symbol.length > 1 && /^[A-Za-zč]/.test(c.symbol) && !/[$¥]/.test(c.symbol) ? `${sign}${n} ${c.symbol}` : `${sign}${c.symbol}${n}`;
}
/** Without cents, for the axes of charts. */
export function roundMoney(minor: number, code: string): string { const c = currency(code); const whole = Number(divRound(BigInt(Math.trunc(minor)), ten(c.digits))); const sign = whole < 0 ? '−' : ''; const n = plainAmount(Math.abs(whole), 0); return c.symbol.length > 1 && /^[A-Za-zč]/.test(c.symbol) && !/[$¥]/.test(c.symbol) ? `${sign}${n} ${c.symbol}` : `${sign}${c.symbol}${n}`; }
/** For CSV files: always a point, never groups. */
export const csvAmount = (minor: number, digits: number) => { const s = String(Math.abs(minor)).padStart(digits + 1, '0'); return (minor < 0 ? '-' : '') + (digits ? `${s.slice(0, -digits)}.${s.slice(-digits)}` : s); };

/** Reads one number as written: '1.234,56', '1,234.56', "1'234.50", '12,5'. Gives digits as a fraction n/d, or null. */
export function readNumber(text: string, digits: number, marks?: Marks | null): { n: bigint; d: bigint } | null {
  let s = text.replace(/[\s'’\u00a0\u202f_]/g, ''); if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
  const dots = (s.match(/\./g) || []).length; const commas = (s.match(/,/g) || []).length; let dec = '';
  if (marks) dec = marks.decimal;
  else if (dots && commas) dec = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
  else if (dots + commas === 1) { const m = dots ? '.' : ','; const [a, b] = s.split(m); dec = b.length === 3 && digits !== 3 && /^[1-9]\d{0,2}$/.test(a) ? '' : m; } // 1.234 is a thousand and more, 0.125 is not
  if (dec && s.split(dec).length > 2) return null;
  const [whole, rest = ''] = dec ? s.split(dec) : [s]; if (/[.,]/.test(rest)) return null;
  if (/[.,]/.test(whole) && !/^\d{1,3}([.,]\d{2,3})*[.,]\d{3}$/.test(whole)) return null;
  const w = whole.replace(/[.,]/g, ''); return { n: BigInt((w || '0') + rest), d: ten(rest.length) };
}
/**
 * What a person types into an amount field, as whole minor units: '12.50', '1.234,56', and small sums: '48.60/3', '12+3.20', '2*4,99'.
 * null when it is not an amount.
 */
export function parseAmount(text: string, digits = 2): number | null {
  const s = text.replace(/[€$£¥₹₩₺₴₪₦₱₫฿]|\b[A-Z]{3}\b/g, '').replace(/[−–]/g, '-').replace(/[×x]/gi, '*').replace(/[÷:]/g, '/').trim(); if (!s) return null;
  let i = 0; type F = { n: bigint; d: bigint }; const skip = () => { while (s[i] === ' ') i++; };
  const atom = (): F | null => { skip(); if (s[i] === '-') { i++; const a = atom(); return a && { n: -a.n, d: a.d }; } if (s[i] === '+') { i++; return atom(); } if (s[i] === '(') { i++; const a = sum(); skip(); if (!a || s[i] !== ')') return null; i++; return a; } const m = /^\d[\d.,'’\u00a0\u202f]*(?: \d{3}(?!\d)[\d.,]*)*|^[.,]\d+/.exec(s.slice(i)); if (!m) return null; i += m[0].length; return readNumber(m[0], digits); };
  const product = (): F | null => { let a = atom(); for (;;) { skip(); const op = s[i]; if (!a || (op !== '*' && op !== '/')) return a; i++; const b = atom(); if (!b || (op === '/' && b.n === 0n)) return null; a = op === '*' ? { n: a.n * b.n, d: a.d * b.d } : { n: a.n * b.d, d: a.d * b.n }; } };
  const sum = (): F | null => { let a = product(); for (;;) { skip(); const op = s[i]; if (!a || (op !== '+' && op !== '-')) return a; i++; const b = product(); if (!b) return null; a = { n: op === '+' ? a.n * b.d + b.n * a.d : a.n * b.d - b.n * a.d, d: a.d * b.d }; } };
  const r = sum(); skip(); if (!r || i < s.length) return null;
  const v = Number(divRound(r.n * ten(digits), r.d)); return Number.isSafeInteger(v) && Math.abs(v) < 1e14 ? v : null;
}

/** Rates are kept as whole millionths: 1 USD = 0.92 EUR is 920000. */
export const RATE = 1_000_000;
export type Rates = Record<string, number>;
export function parseRate(text: string): number | null { const r = readNumber(text, 3) ?? null; if (!r) return null; const v = Number(divRound(r.n * BigInt(RATE), r.d)); return v > 0 && Number.isSafeInteger(v) ? v : null; }
export const showRate = (micro: number) => { const s = plainAmount(micro, 6, own, false); return s.replace(/0+$/, '').replace(/[^\d]$/, ''); };
/** Changes an amount into the main currency with the person's own rate. null when there is no rate yet. */
export function convert(minor: number, from: string, to: string, rates: Rates): number | null {
  if (from === to) return minor; const r = rates[from]; if (!r) return null;
  return Number(divRound(BigInt(minor) * BigInt(r) * ten(currency(to).digits), BigInt(RATE) * ten(currency(from).digits)));
}
/** Shares an amount into n parts that differ by at most one cent and add up exactly. */
export function shareOut(total: number, parts: number): number[] { const base = Math.trunc(total / parts); let left = total - base * parts; const step = Math.sign(left); return Array.from({ length: parts }, () => { if (left) { left -= step; return base + step; } return base; }); }

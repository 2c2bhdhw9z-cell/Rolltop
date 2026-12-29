// The book-keeping itself, without any interface: balances, repeating entries, budgets, goals, reports, CSV.
import { convert, currency, readNumber, divRound, type Rates, type Marks } from './money.ts';

export type Rec<T> = T & { id: string; createdAt: number; updatedAt: number };
export type AccountKind = 'bank' | 'cash' | 'savings' | 'card' | 'loan' | 'other';
export interface Account { name: string; kind: AccountKind; currency: string; opening: number; order: number; closed?: boolean; note?: string; reconciled?: { date: string; balance: number } }
export interface Category { name: string; kind: 'out' | 'in'; tone: string; order: number; carry?: boolean; hidden?: boolean }
export interface Split { cat: string; amount: number; note?: string }
export interface Entry {
  account: string; date: string; payee: string; amount: number; note?: string; cat?: string; splits?: Split[]; tags?: string[]; state?: 'c' | 'r';
  pair?: string; repeat?: string; batch?: string; /** for Find */ category?: string; text?: string; what?: string;
}
export type Unit = 'day' | 'week' | 'month' | 'year';
export interface Repeat { account: string; payee: string; amount: number; note?: string; cat?: string; splits?: Split[]; tags?: string[]; to?: string; toAmount?: number; unit: Unit; every: number; start: string; next: string; until?: string; auto: boolean; remind?: boolean; paused?: boolean }
export interface Budget { month: string; cat: string; amount: number }
export interface Goal { name: string; target: number; currency: string; by?: string; account?: string; puts?: { id: string; date: string; amount: number }[]; order: number; tone: string; reached?: string }

// ---- days
const p2 = (n: number) => String(n).padStart(2, '0');
export const ymd = (y: number, m: number, d: number) => `${String(y).padStart(4, '0')}-${p2(m)}-${p2(d)}`;
export const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const parts = (day: string) => day.split('-').map(Number) as [number, number, number];
export const plusDays = (day: string, n: number) => { const [y, m, d] = parts(day); const x = new Date(Date.UTC(y, m - 1, d + n)); return ymd(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate()); };
export const plusMonths = (month: string, n: number) => { const [y, m] = month.split('-').map(Number); const i = y * 12 + (m - 1) + n; return `${String(Math.floor(i / 12)).padStart(4, '0')}-${p2((((i % 12) + 12) % 12) + 1)}`; };
export const monthOf = (day: string) => day.slice(0, 7);
export const firstDay = (month: string) => `${month}-01`;
export const lastDay = (month: string) => { const [y, m] = month.split('-').map(Number); return ymd(y, m, daysIn(y, m)); };
export const daysBetween = (a: string, b: string) => { const [y, m, d] = parts(a); const [y2, m2, d2] = parts(b); return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y, m - 1, d)) / 86400000); };
export const monthsBetween = (a: string, b: string) => { const [y, m] = a.split('-').map(Number); const [y2, m2] = b.split('-').map(Number); return (y2 - y) * 12 + m2 - m; };
export const isDay = (s: any): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && (() => { const [y, m, d] = parts(s); return m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m); })();

// ---- repeating
/** The k-th day of a repeat that starts on `start`. The 31st becomes the last day of short months and comes back afterwards. */
export function nth(start: string, unit: Unit, every: number, k: number): string {
  if (unit === 'day') return plusDays(start, k * every); if (unit === 'week') return plusDays(start, 7 * k * every);
  const [y, m, d] = parts(start); const month = plusMonths(`${y}-${p2(m)}`, k * every * (unit === 'year' ? 12 : 1)); const [y2, m2] = month.split('-').map(Number); return ymd(y2, m2, Math.min(d, daysIn(y2, m2)));
}
/** The first day of the repeat that is later than `day`. */
export function nextAfter(r: Pick<Repeat, 'start' | 'unit' | 'every'>, day: string): string {
  if (day < r.start) return r.start;
  let k = r.unit === 'day' ? Math.floor(daysBetween(r.start, day) / r.every) : r.unit === 'week' ? Math.floor(daysBetween(r.start, day) / (7 * r.every)) : Math.floor(monthsBetween(monthOf(r.start), monthOf(day)) / (r.every * (r.unit === 'year' ? 12 : 1)));
  k = Math.max(0, k - 1); while (nth(r.start, r.unit, r.every, k) <= day) k++; return nth(r.start, r.unit, r.every, k);
}
export const ended = (r: Repeat) => !!r.until && r.next > r.until;
/** Days on which this repeat should have been written by now, oldest first. */
export function dueDays(r: Repeat, today: string, limit = 60): string[] { const out: string[] = []; if (r.paused) return out; let d = r.next; while (d <= today && (!r.until || d <= r.until) && out.length < limit) { out.push(d); d = nextAfter(r, d); } return out; }
/** Days still to come up to `to`. */
export function comingDays(r: Repeat, from: string, to: string, limit = 400): string[] { const out: string[] = []; if (r.paused) return out; let d = r.next; while (d <= to && (!r.until || d <= r.until) && out.length < limit) { if (d >= from) out.push(d); d = nextAfter(r, d); } return out; }
export function sayRepeat(r: Pick<Repeat, 'unit' | 'every'>): string { const n = r.every; if (n === 1) return `Every ${r.unit}`; if (r.unit === 'month' && n === 3) return 'Every quarter'; return `Every ${n} ${r.unit}s`; }

// ---- balances
export const byDate = (a: Rec<Entry>, b: Rec<Entry>) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
/** Balance per account up to and including `day` (all days when left out). */
export function balances(accounts: Rec<Account>[], entries: Rec<Entry>[], day?: string): Map<string, number> { const m = new Map(accounts.map((a) => [a.id, a.opening || 0])); for (const e of entries) if ((!day || e.date <= day) && m.has(e.account)) m.set(e.account, m.get(e.account)! + e.amount); return m; }
/** The balance after each entry of one account, by entry id. */
export function running(account: Rec<Account>, entries: Rec<Entry>[]): Map<string, number> { let b = account.opening || 0; const m = new Map<string, number>(); for (const e of entries.filter((x) => x.account === account.id).sort(byDate)) { b += e.amount; m.set(e.id, b); } return m; }
/** Sum of all accounts in the main currency. `missing` are currencies without a rate. */
export function total(accounts: Rec<Account>[], bal: Map<string, number>, main: string, rates: Rates) { let sum = 0; const missing = new Set<string>(); for (const a of accounts) { const v = convert(bal.get(a.id) ?? 0, a.currency, main, rates); if (v === null) missing.add(a.currency); else sum += v; } return { sum, missing: [...missing] }; }

/** The parts of an entry by category. Transfers have none. */
export function partsOf(e: Entry): Split[] { if (e.pair) return []; if (e.splits?.length) return e.splits; return [{ cat: e.cat || '', amount: e.amount }]; }
export const splitsLeft = (amount: number, splits: Split[]) => amount - splits.reduce((s, x) => s + x.amount, 0);

// ---- budgets
export const budgetId = (month: string, cat: string) => `${month}:${cat}`;
export interface BudgetLine { cat: string; budget: number; set: boolean; spent: number; carried: number; left: number }
/** Spent per month and category in the main currency; money that came back counts against it. */
export function spending(entries: Rec<Entry>[], accounts: Map<string, Rec<Account>>, main: string, rates: Rates): Map<string, number> { const m = new Map<string, number>(); for (const e of entries) { const a = accounts.get(e.account); if (!a) continue; for (const p of partsOf(e)) { const v = convert(p.amount, a.currency, main, rates); if (v === null) continue; const k = budgetId(monthOf(e.date), p.cat); m.set(k, (m.get(k) ?? 0) - v); } } return m; }
export function budgetLine(cat: Rec<Category>, month: string, budgets: Map<string, number>, spent: Map<string, number>, firstMonth: string): BudgetLine {
  let carried = 0; if (cat.carry) for (let m = firstMonth; m < month; m = plusMonths(m, 1)) { const b = budgets.get(budgetId(m, cat.id)); if (b === undefined && !carried) continue; carried += (b ?? 0) - (spent.get(budgetId(m, cat.id)) ?? 0); }
  const b = budgets.get(budgetId(month, cat.id)); const s = spent.get(budgetId(month, cat.id)) ?? 0; return { cat: cat.id, budget: b ?? 0, set: b !== undefined, spent: s, carried, left: carried + (b ?? 0) - s };
}

// ---- goals
export function goalState(g: Goal, saved: number, today: string) {
  const missing = Math.max(0, g.target - saved); const part = g.target > 0 ? Math.min(1, Math.max(0, saved / g.target)) : 0; let perMonth: number | null = null; let months = 0;
  if (g.by && missing) { months = Math.max(1, monthsBetween(monthOf(today), monthOf(g.by)) + (g.by.slice(8) >= today.slice(8) ? 0 : -1)); perMonth = Math.ceil(missing / months); }
  return { saved, missing, part, perMonth, months, late: !!g.by && g.by < today && missing > 0 };
}

// ---- reports
export interface Range { from: string; to: string }
export const inRange = (e: { date: string }, r: Range) => e.date >= r.from && e.date <= r.to;
interface Ctx { accounts: Map<string, Rec<Account>>; main: string; rates: Rates; only?: string }
const each = (entries: Rec<Entry>[], r: Range, c: Ctx, fn: (e: Rec<Entry>, p: Split, v: number) => void) => { for (const e of entries) { if (!inRange(e, r) || (c.only && e.account !== c.only)) continue; const a = c.accounts.get(e.account); if (!a) continue; for (const p of partsOf(e)) { const v = convert(p.amount, a.currency, c.main, c.rates); if (v !== null) fn(e, p, v); } } };
/** Money per category: `side` 'out' gives what was spent (as positive numbers), 'in' what came in. */
export function byCategory(entries: Rec<Entry>[], r: Range, c: Ctx, side: 'out' | 'in', kindOf: (cat: string) => 'out' | 'in' | null) {
  const m = new Map<string, { amount: number; count: number }>(); each(entries, r, c, (_, p, v) => { const k = kindOf(p.cat) ?? (v < 0 ? 'out' : 'in'); if (k !== side) return; const x = m.get(p.cat) ?? { amount: 0, count: 0 }; x.amount += side === 'out' ? -v : v; x.count++; m.set(p.cat, x); });
  return [...m].map(([cat, x]) => ({ cat, ...x })).sort((a, b) => b.amount - a.amount);
}
export function byMonth(entries: Rec<Entry>[], r: Range, c: Ctx) {
  const m = new Map<string, { in: number; out: number }>(); for (let x = monthOf(r.from); x <= monthOf(r.to); x = plusMonths(x, 1)) m.set(x, { in: 0, out: 0 });
  each(entries, r, c, (e, _, v) => { const x = m.get(monthOf(e.date)); if (!x) return; if (v >= 0) x.in += v; else x.out -= v; }); return [...m].map(([month, x]) => ({ month, ...x, net: x.in - x.out }));
}
export function byPayee(entries: Rec<Entry>[], r: Range, c: Ctx) { const m = new Map<string, { name: string; amount: number; count: number; last: string }>(); each(entries, r, c, (e, _, v) => { const k = e.payee.trim().toLowerCase(); const x = m.get(k) ?? { name: e.payee.trim(), amount: 0, count: 0, last: '' }; x.amount += v; x.count++; if (e.date > x.last) { x.last = e.date; if (e.payee.trim()) x.name = e.payee.trim(); } m.set(k, x); }); return [...m.values()].sort((a, b) => a.amount - b.amount); }
/** What there was at the end of each step, in the main currency. */
export function worth(entries: Rec<Entry>[], accounts: Rec<Account>[], r: Range, main: string, rates: Rates, only?: string) {
  const use = accounts.filter((a) => (only ? a.id === only : true) && convert(0, a.currency, main, rates) !== null); const bal = new Map(use.map((a) => [a.id, a.opening || 0])); const list = entries.filter((e) => bal.has(e.account)).sort(byDate); const days = daysBetween(r.from, r.to); const step = days <= 100 ? 1 : days <= 800 ? 7 : 30; const out: { day: string; amount: number }[] = []; let i = 0;
  const add = (day: string) => { while (i < list.length && list[i].date <= day) { bal.set(list[i].account, bal.get(list[i].account)! + list[i].amount); i++; } let s = 0; for (const a of use) s += convert(bal.get(a.id)!, a.currency, main, rates)!; out.push({ day, amount: s }); };
  for (let d = r.from; d < r.to; d = plusDays(d, step)) add(d); add(r.to); return out;
}

// ---- CSV
/** Reads CSV with quotes, any line ends and `,` `;` tab or `|` between the fields. */
export function parseCsv(text: string, sep?: string): { rows: string[][]; sep: string } {
  text = text.replace(/^\uFEFF/, ''); sep ??= guessSep(text); const rows: string[][] = []; let row: string[] = []; let f = ''; let q = false; let was = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i]; if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; continue; } if (ch === '"' && !f.trim()) { q = true; f = ''; was = true; } else if (ch === sep) { row.push(was ? f : f.trim()); f = ''; was = false; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(was ? f : f.trim()); f = ''; was = false; if (row.some((x) => x !== '')) rows.push(row); row = []; } else if (!was || ch.trim()) f += ch; }
  if (f || row.length) { row.push(was ? f : f.trim()); if (row.some((x) => x !== '')) rows.push(row); }
  return { rows, sep };
}
export function guessSep(text: string): string { const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 20); let best = ','; let score = -1; for (const s of [';', ',', '\t', '|']) { const n = lines.map((l) => l.replace(/"(?:[^"]|"")*"/g, '').split(s).length - 1); const max = Math.max(...n); if (!max) continue; const same = n.filter((x) => x === max).length / n.length; const v = same * 10 + Math.min(max, 12) / 4; if (v > score) { score = v; best = s; } } return best; }
export type Column = 'date' | 'payee' | 'note' | 'amount' | 'out' | 'in' | 'category' | 'skip';
export type DayOrder = 'ymd' | 'dmy' | 'mdy';
const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, mär: 3, mrz: 3, apr: 4, may: 5, mai: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, dez: 12 };
export function readDay(text: string, order: DayOrder): string | null {
  const t = text.trim(); if (!t) return null; let m = /^(\d{4})[-/. ]?(\d{1,2})[-/. ]?(\d{1,2})(?:[T ].*)?$/.exec(t); if (m) { const s = ymd(+m[1], +m[2], +m[3]); return isDay(s) ? s : null; }
  m = /^(\d{1,2})[-/. ]+(\d{1,2})[-/. ]+(\d{2,4})(?:[T ,].*)?$/.exec(t); if (m) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; const s = order === 'mdy' ? ymd(y, +m[1], +m[2]) : ymd(y, +m[2], +m[1]); return isDay(s) ? s : null; }
  m = /^(\d{1,2})[-. ]+([A-Za-zä]{3,9})\.?[-. ,]+(\d{2,4})/.exec(t) || (() => { const k = /^([A-Za-zä]{3,9})\.? (\d{1,2}),? (\d{4})/.exec(t); return k ? ([k[0], k[2], k[1], k[3]] as any) : null; })(); if (m) { const mo = MONTHS[m[2].slice(0, 3).toLowerCase()]; if (!mo) return null; const s = ymd(m[3].length === 2 ? 2000 + +m[3] : +m[3], mo, +m[1]); return isDay(s) ? s : null; }
  return null;
}
export function guessOrder(values: string[]): DayOrder { const v = values.filter((x) => x.trim()); if (v.length && v.every((x) => /^\d{4}/.test(x.trim()))) return 'ymd'; const ok = (o: DayOrder) => v.filter((x) => readDay(x, o)).length; const d = ok('dmy'); const m = ok('mdy'); return m > d ? 'mdy' : 'dmy'; }
/** Which mark stands before the cents in this column? */
export function guessDecimal(values: string[]): '.' | ',' { let dot = 0; let com = 0; for (const v of values) { const m = /([.,])(\d+)\D*$/.exec(v.trim()); if (!m) continue; const w = m[2].length === 3 ? 0.4 : 1; if (m[1] === '.') dot += w; else com += w; } return com > dot ? ',' : '.'; }
/** '-1.234,50 EUR', '(12.00)', '12.00-', '12.00 DR' to minor units. */
export function readAmount(text: string, digits: number, decimal: '.' | ','): number | null {
  let t = text.trim(); if (!t) return null; const neg = /^\(.*\)$/.test(t) || /[-−]/.test(t) || /\b(DR|D|S)$/i.test(t); t = t.replace(/[^\d.,']/g, ''); const other = decimal === '.' ? ',' : '.'; t = t.split(other).join('');
  const r = readNumber(t, digits, { decimal, group: other } as Marks); if (!r) return null; const v = Number(divRound(r.n * 10n ** BigInt(digits), r.d)); return neg ? -v : v;
}
const NAMES: [Column, RegExp][] = [['date', /date|datum|fecha|buchungstag|valuta|\bdag\b|\bday\b|tag$/i], ['in', /credit|\bin\b|money in|paid in|deposit|haben|eingang|income|received/i], ['out', /debit|\bout\b|money out|paid out|withdraw|\bsoll\b|ausgang|spent/i], ['amount', /amount|betrag|umsatz|value|importe|montant|bedrag|sum\b/i], ['category', /categor|kategorie/i], ['payee', /payee|name|merchant|empf|beg[üu]nstigt|auftraggeber|counterparty|description|beneficiary|who|text|libell/i], ['note', /note|memo|reference|purpose|verwendung|details|comment|info|remittance/i]];
/** What each column most likely holds, from its heading and its values. */
export function guessColumns(head: string[] | null, rows: string[][]): Column[] {
  const n = Math.max(head?.length ?? 0, ...rows.slice(0, 50).map((r) => r.length)); const out: Column[] = Array(n).fill('skip'); const taken = new Set<Column>(); const take = (i: number, c: Column) => { out[i] = c; taken.add(c); };
  if (head) for (const [c, re] of NAMES) { if (taken.has(c)) continue; const i = head.findIndex((h, k) => out[k] === 'skip' && re.test(h) && !(/balance|saldo/i.test(h))); if (i >= 0) take(i, c); }
  const col = (i: number) => rows.slice(0, 50).map((r) => r[i] ?? '').filter((x) => x.trim()); const share = (v: string[], f: (x: string) => boolean) => (v.length ? v.filter(f).length / v.length : 0);
  if (!taken.has('date')) for (let i = 0; i < n; i++) if (out[i] === 'skip' && share(col(i), (x) => !!(readDay(x, 'dmy') || readDay(x, 'mdy'))) > 0.8) { take(i, 'date'); break; }
  if (!taken.has('amount') && !taken.has('out') && !taken.has('in')) { let last = -1; for (let i = 0; i < n; i++) if (out[i] === 'skip' && !/balance|saldo/i.test(head?.[i] ?? '') && share(col(i), (x) => /^[(+\-−]?\s*[€$£]?\s*[\d.,' ]+\)?\s*([A-Z]{3}|€)?$/.test(x.trim()) && /\d/.test(x)) > 0.8) { last = i; if (share(col(i), (x) => /[-−(]/.test(x)) > 0) break; } if (last >= 0) take(last, 'amount'); }
  if (!taken.has('payee')) { let b = -1; let len = 0; for (let i = 0; i < n; i++) if (out[i] === 'skip') { const v = col(i); const l = v.reduce((s, x) => s + (/[A-Za-z]{2}/.test(x) ? x.length : 0), 0) / (v.length || 1); if (l > len) { len = l; b = i; } } if (b >= 0 && len > 2) take(b, 'payee'); }
  if (taken.has('amount')) { for (let i = 0; i < n; i++) if (out[i] === 'in' || out[i] === 'out') out[i] = 'skip'; }
  return out;
}
export const looksLikeHead = (rows: string[][]) => rows.length > 1 && !rows[0].some((x) => readDay(x, 'dmy') || readDay(x, 'mdy')) && rows[0].filter((x) => /[A-Za-z]/.test(x)).length >= Math.min(2, rows[0].length);
export interface ImportRow { line: number; date: string | null; payee: string; note: string; amount: number | null; category: string; same: boolean }
export function readRows(rows: string[][], cols: Column[], o: { order: DayOrder; decimal: '.' | ','; flip: boolean; digits: number }): ImportRow[] {
  const at = (r: string[], c: Column) => cols.flatMap((x, i) => (x === c && r[i]?.trim() ? [r[i].trim()] : [])).join(' '); const num = (t: string) => readAmount(t, o.digits, o.decimal);
  return rows.map((r, line) => { let amount: number | null = null; if (cols.includes('amount')) amount = num(at(r, 'amount')); else { const i = num(at(r, 'in')); const u = num(at(r, 'out')); if (i !== null || u !== null) amount = Math.abs(i ?? 0) - Math.abs(u ?? 0); } if (amount !== null && o.flip) amount = -amount; return { line, date: readDay(at(r, 'date'), o.order), payee: at(r, 'payee').replace(/\s+/g, ' ').slice(0, 200), note: at(r, 'note').replace(/\s+/g, ' ').slice(0, 1000), amount, category: at(r, 'category'), same: false }; });
}
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/** Marks rows that are already in the book: same day and amount, and a payee that fits. Each entry answers for one row only. */
export function markSame(rows: ImportRow[], entries: Entry[]): ImportRow[] { const pool = new Map<string, Entry[]>(); for (const e of entries) { const k = `${e.date}|${e.amount}`; const l = pool.get(k); if (l) l.push(e); else pool.set(k, [e]); } return rows.map((r) => { const l = pool.get(`${r.date}|${r.amount}`); if (!l) return r; const a = plain(r.payee); const i = l.findIndex((e) => { const b = plain(e.payee); return !a || !b || a.includes(b) || b.includes(a); }); if (i < 0) return r; l.splice(i, 1); return { ...r, same: true }; }); }
/** The category this payee usually gets: the latest entry with the same name wins. */
export function habits(entries: Rec<Entry>[]): Map<string, { cat: string; amount: number; payee: string; account: string; count: number }> { const m = new Map(); for (const e of [...entries].sort(byDate)) { const k = plain(e.payee); if (!k || e.pair) continue; const old = m.get(k); m.set(k, { cat: e.cat || (e.splits ? '' : old?.cat ?? ''), amount: e.amount, payee: e.payee, account: e.account, count: (old?.count ?? 0) + 1 }); } return m; }
export const habitOf = (m: ReturnType<typeof habits>, payee: string) => m.get(plain(payee));
export const toCsv = (rows: (string | number)[][]) => rows.map((r) => r.map((x) => { const s = String(x ?? ''); return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\r\n') + '\r\n';
export const digitsOf = (code: string) => currency(code).digits;

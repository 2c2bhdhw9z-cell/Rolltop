// Dates in words. Pure functions without imports, so that the web, the server and the tests can all use them.
//   parseQuick('Pay rent tomorrow 9am !high #home every month', new Date())
//   nextRepeat(rule, '2027-01-31')  ->  '2027-02-28'
// Days are 'YYYY-MM-DD', times are 'HH:MM', always in the person's own time.

export interface RepeatRule {
  every: number; unit: 'day' | 'week' | 'month' | 'year';
  /** For weeks: 0 is Sunday, 6 is Saturday. */
  days?: number[];
  /** For months and years: the day that is meant. 31 becomes the last day in short months and 31 again after them. */
  monthDay?: number;
  /** For years: 1 to 12. */
  month?: number;
  /** For months: the first (1) to fourth, or the last (-1), of a weekday. */
  nth?: { n: number; day: number };
  /** Count from the day it was done, not from the day it was due. */
  fromDone?: boolean;
  /** The last day it may fall on. */
  until?: string;
}
export type SpanKind = 'date' | 'time' | 'repeat' | 'priority' | 'tag' | 'project' | 'length';
export interface Span { from: number; to: number; kind: SpanKind }
export interface Quick {
  title: string; due?: string; time?: string;
  /** 3 high, 2 medium, 1 low */
  priority?: number;
  tags: string[]; project?: string; repeat?: RepeatRule; spans: Span[];
  /** Only with `lengths`: the end as a time, or how long it takes. */
  endTime?: string; minutes?: number;
}
export interface QuickOptions {
  /** 3/4 is the 4th of March. Default: the 3rd of April. */
  monthFirst?: boolean;
  /** Names that may contain spaces, so that "+Spring cleaning" is found whole. */
  projects?: string[];
  /** Pieces of the text that the person said are only words, for example ['tomorrow']. */
  plain?: string[];
  /** Also read "9-10am", "from 9 to 11" and "for 2 hours". For the calendar. */
  lengths?: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');
const key = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const day = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const plus = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
const monthLength = (y: number, m0: number) => new Date(y, m0 + 1, 0, 12).getDate();
const inMonth = (y: number, m0: number, d: number) => { const b = new Date(y, m0, 1, 12); return new Date(b.getFullYear(), b.getMonth(), Math.min(d, monthLength(b.getFullYear(), b.getMonth())), 12); };
const nthOf = (y: number, m0: number, n: number, wd: number) => {
  if (n < 0) { const last = new Date(y, m0 + 1, 0, 12); return plus(last, -((last.getDay() - wd + 7) % 7)); }
  const first = new Date(y, m0, 1, 12); return plus(first, ((wd - first.getDay() + 7) % 7) + (n - 1) * 7);
};

// ---- repeats

/** Does the rule itself allow this day? Only looks at weekday, day of the month and month, not at "every 2nd". */
function fits(r: RepeatRule, d: Date): boolean {
  if (r.unit === 'week') return !r.days?.length || r.days.includes(d.getDay());
  if (r.unit === 'month' && r.nth) return key(nthOf(d.getFullYear(), d.getMonth(), r.nth.n, r.nth.day)) === key(d);
  if (r.unit === 'month' || r.unit === 'year') {
    if (r.unit === 'year' && r.month && d.getMonth() + 1 !== r.month) return false;
    return !r.monthDay || d.getDate() === Math.min(r.monthDay, monthLength(d.getFullYear(), d.getMonth()));
  }
  return true;
}
/** The first day on or after `from` that the rule allows. */
export function firstRepeat(rule: RepeatRule, from: string | Date): string {
  let d = typeof from === 'string' ? day(from) : from;
  for (let i = 0; i < 1500 && !fits(rule, d); i++) d = plus(d, 1);
  return key(d);
}
function step(r: RepeatRule, d: Date): Date {
  const n = Math.max(1, Math.floor(r.every) || 1);
  if (r.unit === 'day') return plus(d, n);
  if (r.unit === 'week') {
    const days = r.days?.length ? r.days : [d.getDay()]; const at = (d.getDay() + 6) % 7; // Monday is 0
    const list = days.map((x) => (x + 6) % 7).sort((a, b) => a - b); const later = list.find((x) => x > at);
    return later !== undefined ? plus(d, later - at) : plus(d, n * 7 - at + list[0]);
  }
  if (r.unit === 'month') {
    if (r.nth) {
      const here = nthOf(d.getFullYear(), d.getMonth(), r.nth.n, r.nth.day); if (n === 1 && here > d) return here;
      const m = new Date(d.getFullYear(), d.getMonth() + n, 1, 12); return nthOf(m.getFullYear(), m.getMonth(), r.nth.n, r.nth.day);
    }
    const want = r.monthDay || d.getDate(); const here = inMonth(d.getFullYear(), d.getMonth(), want);
    return n === 1 && key(here) > key(d) ? here : inMonth(d.getFullYear(), d.getMonth() + n, want);
  }
  const m0 = (r.month || d.getMonth() + 1) - 1; const here = inMonth(d.getFullYear(), m0, r.monthDay || d.getDate());
  return n === 1 && key(here) > key(d) ? here : inMonth(d.getFullYear() + n, m0, r.monthDay || d.getDate());
}
/**
 * The next day after `from`. With `after` (usually today) it skips what was missed: the result is later than both.
 * Returns null when the rule has ended.
 */
export function nextRepeat(rule: RepeatRule, from: string | Date, after?: string | Date): string | null {
  let d = typeof from === 'string' ? day(from) : new Date(from.getFullYear(), from.getMonth(), from.getDate(), 12);
  const floor = after === undefined ? '' : typeof after === 'string' ? after : key(after);
  if (rule.unit === 'day' && floor > key(d)) { const n = Math.max(1, rule.every); const gap = Math.round((+day(floor) - +d) / 864e5); d = plus(d, Math.floor(gap / n) * n); }
  for (let i = 0; i < 5000; i++) { d = step(rule, d); if (key(d) > floor) { const k = key(d); return rule.until && k > rule.until ? null : k; } }
  return null;
}

const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']; const SHORT = DAY.map((d) => d.slice(0, 3));
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const join = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
/** "Every 2 weeks on Mon and Thu", "Every month on the 31st" */
export function describeRepeat(r: RepeatRule): string {
  const each = r.every > 1 ? `Every ${r.every} ${r.unit}s` : `Every ${r.unit}`; let s = each;
  if (r.unit === 'week' && r.days?.length) {
    const l = [...r.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)); const is = l.join();
    const names = is === '1,2,3,4,5' ? 'weekday' : is === '6,0' ? 'weekend' : l.length === 1 ? DAY[l[0]] : l.length === 7 ? 'day' : join(l.map((d) => SHORT[d]));
    s = r.every > 1 ? `${each} on ${is === '1,2,3,4,5' ? 'weekdays' : is === '6,0' ? 'the weekend' : l.length === 7 ? 'every day' : names}` : `Every ${names}`;
  } else if (r.unit === 'month' && r.nth) s = `${each} on the ${r.nth.n < 0 ? 'last' : ['first', 'second', 'third', 'fourth'][r.nth.n - 1]} ${DAY[r.nth.day]}`;
  else if (r.unit === 'month' && r.monthDay) s = `${each} on the ${r.monthDay === 31 ? 'last day' : ordinal(r.monthDay)}`;
  else if (r.unit === 'year' && r.month && r.monthDay) s = `${each} on ${r.monthDay} ${MONTH[r.month - 1]}`;
  if (r.fromDone) s += ', counted from when it is done';
  if (r.until) { const u = day(r.until); s += ` until ${u.getDate()} ${MONTH[u.getMonth()].slice(0, 3)} ${u.getFullYear()}`; }
  return s;
}

// ---- reading a line of text

const WD: Record<string, number> = { sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tues: 2, tue: 2, wednesday: 3, weds: 3, wed: 3, thursday: 4, thurs: 4, thur: 4, thu: 4, friday: 5, fri: 5, saturday: 6, sat: 6 };
const MO: Record<string, number> = { january: 0, jan: 0, february: 1, feb: 1, march: 2, mar: 2, april: 3, apr: 3, may: 4, june: 5, jun: 5, july: 6, jul: 6, august: 7, aug: 7, september: 8, sept: 8, sep: 8, october: 9, oct: 9, november: 10, nov: 10, december: 11, dec: 11 };
const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, other: 2, second: 2, third: 3 };
const NTH: Record<string, number> = { first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, last: -1 };
const HOUR: Record<string, string> = { morning: '09:00', lunchtime: '12:30', noon: '12:00', midday: '12:00', afternoon: '15:00', evening: '19:00', night: '20:00', tonight: '20:00', midnight: '23:59' };
const wd = 'sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tues|tue|weds|wed|thurs|thur|thu|fri|sat';
const wdPl = 'sundays|mondays|tuesdays|wednesdays|thursdays|fridays|saturdays';
const mo = 'january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec';
const num = '\\d{1,3}|an?|one|two|three|four|five|six|seven|eight|nine|ten|twelve';
const unit = '(?:days?|weeks?|months?|years?)';
const clock = '(?:(?:[01]?\\d|2[0-3])[:.][0-5]\\d\\s?(?:am|pm)|(?:[01]?\\d|2[0-3]):[0-5]\\d|(?:1[0-2]|0?[1-9])\\s?(?:am|pm)|(?:[01]?\\d|2[0-3])h(?:[0-5]\\d)?)';
const number = (s: string) => NUM[s.toLowerCase()] ?? parseInt(s, 10);
const unitOf = (s: string) => s.toLowerCase().replace(/s$/, '') as RepeatRule['unit'];

interface Found { from: number; to: number; m: RegExpExecArray }

export function parseQuick(text: string, now: Date = new Date(), opts: QuickOptions = {}): Quick {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12); const nowTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const spans: Span[] = []; const out: Quick = { title: '', tags: [], spans };
  const plain = new Set((opts.plain ?? []).map((s) => s.trim().toLowerCase()));
  // Words in quotation marks and web addresses are never read as anything else.
  const shut: [number, number][] = []; for (const m of text.matchAll(/(?<!\S)(["“”„])[^"“”„]+["“”]|\S+:\/\/\S+|\S+@\S+\.\S+/g)) if (!plain.has(m[0].toLowerCase())) shut.push([m.index, m.index + m[0].length]);
  const free = (a: number, b: number) => !shut.some(([x, y]) => a < y && b > x) && !spans.some((s) => a < s.to && b > s.from);
  const all = (src: string): Found[] => {
    const re = new RegExp(`(?<![\\p{L}\\p{N}_/.:#+!-])(?:${src})(?![\\p{L}\\p{N}_]|[:.-][\\p{L}\\p{N}])`, 'giu'); const l: Found[] = []; let m: RegExpExecArray | null;
    while ((m = re.exec(text))) { if (!m[0]) { re.lastIndex++; continue; } const f = { from: m.index, to: m.index + m[0].length, m }; if (free(f.from, f.to) && !plain.has(m[0].trim().toLowerCase())) l.push(f); }
    return l;
  };
  const take = (f: { from: number; to: number }, kind: SpanKind) => { spans.push({ from: f.from, to: f.to, kind }); };
  /** Nothing but understood pieces and small signs behind it: then short words such as "sun" or "daily" are meant as dates. */
  const atEnd = (to: number) => { for (let i = to; i < text.length;) { const s = spans.find((x) => x.from <= i && x.to > i); if (s) { i = s.to; continue; } if (!/[\s,.;]/.test(text[i])) return /[#+!]/.test(text[i]); i++; } return true; };
  const beforeSpan = (to: number) => { const i = to + (/^\s*/.exec(text.slice(to))?.[0].length ?? 0); return i >= text.length || spans.some((s) => s.from === i); };

  // tags, project, priority
  for (const m of text.matchAll(/(?<!\S)#([\p{L}\p{N}_/-]*\p{L}[\p{L}\p{N}_/-]*)/gu)) { const f = { from: m.index, to: m.index + m[0].length }; if (!free(f.from, f.to) || plain.has(m[0].toLowerCase())) continue; take(f, 'tag'); const t = m[1].replace(/[/-]+$/, ''); if (!out.tags.some((x) => x.toLowerCase() === t.toLowerCase())) out.tags.push(t); }
  const names = [...(opts.projects ?? [])].filter(Boolean).sort((a, b) => b.length - a.length);
  for (const m of text.matchAll(/(?<!\S)\+(?:"([^"]+)"|(\p{L}[\p{L}\p{N}_&-]*))/gu)) {
    const at = m.index; const rest = text.slice(at + 1).toLowerCase(); const known = m[1] ? undefined : names.find((n) => rest.startsWith(n.toLowerCase()) && !/[\p{L}\p{N}]/u.test(rest[n.length] ?? ''));
    const f = { from: at, to: at + (known ? known.length + 1 : m[0].length) }; if (spans.some((s) => f.from < s.to && f.to > s.from) || plain.has(text.slice(f.from, f.to).toLowerCase())) continue;
    if (out.project !== undefined) continue; take(f, 'project'); const said = m[1] ?? m[2].replace(/_/g, ' '); out.project = known ?? names.find((n) => n.toLowerCase() === said.toLowerCase()) ?? said;
  }
  for (const m of text.matchAll(/(?<!\S)(?:!(high|urgent|medium|med|normal|low|[123])|p([123])|(!{1,3}))(?![\p{L}\p{N}!])/giu)) {
    const f = { from: m.index, to: m.index + m[0].length }; if (!free(f.from, f.to) || plain.has(m[0].toLowerCase()) || out.priority) continue; take(f, 'priority');
    const w = (m[1] ?? m[2] ?? '').toLowerCase(); out.priority = m[3] ? m[3].length : /^\d$/.test(w) ? 4 - Number(w) : w[0] === 'h' || w[0] === 'u' ? 3 : w[0] === 'l' ? 1 : 2;
  }

  // a day in words -> Date
  const dayName = (name: string, how = ''): Date => { const n = (WD[name.toLowerCase()] - today.getDay() + 7) % 7; return plus(today, /next/i.test(how) ? (n || 7) + (n && n <= 7 - ((today.getDay() + 6) % 7) - 1 ? 7 : 0) : n || (/this/i.test(how) ? 0 : 7)); };
  const calendarDay = (d: number, m0: number, y?: number): Date | null => {
    if (y !== undefined && y < 100) y += 2000; const yy = y ?? today.getFullYear(); if (d < 1 || m0 < 0 || m0 > 11 || d > (m0 === 1 && y === undefined ? 29 : monthLength(yy, m0))) return null;
    if (y !== undefined) return new Date(y, m0, d, 12);
    for (let i = 0; i < 9; i++) if (d <= monthLength(yy + i, m0)) { const x = new Date(yy + i, m0, d, 12); if (key(x) >= key(today)) return x; } return null;
  };
  const monthDay = (d: number) => { for (let i = 0; i < 12; i++) { const b = new Date(today.getFullYear(), today.getMonth() + i, 1, 12); if (d <= monthLength(b.getFullYear(), b.getMonth())) { const x = new Date(b.getFullYear(), b.getMonth(), d, 12); if (x >= today) return x; } } return null; };

  const dateForms: [string, (m: RegExpExecArray) => Date | null, ((f: Found) => boolean)?][] = [
    ['(\\d{4})-(\\d{1,2})-(\\d{1,2})', (m) => calendarDay(+m[3], +m[2] - 1, +m[1])],
    [`(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th|\\.)?\\s+(?:of\\s+)?(${mo})\\.?(?:,?\\s+(\\d{4}))?`, (m) => calendarDay(+m[1], MO[m[2].toLowerCase()], m[3] ? +m[3] : undefined)],
    [`(${mo})\\.?\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`, (m) => calendarDay(+m[2], MO[m[1].toLowerCase()], m[3] ? +m[3] : undefined)],
    ['(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4}|\\d{2})?', (m) => calendarDay(+m[1], +m[2] - 1, m[3] ? +m[3] : undefined)],
    ['(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?', (m) => { const [d, mm] = opts.monthFirst ? [+m[2], +m[1]] : [+m[1], +m[2]]; return calendarDay(d, mm - 1, m[3] ? +m[3] : undefined); }, (f) => !!f.m[3] || beforeSpan(f.to) || atEnd(f.to) || /^(on|by|due)/i.test(f.m[0])],
    ['the day after tomorrow|day after tomorrow', () => plus(today, 2)],
    ['today|tonight|this\\s+(?:morning|afternoon|evening)', () => today],
    ['tomorrow|tmrw|tmr|tomorow|tommorow|tommorrow', () => plus(today, 1)],
    [`in\\s+(${num})\\s+(${unit})(?:\\s+time)?|(${num})\\s+(${unit})\\s+from\\s+(?:now|today)`, (m) => { const n = number(m[1] ?? m[3]); const u = unitOf(m[2] ?? m[4]); return u === 'day' ? plus(today, n) : u === 'week' ? plus(today, n * 7) : u === 'month' ? inMonth(today.getFullYear(), today.getMonth() + n, today.getDate()) : inMonth(today.getFullYear() + n, today.getMonth(), today.getDate()); }],
    ['(?:the\\s+)?end\\s+of\\s+(?:the\\s+|this\\s+)?month', () => new Date(today.getFullYear(), today.getMonth() + 1, 0, 12)],
    ['(?:the\\s+)?end\\s+of\\s+(?:the\\s+|this\\s+)?week', () => plus(today, (5 - today.getDay() + 7) % 7)],
    ['(?:the\\s+)?end\\s+of\\s+(?:the\\s+|this\\s+)?year', () => new Date(today.getFullYear(), 11, 31, 12)],
    ['next\\s+weekend', () => plus(today, ((6 - today.getDay() + 7) % 7) + 7)],
    ['(?:this|at\\s+the|on\\s+the)\\s+weekend', () => (today.getDay() === 0 ? today : plus(today, (6 - today.getDay() + 7) % 7))],
    ['next\\s+week', () => plus(today, 7 - ((today.getDay() + 6) % 7))],
    ['next\\s+month', () => new Date(today.getFullYear(), today.getMonth() + 1, 1, 12)],
    ['next\\s+year', () => new Date(today.getFullYear() + 1, 0, 1, 12)],
    [`(next|this|coming)\\s+(${wd})`, (m) => dayName(m[2], m[1])],
    [`(${wd})\\s+(?:in\\s+)?(${num})\\s+weeks?(?:\\s+time)?`, (m) => plus(dayName(m[1], 'this'), number(m[2]) * 7)],
    [`(${wd})`, (m) => dayName(m[1]), (f) => { const w = f.m[0].split(/\s+/); return w.length > 1 || w[0].length > 5 || atEnd(f.to); }],
    ['the\\s+(\\d{1,2})(?:st|nd|rd|th)|(\\d{1,2})(?:st|nd|rd|th)', (m) => monthDay(+(m[1] ?? m[2])), (f) => /^(on|by|due|until|from)/i.test(f.m[0]) || atEnd(f.to)],
  ];
  const LEAD = '(?:(?:due\\s+)?(?:on|by|before|from|starting(?:\\s+on)?|due)\\s+)?';
  /** All days named in the text. The regular expressions run on the text behind an optional small word. */
  const daysIn = (lead: string) => dateForms.flatMap(([src, get, ok]) => all(`${lead}(?:${src})`).filter((f) => !ok || ok(f)).map((f) => ({ ...f, day: get(f.m) }))).filter((f) => f.day) as (Found & { day: Date })[];

  // repeats
  const setRule = (f: Found, r: RepeatRule, time?: string) => { if (out.repeat) return; take(f, 'repeat'); out.repeat = r; if (time) daypart = daypart || time; };
  let daypart = ''; const list = `(?:${wdPl}|${wd})(?:\\s*(?:,|and|&|\\+|,\\s*and)\\s*(?:${wdPl}|${wd}))*`;
  const daysOf = (s: string) => [...new Set([...s.toLowerCase().matchAll(new RegExp(`${wdPl}|${wd}`, 'g'))].map((m) => WD[m[0]] ?? WD[m[0].slice(0, -1)]))];
  const E = '(?:every|each)\\s+';
  const done = '(\\s+(?:after\\s+(?:it\\s+is\\s+|it\'s\\s+)?(?:done|finished|doing\\s+it)|when\\s+done))?';
  const repeats: [string, (m: RegExpExecArray) => [RepeatRule, string?] | null, ((f: Found) => boolean)?][] = [
    [`${E}(?:(${num}|other|second|third)\\s+)?(days?|weeks?|months?|years?)\\s+on\\s+(${list})${done}`, (m) => (unitOf(m[2]) === 'week' ? [{ every: m[1] ? number(m[1]) : 1, unit: 'week', days: daysOf(m[3]) }] : null)],
    [`${E}(?:(${num}|other|second|third)\\s+)?months?\\s+on\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?`, (m) => (+m[2] >= 1 && +m[2] <= 31 ? [{ every: m[1] ? number(m[1]) : 1, unit: 'month', monthDay: +m[2] }] : null)],
    [`(?:${E}|(?=the\\s))(?:the\\s+)?(first|1st|second|2nd|third|3rd|fourth|4th|last)\\s+(${wd})(?:\\s+(?:of|in)\\s+(?:the|every|each)\\s+month)`, (m) => [{ every: 1, unit: 'month', nth: { n: NTH[m[1].toLowerCase()], day: WD[m[2].toLowerCase()] } }]],
    [`${E}(first|1st|third|3rd|fourth|4th|last)\\s+(${wd})`, (m) => [{ every: 1, unit: 'month', nth: { n: NTH[m[1].toLowerCase()], day: WD[m[2].toLowerCase()] } }]],
    [`${E}last\\s+day\\s+of\\s+the\\s+month|${E}month\\s+on\\s+the\\s+last\\s+day|(?:at\\s+)?the\\s+end\\s+of\\s+(?:every|each)\\s+month|${E}end\\s+of\\s+(?:the\\s+)?month`, () => [{ every: 1, unit: 'month', monthDay: 31 }]],
    [`${E}(\\d{1,2})(?:st|nd|rd|th)?\\.?\\s+(?:of\\s+)?(${mo})|${E}(${mo})\\s+(\\d{1,2})(?:st|nd|rd|th)?`, (m) => { const d = +(m[1] ?? m[4]); const x = MO[(m[2] ?? m[3]).toLowerCase()]; return d >= 1 && d <= monthLength(2024, x) ? [{ every: 1, unit: 'year', month: x + 1, monthDay: d }] : null; }],
    [`${E}(\\d{1,2})(?:st|nd|rd|th)(?:\\s+of\\s+the\\s+month)?`, (m) => (+m[1] >= 1 && +m[1] <= 31 ? [{ every: 1, unit: 'month', monthDay: +m[1] }] : null)],
    [`${E}(other|second|2nd)\\s+(${wd})`, (m) => [{ every: 2, unit: 'week', days: [WD[m[2].toLowerCase()]] }]],
    [`${E}(?:(${num}|other|second|third)\\s+)?(days?|weeks?|months?|years?)${done}`, (m) => { const n = m[1] ? number(m[1]) : 1; return n > 0 ? [{ every: n, unit: unitOf(m[2]), ...(m[3] ? { fromDone: true } : {}) }] : null; }],
    [`${E}(?:weekday|workday|working\\s+day)s?`, () => [{ every: 1, unit: 'week', days: [1, 2, 3, 4, 5] }]],
    [`${E}weekend`, () => [{ every: 1, unit: 'week', days: [6, 0] }]],
    [`${E}quarter`, () => [{ every: 3, unit: 'month' }]],
    [`${E}(morning|afternoon|evening|night)`, (m) => [{ every: 1, unit: 'day' }, m[1].toLowerCase()]],
    [`${E}(${list})`, (m) => [{ every: 1, unit: 'week', days: daysOf(m[1]) }]],
    ['on\\s+weekdays|on\\s+weekends', (m) => [{ every: 1, unit: 'week', days: /end/i.test(m[0]) ? [6, 0] : [1, 2, 3, 4, 5] }]],
    [`(?:on\\s+)?((?:${wdPl})(?:\\s*(?:,|and|&)\\s*(?:${wdPl}))*)`, (m) => [{ every: 1, unit: 'week', days: daysOf(m[1]) }], (f) => /^on/i.test(f.m[0]) || atEnd(f.to)],
    ['daily|weekly|fortnightly|biweekly|monthly|quarterly|yearly|annually', (m) => { const w = m[0].toLowerCase(); return [w === 'daily' ? { every: 1, unit: 'day' } : w === 'weekly' ? { every: 1, unit: 'week' } : /^(f|b)/.test(w) ? { every: 2, unit: 'week' } : w === 'monthly' ? { every: 1, unit: 'month' } : w[0] === 'q' ? { every: 3, unit: 'month' } : { every: 1, unit: 'year' }]; }, (f) => atEnd(f.to)],
  ];

  // Times first (without taking them), so that "sun" before "9am" counts as the end of the text.
  const setTime = (f: { from: number; to: number }, t: string) => { take(f, 'time'); out.time = t; };
  const readClock = (s: string): { h: number; m: number; sure: boolean } => { const m = /(\d{1,2})(?:[:.h](\d{2})?)?\s*(am|pm)?/i.exec(s)!; let h = +m[1]; const p = m[3]?.toLowerCase(); if (p === 'pm' && h < 12) h += 12; if (p === 'am' && h === 12) h = 0; return { h, m: +(m[2] ?? 0), sure: !!p || /[:.h]/.test(s) }; };
  let loose: { h: number; m: number } | null = null; // "at 9": morning or evening is decided when the day is known
  const at = '(?:at\\s+|@\\s?|by\\s+|from\\s+)?';
  if (opts.lengths) {
    for (const f of all(`${at}(${clock}|\\d{1,2})\\s*(?:-|–|to|until|till)\\s*(${clock}|noon|midnight)|(?:from\\s+)(\\d{1,2})\\s*(?:-|–|to|until|till)\\s*(\\d{1,2})`)) {
      const b = f.m[2] ?? f.m[4]; const a = f.m[1] ?? f.m[3]; if (+a > 23 || +b > 23) continue; const e = /noon/i.test(b) ? { h: 12, m: 0, sure: true } : /midnight/i.test(b) ? { h: 23, m: 59, sure: true } : readClock(b); const s = readClock(a);
      if (!s.sure && e.sure && /pm/i.test(b) && s.h < 12 && s.h + 12 <= e.h) s.h += 12; else if (!s.sure && !e.sure && s.h < 7) { s.h += 12; if (e.h < 12) e.h += 12; } if (!e.sure && e.h <= s.h && e.h < 12) e.h += 12;
      setTime(f, `${pad(s.h)}:${pad(s.m)}`); out.endTime = `${pad(e.h)}:${pad(e.m)}`; break;
    }
    for (const f of all('for\\s+(?:(\\d+(?:[.,]\\d+)?|an?|one|two|three|four|half\\s+an)\\s*(hours?|hrs?|h)(?:\\s*(?:and\\s+)?(\\d{1,2})\\s*(?:minutes?|mins?|m))?|(\\d{1,3})\\s*(?:minutes?|mins?|m))')) {
      const h = f.m[1]?.toLowerCase(); out.minutes = f.m[4] ? +f.m[4] : Math.round((h.startsWith('half') ? 0.5 : NUM[h] ?? parseFloat(h.replace(',', '.'))) * 60) + +(f.m[3] ?? 0); take(f, 'length'); break;
    }
  }
  let absolute: Date | null = null;
  if (!out.time) for (const f of all(`in\\s+(?:(half\\s+an|${num})\\s+(hours?|hrs?|h)|(\\d{1,3}|${num})\\s+(minutes?|mins?|min))`)) {
    const n = f.m[1] ? (/^half/i.test(f.m[1]) ? 30 : number(f.m[1]) * 60) : number(f.m[3]); absolute = new Date(+now + n * 6e4); setTime(f, `${pad(absolute.getHours())}:${pad(absolute.getMinutes())}`); break;
  }
  if (!out.time) { const c = all(`${at}(${clock})`); const f = c[c.length - 1]; if (f) { const t = readClock(f.m[1]); setTime(f, `${pad(t.h)}:${pad(t.m)}`); } }
  if (!out.time) for (const f of all('(?:at|by)\\s+(noon|midday|midnight|lunchtime)|(noon|midday|midnight)')) { if (!f.m[1] && !atEnd(f.to)) continue; setTime(f, HOUR[(f.m[1] ?? f.m[2]).toLowerCase()]); break; }
  const bare = out.time ? [] : all("(?:at|@)\\s?(\\d{1,2})(?:\\s?o['’]?clock)?").filter((f) => +f.m[1] <= 23 && !/^\s*(?:%|€|\$|£|percent|euros?|dollars?)/i.test(text.slice(f.to)));

  for (const [src, get, ok] of repeats) { if (out.repeat) break; for (const f of all(src)) { if (ok && !ok(f)) continue; const r = get(f.m); if (r) { setRule(f, r[0], r[1]); break; } } }
  if (out.repeat) for (const f of daysIn('(?:until|till|ending(?:\\s+on)?)\\s+')) { out.repeat.until = key(f.day); take(f, 'repeat'); break; }
  let due: Date | null = absolute; if (!absolute) {
    let c = daysIn(LEAD); const bigger = c.filter((a) => !c.some((b) => b !== a && b.from <= a.from && b.to >= a.to && b.to - b.from > a.to - a.from));
    // Two days in one line: one with "on", "by" or "due" wins, else the last one, which is where people put it.
    c = bigger.sort((a, b) => a.from - b.from); const said = c.filter((f) => /^(?:due|on|by|before|from|starting)\b/i.test(f.m[0])); const f = said[said.length - 1] ?? c[c.length - 1];
    if (f) { due = f.day; take(f, 'date'); const w = /tonight|morning|afternoon|evening/i.exec(f.m[0])?.[0].toLowerCase(); if (w) daypart = daypart || w; }
  }
  // "morning" and "evening" right behind the day, or "in the evening"
  for (const f of all('(?:in\\s+the\\s+|at\\s+)?(morning|afternoon|evening|night)')) {
    const next = spans.some((s) => (s.kind === 'date' || s.kind === 'repeat') && s.to <= f.from && !text.slice(s.to, f.from).trim()); const said = /^(in|at)\s/i.test(f.m[0]) && atEnd(f.to); if (!next && !said) continue; take(f, 'time'); daypart = daypart || f.m[1].toLowerCase(); break;
  }
  for (const f of bare) { if (!free(f.from, f.to)) continue; if (!/clock/i.test(f.m[0]) && !atEnd(f.to) && !/^\s+(?:with|for|in|at|about|to|and|on|from|near|until|or|by|the)\s/.test(text.slice(f.to)) && !beforeSpan(f.to)) continue; take(f, 'time'); loose = { h: +f.m[1], m: 0 }; break; }

  const late = /afternoon|evening|night|tonight/.test(daypart);
  if (loose) {
    let h = loose.h; const isToday = !due && !out.repeat || due && key(due) === key(today);
    if (h > 0 && h < 12 && (late || (h < 7 && daypart !== 'morning'))) h += 12; else if (h >= 7 && h < 12 && daypart !== 'morning' && isToday && `${pad(h)}:00` <= nowTime && `${pad(h + 12)}:00` > nowTime) h += 12;
    out.time = `${pad(h)}:00`;
  } else if (out.time && late && +out.time.slice(0, 2) < 12 && +out.time.slice(0, 2) > 0 && !spans.some((s) => s.kind === 'time' && /am/i.test(text.slice(s.from, s.to)))) out.time = `${pad(+out.time.slice(0, 2) + 12)}${out.time.slice(2)}`;
  else if (!out.time && daypart) { const t = HOUR[daypart]; if (!(due && key(due) === key(today) && t <= nowTime)) out.time = t; }

  if (out.repeat) {
    const r = out.repeat; const start = due ?? (out.time && out.time <= nowTime && r.unit === 'day' ? plus(today, 1) : today); let first = day(firstRepeat(r, start));
    if (!due && out.time && key(first) === key(today) && out.time <= nowTime) { const n = nextRepeat({ ...r, every: 1 }, first); if (n && (r.days || r.monthDay || r.nth)) first = day(n); }
    due = first; if (r.unit === 'month' && !r.nth && !r.monthDay) r.monthDay = due.getDate(); if (r.unit === 'year' && !r.monthDay) { r.monthDay = due.getDate(); r.month = due.getMonth() + 1; } if (r.unit === 'week' && !r.days) r.days = [due.getDay()];
  } else if (!due && out.time) due = out.time > nowTime ? today : plus(today, 1);
  if (due) out.due = key(due);

  // what is left is the title
  spans.sort((a, b) => a.from - b.from); let title = ''; let p = 0; for (const s of spans) { title += `${text.slice(p, s.from)} `; p = s.to; } title += text.slice(p);
  title = title.replace(/\s+/g, ' ').replace(/\s+([,.;:?!])(?=\s|$)/g, '$1').replace(/^[\s,;.:-]+/, '').replace(/[\s,;:]+$/, '').replace(/,(?:\s*,)+/g, ',').trim(); if (/\s-$/.test(title)) title = title.slice(0, -2);
  if (spans[0]?.from === 0 && /^\p{Lu}/u.test(text)) title = title.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
  out.title = title; return out;
}

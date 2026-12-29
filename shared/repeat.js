// Repeating things, time zones and days. Used by the server and by the page, so there is one truth.
// Plain ESM without imports. Days are 'YYYY-MM-DD'; inside, a day is a number (days since 1 January 1970).
// Weekdays are 0 Sunday to 6 Saturday, months 1 to 12.

/**
 * @typedef {object} Rule
 * @property {'day'|'week'|'month'|'year'} every
 * @property {number} [step]        every 2 weeks: 2
 * @property {number[]} [days]      weekdays, for weeks (and as a filter for the others)
 * @property {number[]} [dates]     days of the month, 1 to 31; -1 is the last day
 * @property {{n:number,day:number}[]} [nth]  last Friday: { n: -1, day: 5 }
 * @property {number[]} [months]    1 to 12
 * @property {number[]} [pos]       take only these of the days found in one period (-1 the last)
 * @property {string} [until]       last day, included
 * @property {number} [count]       how many times in all
 * @property {'last'|'skip'} [short]  the 31st in a short month: its last day (default) or not at all
 * @property {0|1} [weekStart]
 */
/**
 * @typedef {object} RepeatEvent
 * @property {string} [id]
 * @property {number} [start]
 * @property {number} [end]
 * @property {boolean} [allDay]
 * @property {string} [day]
 * @property {string} [endDay]
 * @property {string} [zone]
 * @property {Rule|null} [repeat]
 * @property {string[]} [except]    days (in the event's zone) that are left out
 */

export const DAY = 86400000;
const div = Math.floor; const mod = (a, b) => ((a % b) + b) % b;

// ---- days
const DAYKEY = /^(\d{4})-(\d{2})-(\d{2})$/;
export const isDay = (k) => { const m = DAYKEY.exec(k ?? ''); return !!m && dayKeyOf(dayNum(k)) === k; };
export const dayNum = (key) => { const m = DAYKEY.exec(key); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY : NaN; };
export const dayKeyOf = (n) => { const d = new Date(n * DAY); return Number.isNaN(+d) ? '' : `${String(d.getUTCFullYear()).padStart(4, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; };
export const weekdayOf = (n) => mod(n + 4, 7);
export const shiftDay = (key, by) => dayKeyOf(dayNum(key) + by);
export const daysBetween = (a, b) => dayNum(b) - dayNum(a);
const parts = (n) => { const d = new Date(n * DAY); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; };
const num = (y, m, d) => { const t = new Date(0); t.setUTCFullYear(y, m - 1, d); return +t / DAY; };
export const daysInMonth = (y, m) => num(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 1) - num(y, m, 1);

// ---- time zones
const formats = new Map(); const dayOffsets = new Map();
function formatOf(zone) {
  let f = formats.get(zone);
  if (f === undefined) { try { f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }); } catch { f = null; } formats.set(zone, f); }
  return f;
}
export const isZone = (z) => typeof z === 'string' && z.length > 0 && z.length < 80 && !!formatOf(z);
export const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
function exactOffset(ms, zone) {
  const f = formatOf(zone); if (!f) return 0; const p = {}; for (const x of f.formatToParts(ms)) p[x.type] = +x.value;
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - div(ms / 1000) * 1000;
}
/** How far the clocks of a zone are ahead of UTC at a moment, in ms. Asks Intl about once per zone and day. */
export function offsetAt(ms, zone) {
  if (!Number.isFinite(ms) || zone === 'UTC') return 0;
  let m = dayOffsets.get(zone); if (!m) dayOffsets.set(zone, (m = new Map())); if (m.size > 20000) m.clear();
  const at = (d) => { let v = m.get(d); if (v === undefined) m.set(d, (v = exactOffset(d * DAY, zone))); return v; };
  const d = div(ms / DAY); const a = at(d); return a === at(d + 1) ? a : exactOffset(ms, zone);
}
/** What calendar and clock say at a moment: the day (number) and the minutes since its midnight. */
export function wallOf(ms, zone) { const l = ms + offsetAt(ms, zone); const n = div(l / DAY); return { n, day: dayKeyOf(n), min: (l - n * DAY) / 60000 }; }
/** The moment when a zone's clock shows this. In the hour that is skipped in spring the time moves on by that hour; in the doubled hour it is the first one. */
export function momentOf(n, min, zone) {
  const local = n * DAY + min * 60000; const a = offsetAt(local - DAY, zone); const b = offsetAt(local + DAY, zone);
  if (a === b) return local - a;
  const first = Math.min(local - a, local - b); const second = Math.max(local - a, local - b);
  for (const t of [first, second]) if (t + offsetAt(t, zone) === local) return t;
  return local - a;
}
export const midnight = (key, zone) => momentOf(dayNum(key), 0, zone);

// ---- rules
const nthOf = (first, length, { n, day }) => { // the nth such weekday among `length` days from `first`
  if (!n) return NaN; if (n > 0) { const d = first + mod(day - weekdayOf(first), 7) + (n - 1) * 7; return d < first + length ? d : NaN; }
  const last = first + length - 1; const d = last - mod(weekdayOf(last) - day, 7) + (n + 1) * 7; return d >= first ? d : NaN;
};
function monthDays(rule, y, m, fallback) {
  const first = num(y, m, 1); const len = daysInMonth(y, m); const out = [];
  if (rule.nth?.length) for (const x of rule.nth) out.push(nthOf(first, len, x));
  else if (rule.dates?.length || !rule.days?.length) {
    for (const d of rule.dates?.length ? rule.dates : [fallback]) {
      if (d < 0) { if (len + d >= 0) out.push(first + len + d); } else if (d <= len) out.push(first + d - 1); else if (rule.short !== 'skip') out.push(first + len - 1);
    }
  } else for (let i = 0; i < len; i++) out.push(first + i);
  return rule.days?.length ? out.filter((n) => rule.days.includes(weekdayOf(n))) : out;
}
/** The days of one period, sorted. */
function period(rule, s, k) {
  const step = Math.max(1, Math.trunc(rule.step) || 1); const p = parts(s); let out;
  if (rule.every === 'day') { const n = s + k * step; const q = parts(n); out = [n].filter(() => (!rule.days?.length || rule.days.includes(weekdayOf(n))) && (!rule.dates?.length || rule.dates.includes(q.d) || rule.dates.includes(q.d - daysInMonth(q.y, q.m) - 1))); }
  else if (rule.every === 'week') { const ws = rule.weekStart ?? 1; const w = s - mod(weekdayOf(s) - ws, 7) + 7 * k * step; out = (rule.days?.length ? rule.days : [weekdayOf(s)]).map((d) => w + mod(d - ws, 7)); }
  else if (rule.every === 'month') { const i = p.y * 12 + p.m - 1 + k * step; const m = mod(i, 12) + 1; out = rule.months?.length && !rule.months.includes(m) ? [] : monthDays(rule, div(i / 12), m, p.d); }
  else {
    const y = p.y + k * step;
    if (rule.nth?.length && !rule.months?.length) { const first = num(y, 1, 1); out = rule.nth.map((x) => nthOf(first, num(y + 1, 1, 1) - first, x)); }
    else { const all = rule.days?.length && !rule.dates?.length && !rule.months?.length; out = (rule.months?.length ? rule.months : all || rule.dates?.length ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [p.m]).flatMap((m) => monthDays(rule, y, m, p.d)); }
  }
  if (rule.months?.length && (rule.every === 'day' || rule.every === 'week')) out = out.filter((n) => rule.months.includes(parts(n).m));
  out = [...new Set(out.filter((n) => Number.isFinite(n)))].sort((a, b) => a - b);
  if (rule.pos?.length) out = [...new Set(rule.pos.map((x) => (x > 0 ? out[x - 1] : out[out.length + x])).filter((n) => n !== undefined))].sort((a, b) => a - b);
  return out;
}
function periodStart(rule, s, k) {
  const step = Math.max(1, Math.trunc(rule.step) || 1); const p = parts(s);
  if (rule.every === 'day') return s + k * step; if (rule.every === 'week') return s - mod(weekdayOf(s) - (rule.weekStart ?? 1), 7) + 7 * k * step;
  if (rule.every === 'month') { const i = p.y * 12 + p.m - 1 + k * step; return num(div(i / 12), mod(i, 12) + 1, 1); }
  return num(p.y + k * step, 1, 1);
}
function periodAt(rule, s, n) { // the last period that starts on or before n
  const step = Math.max(1, Math.trunc(rule.step) || 1); const a = parts(s); const b = parts(n);
  if (rule.every === 'day') return div((n - s) / step); if (rule.every === 'week') return div((n - periodStart(rule, s, 0)) / 7 / step);
  if (rule.every === 'month') return div(((b.y - a.y) * 12 + b.m - a.m) / step); return div((b.y - a.y) / step);
}
const lastDays = new Map(); const FAR = 2932896; // 31 December 9999
/** The last day of a rule as a number, or Infinity. A count is turned into a day once and remembered. */
function lastDayOf(rule, s) {
  const until = rule.until && isDay(rule.until) ? dayNum(rule.until) : Infinity; if (!(rule.count > 0)) return until;
  const key = `${s}|${JSON.stringify(rule)}`; let last = lastDays.get(key);
  if (last === undefined) {
    let left = Math.min(rule.count, 20000) - 1; last = s;
    for (let k = 0, empty = 0; left > 0 && empty < 1500; k++) { const p = period(rule, s, k).filter((n) => n > s); empty = p.length ? 0 : empty + 1; for (const n of p) { if (!left) break; last = n; left--; } if (last > FAR) break; }
    if (lastDays.size > 2000) lastDays.clear(); lastDays.set(key, last);
  }
  return Math.min(until, last);
}
/**
 * The days (numbers) of a rule from `from` to `to`, both included. The start day always counts as the first one.
 * @param {Rule} rule @param {number} s @param {number} from @param {number} to @param {number} [max]
 */
export function ruleDays(rule, s, from, to, max = 5000) {
  const out = []; if (!Number.isFinite(s)) return out; const end = Math.min(to, lastDayOf(rule, s), FAR);
  if (s >= from && s <= Math.max(end, rule.until ? -Infinity : s) && s <= to) out.push(s);
  if (!['day', 'week', 'month', 'year'].includes(rule.every)) return out;
  for (let k = Math.max(0, periodAt(rule, s, Math.max(from, s))), empty = 0; out.length < max && empty < 1500; k++) {
    if (periodStart(rule, s, k) > end) break; const p = period(rule, s, k); empty = p.length ? 0 : empty + 1;
    for (const n of p) if (n > s && n >= from && n <= end && out.length < max) out.push(n);
  }
  return out;
}
/** Is this day (key) one of the rule's days? */
export const hits = (rule, startDay, day) => ruleDays(rule, dayNum(startDay), dayNum(day), dayNum(day)).length > 0;
/** How many times before this day. */
export const countBefore = (rule, startDay, day) => ruleDays(rule, dayNum(startDay), dayNum(startDay), dayNum(day) - 1, 20000).length;
/** The first day on or after `startDay` that the rule itself would choose, so that "every Friday" does not begin on a Tuesday. */
export function alignStart(rule, startDay) {
  const s = dayNum(startDay); const { until, count, ...bare } = rule;
  for (let k = 0; k < 1500; k++) { const n = period({ ...bare }, s, k).find((x) => x >= s); if (n !== undefined) return dayKeyOf(n); }
  return startDay;
}
/** Cuts a rule in two: one that ends before `day`, and one that starts on `day` and does the rest. */
export function splitRule(rule, startDay, day) {
  const done = countBefore(rule, startDay, day); const { until, count, ...bare } = rule;
  const before = { ...bare, until: shiftDay(day, -1) }; const after = { ...bare };
  if (until) after.until = until; if (count > 0) after.count = Math.max(1, count - done);
  return { before, after, done };
}
/** The same rule for a series that moved from one day to another (dragging a weekly event from Tuesday to Thursday). */
export function moveRule(rule, from, to) {
  const by = daysBetween(from, to); if (!by) return rule; const r = { ...rule }; const b = dayNum(to); const q = parts(b); const a = parts(dayNum(from));
  const many = r.every === 'week' && r.days?.length > 1; // Monday and Wednesday: moving a Wednesday leaves the Mondays alone
  if (r.every === 'week' && r.days?.length) r.days = [...new Set(r.days.map((d) => (!many || d === weekdayOf(dayNum(from)) ? mod(d + by, 7) : d)))].sort();
  if (r.every === 'day' && r.days?.length) delete r.days;
  if (r.every === 'month' || r.every === 'year') {
    if (r.nth?.length === 1) { const len = daysInMonth(q.y, q.m); const n = Math.ceil(q.d / 7); r.nth = [{ n: r.nth[0].n < 0 && q.d > len - 7 ? -1 : n > 4 ? -1 : n, day: weekdayOf(b) }]; }
    else if (r.dates?.length === 1) r.dates = [r.dates[0] < 0 && q.d === daysInMonth(q.y, q.m) ? -1 : q.d];
    if (r.every === 'year' && r.months?.length === 1 && r.months[0] === a.m) r.months = [q.m];
  }
  if (r.until && (!many || by > 0)) r.until = shiftDay(r.until, by);
  return r;
}

// ---- events
/** Minutes and days of a timed event on its own clock. */
export function clockOf(ev, zone = 'UTC') { const z = isZone(ev.zone) ? ev.zone : zone; const a = wallOf(ev.start, z); const b = wallOf(Math.max(ev.start, ev.end ?? ev.start), z); return { zone: z, n: a.n, day: a.day, min: a.min, span: b.n - a.n, endMin: b.min, endDay: b.day, length: Math.max(0, (ev.end ?? ev.start) - ev.start) }; }
/** The day a series starts on, on its own clock. */
export const startDayOf = (ev, zone) => (ev.allDay ? ev.day : clockOf(ev, zone).day);
/** One occurrence of a timed event: starts and ends at the same clock times, also when the clocks change. */
export function timesOn(clock, n) { const start = momentOf(n, clock.min, clock.zone); let end = momentOf(n + clock.span, clock.endMin, clock.zone); if (end < start || (end === start && clock.length > 0)) end = start + clock.length; return { start, end }; }
/**
 * Every occurrence that touches [from, to), as { id, on, start, end, allDay, day, endDay }. `on` is the day of the series it stands for.
 * `zone` is the zone of the person who looks: it decides where all-day events begin.
 * @param {RepeatEvent} ev @param {number} from @param {number} to @param {string} zone
 */
export function expand(ev, from, to, zone, max = 5000) {
  const out = []; if (!ev || !(to > from)) return out; const skip = ev.except?.length ? new Set(ev.except) : null;
  if (ev.allDay) {
    const s = dayNum(ev.day); if (!Number.isFinite(s)) return out; const span = Math.max(0, Math.min(3660, (dayNum(ev.endDay || ev.day) || s) - s));
    const a = wallOf(from, zone).n - span; const b = wallOf(to - 1, zone).n;
    for (const n of ev.repeat ? ruleDays(ev.repeat, s, a, b, max) : s >= a && s <= b ? [s] : []) { const day = dayKeyOf(n); if (skip?.has(day)) continue; out.push({ id: ev.id, on: day, start: momentOf(n, 0, zone), end: momentOf(n + span + 1, 0, zone), allDay: true, day, endDay: dayKeyOf(n + span) }); }
    return out;
  }
  if (!Number.isFinite(ev.start)) return out; const length = Math.max(0, (Number.isFinite(ev.end) ? ev.end : ev.start) - ev.start);
  const add = (start, end, on) => { if (start < to && (end > from || (end === start && start >= from))) { const w = wallOf(start, zone); out.push({ id: ev.id, on: on ?? w.day, start, end, allDay: false, day: w.day, endDay: wallOf(end > start ? end - 1 : end, zone).day }); } };
  if (!ev.repeat) { add(ev.start, ev.start + length, startDayOf(ev, zone)); return out; }
  const c = clockOf(ev, zone); const a = wallOf(from - length, c.zone).n - 1; const b = wallOf(to, c.zone).n + 1;
  for (const n of ruleDays(ev.repeat, c.n, a, b, max)) { const on = dayKeyOf(n); if (skip?.has(on)) continue; const t = timesOn(c, n); add(t.start, t.end, on); }
  return out;
}
/** All events in a range, in order: earlier first, all-day first, longer first. */
export const expandAll = (events, from, to, zone) => events.flatMap((e) => expand(e, from, to, zone).map((o) => ({ ...o, event: e }))).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0) || Number(b.allDay) - Number(a.allDay) || a.start - b.start || b.end - a.end || String(a.event.title || '').localeCompare(String(b.event.title || '')));
/** The occurrence on a given day of the series, whether or not it was taken out. */
export function occurrence(ev, on, zone) {
  if (!isDay(on)) return null; const n = dayNum(on);
  if (ev.allDay) { const span = daysBetween(ev.day, ev.endDay || ev.day); return { id: ev.id, on, start: momentOf(n, 0, zone), end: momentOf(n + span + 1, 0, zone), allDay: true, day: on, endDay: dayKeyOf(n + span) }; }
  const t = timesOn(clockOf(ev, zone), n); return { id: ev.id, on, ...t, allDay: false, day: wallOf(t.start, zone).day, endDay: wallOf(t.end > t.start ? t.end - 1 : t.end, zone).day };
}
/** The next occurrence that ends after a moment, or null. Looks 12 years ahead, enough for 29 February. */
export function nextAfter(ev, ms, zone) {
  if (!ev.repeat) { const o = expand(ev, ms, 8.64e15, zone)[0]; return o ?? null; }
  for (const span of [40, 400, 4400]) { const o = expand(ev, ms, ms + span * DAY, zone, 40).filter((x) => x.end > ms || x.start >= ms).sort((a, b) => a.start - b.start)[0]; if (o) return o; }
  return null;
}
/** The last occurrence that began before a moment, or null. */
export function lastBefore(ev, ms, zone) {
  const s = ev.allDay ? momentOf(dayNum(ev.day), 0, zone) : ev.start; if (!(s < ms)) return null;
  for (const span of [40, 400, 4400, 40000]) { const o = expand(ev, Math.max(s - DAY, ms - span * DAY), ms, zone, 20000).pop(); if (o) return o; }
  return null;
}
/** "1 day before" means the same time on the clock, also when the clocks change in between. */
function before(start, minutes, zone) { const whole = Math.trunc(minutes / 1440); if (!whole) return start - minutes * 60000; const w = wallOf(start, zone); return momentOf(w.n - whole, w.min, zone) - (minutes - whole * 1440) * 60000; }
/** Moments to be reminded at, between two moments: { at, minutes, on, start }. All-day events count from midnight on the event's own clock, so -540 is nine in the morning. */
export function reminders(ev, from, to, zone) {
  const list = (Array.isArray(ev.remind) ? ev.remind : []).filter((m) => Number.isFinite(m)); if (!list.length) return []; const z = isZone(ev.zone) ? ev.zone : zone;
  const lo = Math.min(...list) * 60000; const hi = Math.max(...list) * 60000; const out = [];
  for (const o of expand(ev, from + lo - DAY, to + hi + DAY, z)) for (const minutes of list) {
    const at = o.allDay ? (minutes <= 0 ? momentOf(dayNum(o.day), -minutes, z) : momentOf(dayNum(o.day) - Math.ceil(minutes / 1440), mod(-minutes, 1440), z)) : before(o.start, minutes, z);
    if (at >= from && at < to) out.push({ at, minutes, on: o.on, start: o.start, allDay: o.allDay, day: o.day });
  }
  return out.sort((a, b) => a.at - b.at);
}

// ---- in words
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const ordinal = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const NTH = { 1: 'first', 2: 'second', 3: 'third', 4: 'fourth', 5: 'fifth', '-1': 'last', '-2': 'second to last' };
const and = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
const order = (days, ws = 1) => [...days].sort((a, b) => mod(a - ws, 7) - mod(b - ws, 7));
const isSet = (a, b) => a?.length === b.length && b.every((x) => a.includes(x));
/** "Every 2 weeks on Monday and Thursday, until 3 March 2027" */
export function sayRule(rule, startDay) {
  if (!rule) return 'Does not repeat'; const step = Math.max(1, Math.trunc(rule.step) || 1); const s = isDay(startDay) ? dayNum(startDay) : null; const p = s === null ? null : parts(s); let t;
  const dates = () => { const l = rule.dates?.length ? rule.dates : p ? [p.d] : []; const long = rule.short !== 'skip' && l.some((d) => d > 28); return `${and(l.map((d) => (d === -1 ? 'last day' : d < 0 ? `${ordinal(-d)} to last day` : ordinal(d))))}${long && rule.every === 'month' ? ' (or the last day)' : ''}`; };
  const nth = () => and(rule.nth.map((x) => `${NTH[x.n] ?? ordinal(x.n)} ${WEEKDAYS[x.day]}`));
  const posDays = rule.pos?.length === 1 && rule.days?.length ? `${NTH[rule.pos[0]] ?? ordinal(rule.pos[0])} ${isSet(rule.days, [1, 2, 3, 4, 5]) ? 'weekday' : isSet(rule.days, [0, 6]) ? 'weekend day' : rule.days.length === 7 ? 'day' : and(order(rule.days).map((d) => WEEKDAYS[d]))}` : '';
  if (rule.every === 'day') t = isSet(rule.days, [1, 2, 3, 4, 5]) && step === 1 ? 'Every weekday' : `${step === 1 ? 'Every day' : `Every ${step} days`}${rule.days?.length ? ` that is a ${and(order(rule.days).map((d) => WEEKDAYS[d]))}` : ''}`;
  else if (rule.every === 'week') { const d = rule.days?.length ? rule.days : s === null ? [] : [weekdayOf(s)]; t = isSet(d, [1, 2, 3, 4, 5]) && step === 1 ? 'Every weekday' : `${step === 1 ? 'Every week' : `Every ${step} weeks`}${d.length ? ` on ${and(order(d, rule.weekStart ?? 1).map((x) => WEEKDAYS[x]))}` : ''}`; }
  else if (rule.every === 'month') t = `${step === 1 ? 'Every month' : `Every ${step} months`} on the ${posDays || (rule.nth?.length ? nth() : rule.days?.length && !rule.dates?.length ? and(order(rule.days).map((d) => `${WEEKDAYS[d]}s`)) : dates())}`;
  else { const ms = rule.months?.length ? rule.months : p ? [p.m] : []; const m = and(ms.map((x) => MONTHS[x - 1])); const y = step === 1 ? 'Every year' : `Every ${step} years`; t = posDays ? `${y} on the ${posDays}${m ? ` of ${m}` : ''}` : rule.nth?.length ? `${y} on the ${nth()}${rule.months?.length ? ` of ${m}` : ''}` : `${y} on ${and((rule.dates?.length ? rule.dates : p ? [p.d] : []).map((d) => (d < 0 ? 'the last day of' : String(d))))} ${m}`.trimEnd(); }
  if (rule.every !== 'year' && rule.months?.length) t += ` in ${and(rule.months.map((x) => MONTHS[x - 1]))}`;
  if (rule.until && isDay(rule.until)) { const u = parts(dayNum(rule.until)); t += `, until ${u.d} ${MONTHS[u.m - 1]} ${u.y}`; } else if (rule.count > 0) t += rule.count === 1 ? ', once' : `, ${rule.count} times`;
  return t;
}

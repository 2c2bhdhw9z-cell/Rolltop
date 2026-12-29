// Reading and writing .ics files (RFC 5545), as other calendars make them.
import * as R from '../../../shared/repeat.js';
import type { Rule } from '../../../shared/repeat.js';
import type { CalEvent } from './model';

type Out = Omit<CalEvent, 'calendar'> & { id: string; calendar?: string };
export interface Parsed { name: string; events: Out[]; /** Rules this calendar cannot follow: only the first day was taken. */ simplified: string[]; skipped: number }
interface Prop { name: string; params: Record<string, string>; value: string }
interface Comp { name: string; props: Prop[]; comps: Comp[] }
const WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const WINDOWS: Record<string, string> = { 'W. Europe Standard Time': 'Europe/Berlin', 'Central Europe Standard Time': 'Europe/Budapest', 'Central European Standard Time': 'Europe/Warsaw', 'Romance Standard Time': 'Europe/Paris', 'GMT Standard Time': 'Europe/London', 'Greenwich Standard Time': 'Atlantic/Reykjavik', 'E. Europe Standard Time': 'Europe/Chisinau', 'FLE Standard Time': 'Europe/Kyiv', 'GTB Standard Time': 'Europe/Bucharest', 'Turkey Standard Time': 'Europe/Istanbul', 'Russian Standard Time': 'Europe/Moscow', 'Israel Standard Time': 'Asia/Jerusalem', 'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago', 'Mountain Standard Time': 'America/Denver', 'US Mountain Standard Time': 'America/Phoenix', 'Pacific Standard Time': 'America/Los_Angeles', 'Alaskan Standard Time': 'America/Anchorage', 'Hawaiian Standard Time': 'Pacific/Honolulu', 'Atlantic Standard Time': 'America/Halifax', 'E. South America Standard Time': 'America/Sao_Paulo', 'Argentina Standard Time': 'America/Argentina/Buenos_Aires', 'India Standard Time': 'Asia/Kolkata', 'China Standard Time': 'Asia/Shanghai', 'Tokyo Standard Time': 'Asia/Tokyo', 'Korea Standard Time': 'Asia/Seoul', 'Singapore Standard Time': 'Asia/Singapore', 'SE Asia Standard Time': 'Asia/Bangkok', 'Arabian Standard Time': 'Asia/Dubai', 'Arab Standard Time': 'Asia/Riyadh', 'AUS Eastern Standard Time': 'Australia/Sydney', 'E. Australia Standard Time': 'Australia/Brisbane', 'W. Australia Standard Time': 'Australia/Perth', 'New Zealand Standard Time': 'Pacific/Auckland', 'South Africa Standard Time': 'Africa/Johannesburg', UTC: 'UTC' };
const p2 = (n: number) => String(n).padStart(2, '0');
const unText = (s: string) => s.replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));

function tree(text: string): Comp {
  const root: Comp = { name: '', props: [], comps: [] }; const stack = [root];
  for (const line of text.replace(/^\uFEFF/, '').replace(/\r\n?|\n/g, '\n').replace(/\n[ \t]/g, '').split('\n')) {
    const m = /^([A-Za-z0-9-]+)((?:;[A-Za-z0-9-]+=(?:"[^"]*"|[^":;,]*)(?:,(?:"[^"]*"|[^":;,]*))*)*):(.*)$/.exec(line); if (!m) continue; const name = m[1].toUpperCase(); const top = stack[stack.length - 1];
    if (name === 'BEGIN') { const c: Comp = { name: m[3].trim().toUpperCase(), props: [], comps: [] }; top.comps.push(c); stack.push(c); } else if (name === 'END') { if (stack.length > 1) stack.pop(); } else {
      const params: Record<string, string> = {}; for (const x of m[2].matchAll(/;([A-Za-z0-9-]+)=("[^"]*"|[^;]*)/g)) params[x[1].toUpperCase()] = x[2].replace(/^"|"$/g, ''); top.props.push({ name, params, value: m[3] });
    }
  }
  return root;
}
const get = (c: Comp, n: string) => c.props.find((p) => p.name === n); const str = (c: Comp, n: string) => unText(get(c, n)?.value ?? '').trim();
const minutesOf = (v: string) => { const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim()); if (!m) return null; const t = (+(m[2] ?? 0) * 7 + +(m[3] ?? 0)) * 1440 + +(m[4] ?? 0) * 60 + +(m[5] ?? 0) + +(m[6] ?? 0) / 60; return m[1] === '-' ? -t : t; };

function ruleOf(v: string, startDay: string, zone: string, startMin: number, allDay: boolean): Rule | null {
  const f: Record<string, string> = {}; for (const x of v.toUpperCase().split(';')) { const [k, y] = x.split('='); if (y) f[k.trim()] = y.trim(); }
  const every = ({ DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' } as Record<string, Rule['every']>)[f.FREQ]; if (!every || f.BYWEEKNO || f.BYYEARDAY || f.BYHOUR?.includes(',') || f.BYMINUTE?.includes(',')) return null;
  const nums = (s?: string) => s?.split(',').map(Number).filter((n) => Number.isInteger(n) && n !== 0); const r: Rule = { every, short: 'skip' }; if (+f.INTERVAL > 1) r.step = +f.INTERVAL; if (+f.COUNT > 0) r.count = +f.COUNT; if (f.WKST === 'SU') r.weekStart = 0;
  if (f.BYDAY) { const l = f.BYDAY.split(',').map((x) => /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(x)); if (l.some((x) => !x)) return null; const nth = l.filter((x) => x![1]); if (nth.length && nth.length < l.length) return null; if (nth.length && (every === 'month' || every === 'year')) r.nth = nth.map((x) => ({ n: +x![1], day: WD.indexOf(x![2]) })); else r.days = l.map((x) => WD.indexOf(x![2])); }
  const dates = nums(f.BYMONTHDAY); const pos = nums(f.BYSETPOS); if (f.BYMONTH) r.months = nums(f.BYMONTH);
  const tail = dates && pos?.length === 1 && pos[0] === -1 ? [...dates].sort((a, b) => a - b).join() : ''; const last = ({ '28,29,30,31': 31, '28,29,30': 30, '28,29': 29 } as Record<string, number>)[tail];
  if (last) { r.dates = [last]; delete r.short; } else { if (dates?.length) r.dates = dates; if (pos?.length) r.pos = pos; }
  if (!(r.dates ?? [+startDay.slice(8)]).some((d) => d > 28) || r.nth || every === 'week' || every === 'day') delete r.short;
  const u = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(f.UNTIL ?? '');
  if (u) { let day = `${u[1]}-${u[2]}-${u[3]}`; if (u[4] && !allDay) { const w = u[7] ? R.wallOf(Date.UTC(+u[1], +u[2] - 1, +u[3], +u[4], +u[5], +u[6]), zone) : { day, min: +u[4] * 60 + +u[5] }; day = w.min < startMin ? R.shiftDay(w.day, -1) : w.day; } r.until = day; delete r.count; }
  return r;
}
export function parseIcs(text: string, newId: () => string, local = R.localZone()): Parsed {
  const root = tree(text); const cals = root.comps.filter((c) => c.name === 'VCALENDAR'); if (!cals.length) throw new Error('This is not a calendar file.');
  const out: Out[] = []; const simplified: string[] = []; let skipped = 0; const first = cals[0]; const wr = str(first, 'X-WR-TIMEZONE');
  const zones = new Map<string, string>(); for (const c of cals.flatMap((x) => x.comps)) if (c.name === 'VTIMEZONE') { const loc = str(c, 'X-LIC-LOCATION'); const id = str(c, 'TZID'); const off = /^([+-])(\d{2})(\d{2})/.exec(str(c.comps.find((x) => x.name === 'STANDARD') ?? c, 'TZOFFSETTO')); const etc = off && off[3] === '00' ? `Etc/GMT${off[1] === '+' ? '-' : '+'}${+off[2]}` : ''; zones.set(id, R.isZone(loc) ? loc : R.isZone(etc) ? etc : ''); }
  const zoneOf = (id?: string) => { if (!id) return ''; if (R.isZone(id)) return id; const tail = /([A-Za-z_]+\/[A-Za-z_/+-]+\d*)$/.exec(id.replace(/^\/[^/]+\/[^/]+\//, ''))?.[1]; return tail && R.isZone(tail) ? tail : WINDOWS[id.trim()] ?? zones.get(id) ?? ''; };
  const calZone = R.isZone(wr) ? wr : local;
  const when = (p: Prop) => {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/.exec(p.value.trim()); if (!m) return null; const day = `${m[1]}-${m[2]}-${m[3]}`; if (!R.isDay(day)) return null; if (!m[4]) return { day, allDay: true, ms: 0, zone: '' };
    if (m[7]) return { day, allDay: false, ms: Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)), zone: 'UTC' }; const zone = zoneOf(p.params.TZID) || calZone; return { day, allDay: false, ms: R.momentOf(R.dayNum(day), +m[4] * 60 + +m[5], zone), zone };
  };
  const byUid = new Map<string, Out>(); const singles: { uid: string; on: Prop; ev: Out; cancelled: boolean }[] = [];
  for (const v of cals.flatMap((c) => c.comps)) {
    if (v.name !== 'VEVENT') continue; const s = get(v, 'DTSTART') && when(get(v, 'DTSTART')!); const cancelled = str(v, 'STATUS').toUpperCase() === 'CANCELLED'; const rid = get(v, 'RECURRENCE-ID'); if (!s || (cancelled && !rid)) { skipped++; continue; }
    const rrule = get(v, 'RRULE'); const uid = str(v, 'UID') || newId(); const zone = s.allDay ? local : s.zone === 'UTC' && !rrule ? calZone : s.zone; const e = get(v, 'DTEND') && when(get(v, 'DTEND')!); const dur = get(v, 'DURATION') ? minutesOf(get(v, 'DURATION')!.value) : null; const id = newId();
    let ev: Out;
    if (s.allDay) { let endDay = e ? R.shiftDay(e.day, -1) : dur ? R.shiftDay(s.day, Math.max(1, Math.round(dur / 1440)) - 1) : s.day; if (endDay < s.day) endDay = s.day; ev = { id, title: '', allDay: true, day: s.day, endDay, start: R.midnight(s.day, local), end: R.midnight(R.shiftDay(endDay, 1), local), zone }; }
    else { const end = Math.max(s.ms, e && !e.allDay ? e.ms : dur !== null ? s.ms + dur * 60000 : s.ms); ev = { id, title: '', allDay: false, start: s.ms, end, day: R.wallOf(s.ms, zone).day, endDay: R.wallOf(end, zone).day, zone }; }
    ev.title = str(v, 'SUMMARY').replace(/\s*\n\s*/g, ' ').slice(0, 500) || 'Untitled'; ev.uid = uid; const place = str(v, 'LOCATION'); const note = str(v, 'DESCRIPTION'); const link = str(v, 'URL'); if (place) ev.place = place; if (note) ev.note = note.slice(0, 50000); if (/^https?:/i.test(link)) ev.link = link;
    const remind = v.comps.filter((c) => c.name === 'VALARM' && str(c, 'ACTION').toUpperCase() !== 'NONE').map((c) => get(c, 'TRIGGER')).map((t) => (t && t.params.VALUE !== 'DATE-TIME' && t.params.RELATED !== 'END' ? minutesOf(t.value) : null)).filter((m): m is number => m !== null).map((m) => Math.round(-m) || 0); if (remind.length) ev.remind = [...new Set(remind)].slice(0, 5);
    if (rid) { singles.push({ uid, on: rid, ev, cancelled }); continue; }
    if (rrule) { const r = ruleOf(rrule.value, ev.day, zone, ev.allDay ? 0 : R.wallOf(ev.start, zone).min, ev.allDay); if (r) ev.repeat = r; else simplified.push(ev.title); }
    const except: string[] = []; for (const p of v.props) if (p.name === 'EXDATE') for (const x of p.value.split(',')) { const w = when({ ...p, value: x }); if (w) except.push(w.allDay ? w.day : R.wallOf(w.ms, zone).day); } if (except.length && ev.repeat) ev.except = [...new Set(except)].sort();
    out.push(ev); byUid.set(uid, ev);
    for (const p of v.props) if (p.name === 'RDATE' && p.params.VALUE !== 'PERIOD') for (const x of p.value.split(',').slice(0, 500)) { const w = when({ ...p, value: x }); if (!w) continue; const extra: Out = { ...ev, id: newId(), uid: `${uid}+${x}` }; delete extra.repeat; delete extra.except; if (ev.allDay) { extra.day = w.day; extra.endDay = R.shiftDay(w.day, R.daysBetween(ev.day, ev.endDay)); extra.start = R.midnight(extra.day, local); extra.end = R.midnight(R.shiftDay(extra.endDay, 1), local); } else { extra.start = w.ms; extra.end = w.ms + ev.end - ev.start; extra.day = R.wallOf(extra.start, zone).day; extra.endDay = R.wallOf(extra.end, zone).day; } out.push(extra); }
  }
  for (const { uid, on, ev, cancelled } of singles) {
    const m = byUid.get(uid); const w = when(on); if (m?.repeat && w) { const day = w.allDay || m.allDay ? w.day : R.wallOf(w.ms, m.zone).day; m.except = [...new Set([...(m.except ?? []), day])].sort(); if (cancelled) continue; ev.series = m.id; ev.seriesDay = day; delete ev.uid; } else if (cancelled) { skipped++; continue; } else ev.uid = `${uid}+${on.value}`;
    out.push(ev);
  }
  return { name: str(first, 'X-WR-CALNAME'), events: out, simplified, skipped };
}

// ---- writing
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const enc = new TextEncoder();
function fold(line: string) { let out = ''; let n = 0; for (const ch of line) { const b = enc.encode(ch).length; if (n + b > 74) { out += '\r\n '; n = 1; } out += ch; n += b; } return out; }
const utc = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, ''); const dayOf = (k: string) => k.replace(/-/g, '');
const wall = (ms: number, z: string) => { const w = R.wallOf(ms, z); return `${dayOf(w.day)}T${p2(Math.floor(w.min / 60))}${p2(Math.floor(w.min % 60))}00`; };
const off = (ms: number) => { const m = Math.round(Math.abs(ms) / 60000); return `${ms < 0 ? '-' : '+'}${p2(Math.floor(m / 60))}${p2(m % 60)}`; };
export function ruleText(r: Rule, startDay: string, until?: string): string {
  const day = +startDay.slice(8); const p = [`FREQ=${{ day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' }[r.every]}`]; if ((r.step ?? 1) > 1) p.push(`INTERVAL=${r.step}`); if (r.weekStart === 0) p.push('WKST=SU');
  const months = r.months?.length ? r.months : r.every === 'year' && !(r.nth?.length && !r.months) && !r.days?.length ? [+startDay.slice(5, 7)] : null; if (months) p.push(`BYMONTH=${months.join(',')}`);
  if (r.nth?.length) p.push(`BYDAY=${r.nth.map((x) => `${x.n}${WD[x.day]}`).join(',')}`); else if (r.days?.length) p.push(`BYDAY=${r.days.map((d) => WD[d]).join(',')}`);
  const dates = r.dates?.length ? r.dates : (r.every === 'month' || r.every === 'year') && !r.nth?.length && !r.days?.length ? [day] : null; let pos = r.pos;
  if (dates) { if (dates.length === 1 && dates[0] > 28 && r.short !== 'skip' && !r.pos?.length) { p.push(`BYMONTHDAY=${[28, 29, 30, 31].filter((d) => d <= dates[0]).join(',')}`); pos = [-1]; } else p.push(`BYMONTHDAY=${dates.join(',')}`); }
  if (pos?.length) p.push(`BYSETPOS=${pos.join(',')}`); if (r.count) p.push(`COUNT=${r.count}`); else if (until) p.push(`UNTIL=${until}`); return p.join(';');
}
function zoneText(zone: string, from: number, to: number): string[] {
  const out = ['BEGIN:VTIMEZONE', `TZID:${zone}`]; const jumps: { at: number; a: number; b: number }[] = []; let o = R.offsetAt(from, zone);
  for (let t = from; t < to; t += R.DAY) { const n = R.offsetAt(t + R.DAY, zone); if (n !== o) { let lo = t; let hi = t + R.DAY; while (hi - lo > 1000) { const mid = Math.floor((lo + hi) / 2); if (R.offsetAt(mid, zone) === o) lo = mid; else hi = mid; } jumps.push({ at: Math.round(hi / 60000) * 60000, a: o, b: n }); o = n; } }
  const base = R.offsetAt(from, zone); const low = Math.min(base, ...jumps.map((j) => j.b)); const stamp = (ms: number) => utc(ms).slice(0, 15);
  const block = (std: boolean, at: string[], a: number, b: number) => out.push(`BEGIN:${std ? 'STANDARD' : 'DAYLIGHT'}`, `DTSTART:${at[0]}`, ...(at.length > 1 ? [`RDATE:${at.slice(1).join(',')}`] : []), `TZOFFSETFROM:${off(a)}`, `TZOFFSETTO:${off(b)}`, `END:${std ? 'STANDARD' : 'DAYLIGHT'}`);
  block(base === low, [stamp(from + base)], base, base); const groups = new Map<string, typeof jumps>(); for (const j of jumps) { const k = `${j.a}|${j.b}`; groups.set(k, [...(groups.get(k) ?? []), j]); }
  for (const g of groups.values()) block(g[0].b === low, g.map((j) => stamp(j.at + j.a)), g[0].a, g[0].b); out.push('END:VTIMEZONE'); return out;
}
export function writeIcs(events: (Omit<CalEvent, 'calendar'> & { id: string; updatedAt?: number })[], name: string, now = Date.now()): string {
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Rolltop//Calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(name)}`]; const byId = new Map(events.map((e) => [e.id, e])); const local = R.localZone();
  const zones = new Map<string, [number, number]>(); for (const e of events) if (!e.allDay) { const z = R.isZone(e.zone) ? e.zone : local; if (z === 'UTC') continue; const end = e.repeat ? (e.repeat.until ? R.midnight(e.repeat.until, z) + R.DAY : Math.max(now, e.start) + 5 * 366 * R.DAY) : e.end; const old = zones.get(z); zones.set(z, [Math.min(old?.[0] ?? Infinity, e.start), Math.max(old?.[1] ?? 0, end)]); }
  for (const [z, [a, b]] of zones) out.push(...zoneText(z, a - 370 * R.DAY, Math.min(b, a + 60 * 366 * R.DAY) + 2 * R.DAY));
  const at = (n: string, ms: number, z: string) => (z === 'UTC' ? `${n}:${utc(ms)}` : `${n};TZID=${z}:${wall(ms, z)}`); const uidOf = (e: (typeof events)[number]) => e.uid || `${e.id}@rolltop`;
  for (const e of events) {
    const z = R.isZone(e.zone) ? e.zone : local; const master = e.series ? byId.get(e.series) : undefined; const stamp = (n: string, day: string, m: (typeof events)[number]) => (m.allDay ? `${n};VALUE=DATE:${dayOf(day)}` : at(n, R.timesOn(R.clockOf(m, z), R.dayNum(day)).start, R.isZone(m.zone) ? m.zone : local));
    out.push('BEGIN:VEVENT', `UID:${esc(master ? uidOf(master) : uidOf(e))}`, `DTSTAMP:${utc(e.updatedAt || now)}`); if (master?.repeat && e.seriesDay) out.push(stamp('RECURRENCE-ID', e.seriesDay, master));
    if (e.allDay) out.push(`DTSTART;VALUE=DATE:${dayOf(e.day)}`, `DTEND;VALUE=DATE:${dayOf(R.shiftDay(e.endDay || e.day, 1))}`); else out.push(at('DTSTART', e.start, z), at('DTEND', e.end, z));
    out.push(`SUMMARY:${esc(e.title || 'Untitled')}`); if (e.place) out.push(`LOCATION:${esc(e.place)}`); if (e.note) out.push(`DESCRIPTION:${esc(e.note)}`); if (e.link) out.push(`URL:${e.link}`);
    if (e.repeat) { const c = e.allDay ? null : R.clockOf(e, z); out.push(`RRULE:${ruleText(e.repeat, e.allDay ? e.day : c!.day, e.repeat.until ? (c ? utc(R.timesOn(c, R.dayNum(e.repeat.until)).start) : dayOf(e.repeat.until)) : undefined)}`); const own = new Set(events.filter((x) => x.series === e.id).map((x) => x.seriesDay)); for (const x of e.except ?? []) if (!own.has(x)) out.push(stamp('EXDATE', x, e)); }
    for (const m of e.remind ?? []) { const a = Math.abs(m); const t = a === 0 ? 'PT0S' : a % 1440 === 0 ? `P${a / 1440}D` : `P${a >= 1440 ? `${Math.floor(a / 1440)}D` : ''}T${Math.floor((a % 1440) / 60) ? `${Math.floor((a % 1440) / 60)}H` : ''}${a % 60 ? `${a % 60}M` : ''}`; out.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title || 'Untitled')}`, `TRIGGER:${m > 0 ? '-' : ''}${t}`, 'END:VALARM'); }
    out.push('END:VEVENT');
  }
  out.push('END:VCALENDAR'); return `${out.map(fold).join('\r\n')}\r\n`;
}

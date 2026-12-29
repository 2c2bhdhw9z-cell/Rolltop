// What an event is, how it is changed, and how a change is undone.
import { useMemo } from 'react';
import { getSetting, newId, nextSlot, os, store, useCollection } from '@rt/sdk';
import type { Rec, Tone } from '@rt/sdk';
import * as R from '../../../shared/repeat.js';
import type { Occurrence, Rule } from '../../../shared/repeat.js';

export { R }; export type { Rule };
export interface CalEvent {
  title: string; start: number; end: number; allDay: boolean; day: string; endDay: string; zone: string; calendar: string;
  place?: string; note?: string; link?: string; repeat?: Rule | null; except?: string[]; remind?: number[]; colour?: Tone; uid?: string;
  /** One day that was taken out of a series and changed. */
  series?: string; seriesDay?: string;
}
export type Ev = Rec<CalEvent>;
export interface Cal { name: string; colour: Tone; hidden?: boolean; order?: number }
export interface Item {
  key: string; kind: 'event' | 'task' | 'draft'; id: string; on: string; title: string; start: number; end: number; allDay: boolean; day: string; endDay: string; tone: Tone; place?: string; repeats?: boolean; done?: boolean; event?: Ev; task?: any;
}
export const TONES: { value: Tone; label: string }[] = [{ value: 'sky', label: 'Sky' }, { value: 'moss', label: 'Moss' }, { value: 'rust', label: 'Rust' }, { value: 'plum', label: 'Plum' }, { value: 'brass', label: 'Brass' }, { value: 'teal', label: 'Teal' }, { value: 'rose', label: 'Rose' }, { value: 'ink', label: 'Ink' }];
export const FIRST: Rec<Cal> = { id: 'main', name: 'My calendar', colour: 'sky', createdAt: 0, updatedAt: 0 };
export const here = () => R.localZone();
export const todayKey = () => R.wallOf(Date.now(), here()).day;
export const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); };
export const toTime = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(Math.floor(min % 60)).padStart(2, '0')}`;
const events = () => store<CalEvent>('calendar.events'); const calendars = () => store<Cal>('calendar.calendars');

export function useCalendars() {
  const { items, ready } = useCollection<Cal>('calendar.calendars');
  const cals = useMemo(() => (items.length ? [...items].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt - b.createdAt) : [FIRST]), [items]);
  return { cals, ready };
}
/** Everything to show between two moments, in order. */
export function useItems(from: number, to: number, evs: Ev[], cals: Rec<Cal>[], tasks: any[], showTasks: boolean): Item[] {
  return useMemo(() => {
    const z = here(); const by = new Map(cals.map((c) => [c.id, c])); const calOf = (e: Ev) => by.get(e.calendar) ?? cals[0];
    const out: Item[] = R.expandAll(evs.filter((e) => !calOf(e).hidden), from, to, z).map((o) => itemOf(o.event, o, calOf(o.event)));
    if (showTasks) for (const t of tasks) if (R.isDay(t.due)) { const s = R.midnight(t.due, z); const e = R.midnight(R.shiftDay(t.due, 1), z); if (s < to && e > from) out.push({ key: `task:${t.id}`, kind: 'task', id: t.id, on: t.due, title: t.title || 'Task', start: s, end: e, allDay: true, day: t.due, endDay: t.due, tone: 'rust', done: !!t.done, task: t }); }
    return out;
  }, [from, to, evs, cals, tasks, showTasks]);
}
export const itemOf = (e: Ev, o: Occurrence, cal?: Cal): Item => ({ key: `${e.id}@${o.on}`, kind: 'event', id: e.id, on: o.on, title: e.title || 'Untitled', start: o.start, end: o.end, allDay: o.allDay, day: o.day, endDay: o.endDay, tone: e.colour ?? cal?.colour ?? 'sky', place: e.place, repeats: !!e.repeat, event: e });

// ---- changes and undo
interface Step { coll: 'events' | 'calendars'; id: string; before: any; after: any }
const past: Step[][] = []; let ahead: Step[][] = [];
async function apply(steps: Step[], side: 'before' | 'after') {
  for (const coll of ['calendars', 'events'] as const) {
    const s: any = coll === 'events' ? events() : calendars(); const mine = steps.filter((x) => x.coll === coll);
    const put = mine.filter((x) => x[side]).map((x) => x[side]); const gone = mine.filter((x) => !x[side]).map((x) => x.id);
    for (let i = 0; i < put.length; i += 1000) await s.putMany(put.slice(i, i + 1000)); if (gone.length) await s.remove(gone);
  }
}
export interface Change { put?: (CalEvent & { id: string })[]; remove?: string[]; putCals?: (Cal & { id: string })[]; removeCals?: string[] }
export async function change(c: Change, say?: string): Promise<boolean> {
  const cals = calendars(); const all = await cals.all(); const putCals = [...(c.putCals ?? [])];
  // The first calendar exists only on the screen until something is kept in it.
  if (!all.length && (c.put?.length || putCals.length) && !putCals.some((x) => x.id === FIRST.id) && !c.removeCals?.includes(FIRST.id)) { const { createdAt, updatedAt, ...first } = FIRST; putCals.unshift({ ...first, order: -1 }); }
  const steps: Step[] = [
    ...putCals.map((x): Step => ({ coll: 'calendars', id: x.id, before: cals.get(x.id) ?? null, after: x })), ...(c.removeCals ?? []).map((id): Step => ({ coll: 'calendars', id, before: cals.get(id) ?? null, after: null })),
    ...(c.put ?? []).map((x): Step => ({ coll: 'events', id: x.id, before: events().get(x.id) ?? null, after: x })), ...(c.remove ?? []).map((id): Step => ({ coll: 'events', id, before: events().get(id) ?? null, after: null })),
  ];
  if (!steps.length) return true;
  try { await apply(steps, 'after'); } catch (e) { os.fail(e, 'That could not be saved.'); return false; }
  past.push(steps); if (past.length > 100) past.shift(); ahead = [];
  if (say) os.toast(say, { action: { label: 'Undo', run: () => { if (past[past.length - 1] === steps) undo(); else if (past.includes(steps)) { past.splice(past.indexOf(steps), 1); apply(steps, 'before').catch(os.fail); } } } });
  return true;
}
export async function undo() { const s = past.pop(); if (!s) { os.toast('Nothing to undo'); return; } try { await apply(s, 'before'); ahead.push(s); } catch (e) { past.push(s); os.fail(e); } }
export async function redo() { const s = ahead.pop(); if (!s) { os.toast('Nothing to do again'); return; } try { await apply(s, 'after'); past.push(s); } catch (e) { ahead.push(s); os.fail(e); } }

// ---- the form
export interface Draft {
  id?: string; on?: string; title: string; allDay: boolean; day: string; time: string; endDay: string; endTime: string; zone: string; calendar: string; place: string; note: string; link: string; repeat: Rule | null; remind: number[]; colour?: Tone;
  /** The person chose another rule, not only another day. */
  newRule?: boolean; was: string;
}
const content = (d: Draft) => JSON.stringify([d.title, d.allDay, d.day, d.allDay ? '' : d.time, d.endDay, d.allDay ? '' : d.endTime, d.zone, d.calendar, d.place, d.note, d.link, d.newRule ? d.repeat : null, d.remind, d.colour ?? null]);
export const changed = (d: Draft) => content(d) !== d.was;
const sealed = (d: Omit<Draft, 'was'>): Draft => { const x = { ...d, was: '' }; x.was = content(x); return x; };
export const defaultLength = () => Math.max(5, Number(getSetting('calendar.length', 60)) || 60);
export const defaultRemind = (allDay: boolean): number[] => getSetting(allDay ? 'calendar.remindAllDay' : 'calendar.remind', allDay ? [] : [10]);
/** A new event. Without a time: the next half hour today, nine o'clock on other days. */
export function newDraft(p: { title?: string; start?: number; end?: number; day?: string; endDay?: string; allDay?: boolean; calendar: string; place?: string; note?: string; repeat?: Rule | null }): Draft {
  const z = here(); let start = p.start; const t = todayKey();
  if (p.allDay) { const day = p.day ?? t; return sealed({ title: p.title ?? '', allDay: true, day, endDay: p.endDay && p.endDay >= day ? p.endDay : day, time: '09:00', endTime: '10:00', zone: z, calendar: p.calendar, place: p.place ?? '', note: p.note ?? '', link: '', repeat: p.repeat ?? null, remind: defaultRemind(true) }); }
  if (start === undefined) start = !p.day || p.day === t ? +nextSlot() : R.momentOf(R.dayNum(p.day), 540, z);
  const end = p.end !== undefined && p.end >= start ? p.end : start + defaultLength() * 60000; const a = R.wallOf(start, z); const b = R.wallOf(end, z);
  return sealed({ title: p.title ?? '', allDay: false, day: a.day, time: toTime(a.min), endDay: b.day, endTime: toTime(b.min), zone: z, calendar: p.calendar, place: p.place ?? '', note: p.note ?? '', link: '', repeat: p.repeat ?? null, remind: defaultRemind(false) });
}
export function draftOf(e: Ev, o: Occurrence): Draft {
  const z = R.isZone(e.zone) ? e.zone : here(); const a = R.wallOf(o.start, z); const b = R.wallOf(o.end, z);
  return sealed({ id: e.id, on: o.on, title: e.title ?? '', allDay: !!e.allDay, day: e.allDay ? o.day : a.day, endDay: e.allDay ? o.endDay : b.day, time: e.allDay ? '09:00' : toTime(a.min), endTime: e.allDay ? '10:00' : toTime(b.min), zone: z, calendar: e.calendar, place: e.place ?? '', note: e.note ?? '', link: e.link ?? '', repeat: e.repeat ?? null, remind: e.remind ?? [], colour: e.colour });
}
export const spanOf = (d: Draft) => { if (d.allDay) return { start: R.midnight(d.day, here()), end: R.midnight(R.shiftDay(d.endDay, 1), here()) }; const start = R.momentOf(R.dayNum(d.day), toMin(d.time), d.zone); return { start, end: Math.max(start, R.momentOf(R.dayNum(d.endDay), toMin(d.endTime), d.zone)) }; };
export function eventOf(d: Draft, old: Partial<CalEvent> = {}): CalEvent {
  const { start, end } = spanOf(d); const { series, seriesDay, uid } = old; const e: CalEvent = { title: d.title.trim() || 'Untitled', start, end, allDay: d.allDay, day: d.day, endDay: d.endDay < d.day ? d.day : d.endDay, zone: d.zone, calendar: d.calendar };
  if (d.place.trim()) e.place = d.place.trim(); if (d.note.trim()) e.note = d.note; if (d.link.trim()) e.link = d.link.trim(); if (d.repeat) e.repeat = d.repeat; if (d.remind.length) e.remind = d.remind; if (d.colour) e.colour = d.colour;
  if (series) { e.series = series; e.seriesDay = seriesDay; } if (uid && !series) e.uid = uid; return e;
}
const moved = (d: Draft, day: string): Draft => ({ ...d, day, endDay: R.shiftDay(day, Math.max(0, R.daysBetween(d.day, d.endDay))) });
export type Scope = 'one' | 'later' | 'all';
/** What has to be written when one day of a series is edited. `others` are the days that were changed before. */
export function editSeries(ev: Ev, on: string, d: Draft, scope: Scope, others: Ev[]): Change {
  const rule = ev.repeat!; const first = R.startDayOf(ev, here()); const by = R.daysBetween(on, d.day); const wd = (k: string) => R.weekdayOf(R.dayNum(k)); const many = rule.every === 'week' && (rule.days?.length ?? 0) > 1;
  const shift = (k: string) => (!many || wd(k) === wd(on) ? R.shiftDay(k, by) : k);
  if (scope === 'one') return { put: [{ ...ev, except: [...new Set([...(ev.except ?? []), on])].sort() }, { ...eventOf({ ...d, repeat: null }), series: ev.id, seriesDay: on, id: newId() }] };
  if (scope === 'later' && on > first) {
    const { before, after } = R.splitRule(rule, first, on); const next = d.newRule ? d.repeat : R.moveRule(after, on, d.day); const id = newId();
    return { put: [{ ...ev, repeat: before, except: (ev.except ?? []).filter((x) => x < on) }, { ...eventOf({ ...d, repeat: next }), except: d.newRule ? [] : (ev.except ?? []).filter((x) => x >= on).map(shift), id }, ...others.filter((o) => (o.seriesDay ?? '') >= on).map((o) => ({ ...o, series: id, seriesDay: shift(o.seriesDay!) }))] };
  }
  const next = d.newRule ? d.repeat : R.moveRule(rule, on, d.day); const start = next ? R.alignStart(next, shift(first)) : d.day;
  const e: CalEvent & { id: string } = { ...eventOf({ ...moved(d, start), repeat: next }, ev), id: ev.id }; if (next && ev.except?.length) e.except = ev.except.map(shift);
  return { put: [e, ...(by ? others.map((o) => ({ ...o, seriesDay: shift(o.seriesDay!) })) : [])] };
}
export function removeSeries(ev: Ev, on: string, scope: Scope, others: Ev[]): Change {
  const first = R.startDayOf(ev, here()); if (scope === 'one') return { put: [{ ...ev, except: [...new Set([...(ev.except ?? []), on])].sort() }] };
  if (scope === 'later' && on > first) return { put: [{ ...ev, repeat: R.splitRule(ev.repeat!, first, on).before }], remove: others.filter((o) => (o.seriesDay ?? '') >= on).map((o) => o.id) };
  return { remove: [ev.id, ...others.map((o) => o.id)] };
}
export const othersOf = async (id: string) => (await events().all()).filter((e) => e.series === id);
export const eventById = (id: string) => events().get(id);
export async function askScope(what: 'change' | 'delete' | 'move', on: string, first: string, onlyRule = false): Promise<Scope | null> {
  const verb = { change: 'Change', delete: 'Delete', move: 'Move' }[what];
  return os.choose<Scope>({ title: `${verb} a repeating event`, options: [
    ...(onlyRule ? [] : [{ value: 'one' as Scope, label: 'Only this one', hint: 'All the others stay as they are' }]),
    ...(on > first ? [{ value: 'later' as Scope, label: 'This and all later ones', hint: 'What has been stays as it was' }] : []), { value: 'all', label: 'All of them', hint: 'Also the ones in the past' }] });
}
/** Saves a form. 'back' means that the person thought again: the form stays open with everything in it. */
export async function saveDraft(d: Draft, verb: 'change' | 'move' = 'change', say?: string): Promise<'saved' | 'same' | 'back'> {
  const old = d.id ? eventById(d.id) : undefined;
  if (d.id && old && !changed(d)) return 'same';
  if (!old) { // new, or taken away in another window in the meantime
    const day = d.repeat ? R.alignStart(d.repeat, d.day) : d.day; const id = newId(); const e = { ...eventOf(moved(d, day)), id }; if (!(await change({ put: [e] }, say))) return 'back';
    os.log({ app: 'calendar', verb: 'planned', title: e.title, args: { id, day } }); return 'saved';
  }
  if (!old.repeat) { const day = d.repeat ? R.alignStart(d.repeat, d.day) : d.day; return (await change({ put: [{ ...eventOf(moved(d, day), old), id: old.id }] }, say)) ? 'saved' : 'back'; }
  const on = d.on ?? old.day; const scope = await askScope(verb, on, R.startDayOf(old, here()), d.newRule); if (!scope) return 'back';
  return (await change(editSeries(old, on, d, scope, await othersOf(old.id)), say ?? 'Changed')) ? 'saved' : 'back';
}
export async function removeItem(id: string, on: string): Promise<boolean> {
  const e = eventById(id); if (!e) return true; let c: Change = { remove: [id] };
  if (e.repeat) { const scope = await askScope('delete', on, R.startDayOf(e, here())); if (!scope) return false; c = removeSeries(e, on, scope, await othersOf(id)); }
  return change(c, `Deleted ${e.title || 'the event'}`);
}

// ---- adding in words
import { parseQuick } from '../../sdk/when.ts';
const MON = 'january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec';
export interface Read { title: string; draft: Draft; when: string; repeat: string; cal: string }
export function readWords(text: string, cals: Rec<Cal>[], fallback: string, now = new Date()): Read | null {
  let t = text.trim(); if (!t) return null;
  t = t.replace(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th|\\.)?\\s*(?:-|–|to|until)\\s*(\\d{1,2})(?:st|nd|rd|th|\\.)?\\s+(${MON})\\b`, 'gi'), '$1 $3 to $2 $3');
  const read = (s: string) => { const o = { lengths: true, monthFirst: /^\D*\d+\D+(1[3-9]|2\d|3[01])\D/.test(new Date(2024, 0, 25).toLocaleDateString()) }; const a = parseQuick(s, now, o); const plain = a.spans.filter((x) => x.kind === 'priority' || x.kind === 'project' || (x.kind === 'tag' && !cals.some((c) => c.name.toLowerCase().replace(/\s/g, '') === s.slice(x.from + 1, x.to).toLowerCase()))).map((x) => s.slice(x.from, x.to)); return plain.length ? parseQuick(s, now, { ...o, plain }) : a; };
  const calOf = (tags: string[]) => cals.find((c) => tags.some((x) => x.toLowerCase() === c.name.toLowerCase().replace(/\s/g, ''))); let q = read(t); let endDay: string | undefined;
  for (const m of t.matchAll(/\s+(?:to|until|till|through|–|-)\s+/gi)) { const a = read(t.slice(0, m.index)); const b = read(t.slice(m.index + m[0].length)); if (a.due && b.due && !a.time && !b.time && !a.repeat && !b.repeat && b.spans[0]?.from === 0 && b.spans[0].kind === 'date' && b.due > a.due) { q = { ...a, title: `${a.title} ${b.title}`.trim(), tags: [...a.tags, ...b.tags] }; endDay = b.due; break; } }
  const cal = calOf(q.tags) ?? cals.find((c) => c.id === fallback) ?? cals[0]; const r = q.repeat; const z = here();
  const repeat: Rule | null = r ? { every: r.unit, ...(r.every > 1 ? { step: r.every } : {}), ...(r.days?.length ? { days: r.days } : {}), ...(r.nth ? { nth: [r.nth] } : r.monthDay ? { dates: [r.monthDay] } : {}), ...(r.month ? { months: [r.month] } : {}), ...(r.until ? { until: r.until } : {}) } : null;
  let draft: Draft;
  if (q.due && !q.time) draft = newDraft({ title: q.title, allDay: true, day: q.due, endDay, calendar: cal.id, repeat });
  else {
    const start = q.time ? R.momentOf(R.dayNum(q.due ?? todayKey()), toMin(q.time), z) : +nextSlot(now); let end: number | undefined; const w = R.wallOf(start, z);
    if (q.endTime) { const m = q.endTime === '23:59' ? 1440 : toMin(q.endTime); end = R.momentOf(w.n + (m <= w.min ? 1 : 0), m, z); } else if (q.minutes) end = start + q.minutes * 60000;
    draft = newDraft({ title: q.title, start, end, calendar: cal.id, repeat });
  }
  if (repeat) draft = moved(draft, R.alignStart(repeat, draft.day)); draft = { ...draft, newRule: !!repeat };
  return { title: q.title, draft, when: sayWhen(spanOf(draft), draft.allDay), repeat: repeat ? R.sayRule(repeat, draft.day) : '', cal: cals.length > 1 ? cal.name : '' };
}

// ---- times in words
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, o); const T = fmt({ hour: 'numeric', minute: '2-digit' }); const D = fmt({ weekday: 'short', day: 'numeric', month: 'short' }); const DY = fmt({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const sayTime = (ms: number) => T.format(ms);
export const sayDay = (k: string) => { const d = R.midnight(k, here()) + 43200000; return (k.slice(0, 4) === todayKey().slice(0, 4) ? D : DY).format(d); };
export function sayWhen({ start, end }: { start: number; end: number }, allDay: boolean): string {
  const z = here(); const a = R.wallOf(start, z).day; const b = R.wallOf(allDay ? end - 1 : end, z).day;
  if (allDay) return a === b ? `${sayDay(a)}, all day` : `${sayDay(a)} to ${sayDay(b)}`;
  if (start === end) return `${sayDay(a)}, ${sayTime(start)}`; return a === b || (b === R.shiftDay(a, 1) && end - start < 86400000) ? `${sayDay(a)}, ${sayTime(start)} to ${sayTime(end)}` : `${sayDay(a)}, ${sayTime(start)} to ${sayDay(b)}, ${sayTime(end)}`;
}
export const sayLength = (ms: number) => { const m = Math.round(ms / 60000); const d = Math.floor(m / 1440); const h = Math.floor((m % 1440) / 60); return [d && `${d} ${d === 1 ? 'day' : 'days'}`, h && `${h} h`, m % 60 && `${m % 60} min`].filter(Boolean).join(' ') || 'No length'; };
export const REMIND: [number, string][] = [[0, 'When it starts'], [5, '5 min before'], [10, '10 min before'], [15, '15 min before'], [30, '30 min before'], [60, '1 hour before'], [120, '2 hours before'], [1440, '1 day before'], [2880, '2 days before'], [10080, '1 week before']];
export const REMIND_DAY: [number, string][] = [[-540, `That day at ${sayTime(+new Date(2024, 0, 1, 9))}`], [360, `The evening before at ${sayTime(+new Date(2024, 0, 1, 18))}`], [900, `The day before at ${sayTime(+new Date(2024, 0, 1, 9))}`], [9540, `A week before at ${sayTime(+new Date(2024, 0, 1, 9))}`]];
export const sayRemind = (m: number, allDay: boolean) => (allDay ? REMIND_DAY : REMIND).find((x) => x[0] === m)?.[1] ?? (allDay ? (m <= 0 ? `That day at ${toTime(-m)}` : `${sayLength(m * 60000)} before midnight`) : m < 0 ? `${sayLength(-m * 60000)} after it starts` : `${sayLength(m * 60000)} before`);

// The calendar's .ics reader and writer, its series edits and its words, bundled on the fly.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.TZ = 'Europe/Berlin';
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dir = mkdtempSync(join(tmpdir(), 'rt-ics-')); const root = new URL('../../', import.meta.url).pathname;
const stub = { name: 'stub', setup(b) { b.onResolve({ filter: /^@rt\/sdk$/ }, () => ({ path: 'sdk', namespace: 's' })); b.onLoad({ filter: /.*/, namespace: 's' }, () => ({ contents: 'let n=0;export const newId=()=>"n"+(++n);export const getSetting=(k,d)=>d;export const os={};export const store=()=>({});export const useCollection=()=>({items:[]});export const nextSlot=(b=new Date())=>{const x=new Date(b);x.setSeconds(0,0);x.setMinutes(Math.ceil((x.getMinutes()+1)/30)*30);return x;};' })); b.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'r' })); b.onLoad({ filter: /.*/, namespace: 'r' }, () => ({ contents: 'export const useMemo=(f)=>f();' })); } };
await build({ stdin: { contents: "export * from './web/apps/calendar/ics.ts'; export * as M from './web/apps/calendar/model.ts';", resolveDir: root, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: join(dir, 'x.mjs'), plugins: [stub] });
const { parseIcs, writeIcs, M } = await import(join(dir, 'x.mjs')); test.after(() => rmSync(dir, { recursive: true, force: true }));
const B = 'Europe/Berlin'; const R = M.R; let n = 0; const id = () => `i${++n}`; const at = (d, h, m = 0, z = B) => R.momentOf(R.dayNum(d), h * 60 + m, z); const eq = assert.deepEqual;
const file = (...l) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...l, 'END:VCALENDAR'].join('\r\n'); const vevent = (...l) => ['BEGIN:VEVENT', ...l, 'END:VEVENT'];

test('reads what others write', () => {
  const r = parseIcs(file('X-WR-CALNAME:Team\\, all', ...vevent('UID:1', 'SUMMARY:A long line that is', '  folded\\; yes', 'DTSTART;TZID=W. Europe Standard Time:20270105T090000', 'DTEND;TZID=W. Europe Standard Time:20270105T093000', 'RRULE:FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20270131T080000Z', 'EXDATE;TZID=Europe/Berlin:20270107T090000', 'LOCATION:Room 1', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT15M', 'END:VALARM'),
    ...vevent('UID:1', 'RECURRENCE-ID;TZID=Europe/Berlin:20270112T090000', 'SUMMARY:Later', 'DTSTART;TZID=Europe/Berlin:20270112T110000', 'DURATION:PT1H'), ...vevent('UID:2', 'SUMMARY:Trip', 'DTSTART;VALUE=DATE:20270301', 'DTEND;VALUE=DATE:20270304'), ...vevent('UID:3', 'SUMMARY:Odd', 'DTSTART:20270101T100000Z', 'RRULE:FREQ=HOURLY'), ...vevent('UID:4', 'STATUS:CANCELLED', 'DTSTART:20270101T100000Z')), id, B);
  assert.equal(r.name, 'Team, all'); assert.equal(r.skipped, 1); eq(r.simplified, ['Odd']); const [a, trip, odd, one] = r.events; assert.equal(a.title, 'A long line that is folded; yes'); assert.equal(a.zone, B); assert.equal(a.start, at('2027-01-05', 9)); eq(a.repeat, { every: 'week', days: [2, 4], until: '2027-01-31' }); eq(a.except, ['2027-01-07', '2027-01-12']); eq(a.remind, [15]); assert.equal(a.place, 'Room 1');
  eq([trip.day, trip.endDay], ['2027-03-01', '2027-03-03']); assert.equal(odd.repeat, undefined); eq([one.series, one.seriesDay, one.end - one.start], [a.id, '2027-01-12', 3600000]);
  assert.throws(() => parseIcs('hello', id));
});
test('writes and reads back the same', () => {
  const evs = [{ id: 'a', title: 'Übung, mit; Zeichen\\', note: 'one\ntwo', start: at('2026-12-31', 18), end: at('2027-01-01', 1), allDay: false, day: '2026-12-31', endDay: '2027-01-01', zone: B, repeat: { every: 'month', dates: [31] }, except: ['2027-01-31', '2027-02-28'], remind: [10, 1440, 0] }, { id: 'b', title: 'Moved', start: at('2027-02-27', 18), end: at('2027-02-27', 19), allDay: false, day: '2027-02-27', endDay: '2027-02-27', zone: B, series: 'a', seriesDay: '2027-02-28' }, { id: 'c', title: 'Birthday', allDay: true, day: '2028-02-29', endDay: '2028-02-29', start: 0, end: 0, zone: B, repeat: { every: 'year' }, remind: [-540] }, { id: 'd', title: 'Friday', start: at('2027-01-29', 9, 0, 'America/New_York'), end: at('2027-01-29', 10, 0, 'America/New_York'), allDay: false, day: '2027-01-29', endDay: '2027-01-29', zone: 'America/New_York', repeat: { every: 'month', nth: [{ n: -1, day: 5 }], count: 4 } }];
  const text = writeIcs(evs, 'Mine'); assert.ok(text.split('\r\n').every((l) => Buffer.byteLength(l) <= 75)); assert.match(text, /RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1/); assert.match(text, /RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1/); assert.match(text, /TZOFFSETFROM:\+0200\r\nTZOFFSETTO:\+0100/); assert.equal(text.match(/^EXDATE/gm).length, 1);
  const r = parseIcs(text, id, B); const [a, c, d, b] = r.events; const span = [at('2026-12-01', 0), at('2030-12-31', 0)]; const list = (e) => R.expand(e, ...span, B).map((o) => [o.start, o.end]);
  for (const [x, y] of [[evs[0], a], [evs[1], b], [evs[2], c], [evs[3], d]]) { assert.equal(y.title, x.title); eq(list(y), list(x)); eq(y.remind, x.remind); } assert.equal(a.note, 'one\ntwo'); assert.equal(b.series, a.id);
});
const series = (repeat, day = '2026-12-29') => ({ id: 's', title: 'S', start: at(day, 9), end: at(day, 10), allDay: false, day, endDay: day, zone: B, calendar: 'main', repeat });
const days = (evs) => evs.flatMap((e) => R.expand(e, at('2026-12-01', 0), at('2027-02-15', 0), B).map((o) => `${o.day} ${R.wallOf(o.start, B).min / 60}`)).sort(); const edit = (ev, on, patch, scope, others = []) => { const d = { ...M.draftOf(ev, R.occurrence(ev, on, B)), ...patch }; return M.editSeries(ev, on, d, scope, others).put; };
test('this one, this and later, all', () => {
  const ev = series({ every: 'week', count: 5 }); eq(days(edit(ev, '2027-01-05', { time: '11:00', endTime: '12:00' }, 'one')), ['2026-12-29 9', '2027-01-05 11', '2027-01-12 9', '2027-01-19 9', '2027-01-26 9']);
  eq(days(edit(ev, '2027-01-12', { day: '2027-01-14', endDay: '2027-01-14' }, 'later')), ['2026-12-29 9', '2027-01-05 9', '2027-01-14 9', '2027-01-21 9', '2027-01-28 9']); eq(days(edit(ev, '2027-01-12', { day: '2027-01-11', endDay: '2027-01-11', time: '08:00' }, 'all')), ['2026-12-28 8', '2027-01-04 8', '2027-01-11 8', '2027-01-18 8', '2027-01-25 8']);
  const two = series({ every: 'week', days: [1, 3], until: '2027-01-08' }, '2026-12-28'); eq(days(edit(two, '2026-12-30', { day: '2026-12-31', endDay: '2026-12-31' }, 'all')), ['2026-12-28 9', '2026-12-31 9', '2027-01-04 9', '2027-01-07 9']);
  eq(days(edit(ev, '2027-01-12', { newRule: true, repeat: { every: 'day', count: 2 } }, 'later')), ['2026-12-29 9', '2027-01-05 9', '2027-01-12 9', '2027-01-13 9']); const gone = M.removeSeries(ev, '2027-01-12', 'later', []); eq(days(gone.put), ['2026-12-29 9', '2027-01-05 9']);
});
test('words', () => {
  const cals = [{ id: 'main', name: 'My calendar', colour: 'sky' }, { id: 'w', name: 'Work', colour: 'rust' }]; const now = new Date(2026, 11, 29, 19, 40); const read = (t) => { const r = M.readWords(t, cals, 'main', now); const d = r.draft; return [r.title, d.day, d.allDay ? 'all day' : `${d.time}-${d.endTime}`, d.endDay, d.calendar]; };
  eq(read('Lunch with Ana friday 12:30'), ['Lunch with Ana', '2027-01-01', '12:30-13:30', '2027-01-01', 'main']); eq(read('Holiday 3-10 Jan'), ['Holiday', '2027-01-03', 'all day', '2027-01-10', 'main']); eq(read('Tea'), ['Tea', '2026-12-29', '20:00-21:00', '2026-12-29', 'main']); eq(read('Party 10pm to 2am #work').slice(0, 5), ['Party', '2026-12-29', '22:00-02:00', '2026-12-30', 'w']); eq(read('Budget #42 tomorrow for 90 min at 9:00'), ['Budget #42', '2026-12-30', '09:00-10:30', '2026-12-30', 'main']);
  const r = M.readWords('Rent every month on the 31st', cals, 'main', now); eq(r.draft.repeat, { every: 'month', dates: [31] }); assert.equal(r.draft.day, '2026-12-31');
});

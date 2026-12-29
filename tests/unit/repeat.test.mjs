// node --test tests/unit/repeat.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../../shared/repeat.js';

const B = 'Europe/Berlin'; const eq = assert.deepEqual;
const days = (rule, start, from, to, max) => R.ruleDays(rule, R.dayNum(start), R.dayNum(from), R.dayNum(to), max).map(R.dayKeyOf);
const at = (day, time, zone = B) => { const [h, m] = time.split(':').map(Number); return R.momentOf(R.dayNum(day), h * 60 + m, zone); };
const clock = (ms, zone = B) => { const w = R.wallOf(ms, zone); return `${w.day} ${String(Math.floor(w.min / 60)).padStart(2, '0')}:${String(w.min % 60).padStart(2, '0')}`; };

test('days and months', () => {
  assert.equal(R.dayKeyOf(R.dayNum('2028-02-29')), '2028-02-29'); assert.equal(R.isDay('2027-02-29'), false); assert.equal(R.isDay('2027-02-28'), true); assert.equal(R.isDay(null), false);
  assert.equal(R.weekdayOf(R.dayNum('2026-12-29')), 2); assert.equal(R.shiftDay('2026-12-31', 1), '2027-01-01'); assert.equal(R.daysInMonth(2028, 2), 29); assert.equal(R.daysInMonth(2100, 2), 28);
});
test('clock and moment agree with Date in the zone of this machine', () => {
  const z = R.localZone();
  for (let d = new Date(2026, 0, 1); d.getFullYear() < 2028; d.setDate(d.getDate() + 3)) for (const h of [0, 7, 13, 23]) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, 15); const k = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; assert.equal(R.momentOf(R.dayNum(k), h * 60 + 15, z), +x); }
});
test('daylight saving in Berlin, New York, Lord Howe and Sydney', () => {
  assert.equal(new Date(at('2026-03-29', '01:30')).toISOString(), '2026-03-29T00:30:00.000Z');
  assert.equal(clock(at('2026-03-29', '02:30')), '2026-03-29 03:30'); // skipped hour moves on
  assert.equal(new Date(at('2026-10-25', '02:30')).toISOString(), '2026-10-25T00:30:00.000Z'); // the first of the two
  assert.equal(new Date(at('2026-10-25', '03:00')).toISOString(), '2026-10-25T02:00:00.000Z');
  assert.equal(new Date(at('2026-03-08', '09:00', 'America/New_York')).toISOString(), '2026-03-08T13:00:00.000Z');
  assert.equal(new Date(at('2026-03-07', '09:00', 'America/New_York')).toISOString(), '2026-03-07T14:00:00.000Z');
  assert.equal(clock(at('2026-10-04', '09:00', 'Australia/Sydney'), 'Australia/Sydney'), '2026-10-04 09:00');
  assert.equal(R.offsetAt(Date.UTC(2026, 0, 1), 'Australia/Lord_Howe'), 11 * 3600000); assert.equal(R.offsetAt(Date.UTC(2026, 6, 1), 'Australia/Lord_Howe'), 10.5 * 3600000);
  assert.equal(R.isZone('Mars/Base'), false); assert.equal(R.isZone('Asia/Kolkata'), true);
});
test('a midnight that does not exist', () => { assert.equal(clock(R.midnight('2026-03-29', 'Africa/Cairo'), 'Africa/Cairo').slice(0, 10), '2026-03-29'); const w = R.wallOf(R.midnight('2018-11-04', 'America/Sao_Paulo'), 'America/Sao_Paulo'); eq([w.day, w.min], ['2018-11-04', 60]); });
test('every day, every 3 days, every weekday', () => {
  eq(days({ every: 'day' }, '2026-12-30', '2026-12-01', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  eq(days({ every: 'day', step: 3 }, '2026-12-30', '2027-01-01', '2027-01-09'), ['2027-01-02', '2027-01-05', '2027-01-08']);
  eq(days({ every: 'week', days: [1, 2, 3, 4, 5] }, '2027-01-01', '2027-01-01', '2027-01-06'), ['2027-01-01', '2027-01-04', '2027-01-05', '2027-01-06']);
});
test('weeks: several days, every second week, week start', () => {
  eq(days({ every: 'week', step: 2, days: [2, 4] }, '2026-12-29', '2026-12-29', '2027-01-30'), ['2026-12-29', '2026-12-31', '2027-01-12', '2027-01-14', '2027-01-26', '2027-01-28']);
  // RFC 5545: the start of the week matters
  eq(days({ every: 'week', step: 2, days: [2, 0], count: 4, weekStart: 1 }, '1997-08-05', '1997-01-01', '1998-01-01'), ['1997-08-05', '1997-08-10', '1997-08-19', '1997-08-24']);
  eq(days({ every: 'week', step: 2, days: [2, 0], count: 4, weekStart: 0 }, '1997-08-05', '1997-01-01', '1998-01-01'), ['1997-08-05', '1997-08-17', '1997-08-19', '1997-08-31']);
});
test('the 31st: last day of short months, or skipped', () => {
  eq(days({ every: 'month', dates: [31] }, '2026-12-31', '2026-12-01', '2027-06-30'), ['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31', '2027-06-30']);
  eq(days({ every: 'month', dates: [31], short: 'skip' }, '2026-12-31', '2026-12-01', '2027-06-30'), ['2026-12-31', '2027-01-31', '2027-03-31', '2027-05-31']);
  eq(days({ every: 'month', dates: [30] }, '2027-12-30', '2028-01-01', '2028-03-31'), ['2028-01-30', '2028-02-29', '2028-03-30']);
  eq(days({ every: 'month', dates: [-1] }, '2027-01-31', '2027-01-01', '2027-04-30'), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
});
test('last Friday, second Tuesday, fifth Monday, last working day', () => {
  eq(days({ every: 'month', nth: [{ n: -1, day: 5 }] }, '2027-01-29', '2027-01-01', '2027-06-30'), ['2027-01-29', '2027-02-26', '2027-03-26', '2027-04-30', '2027-05-28', '2027-06-25']);
  eq(days({ every: 'month', nth: [{ n: 2, day: 2 }] }, '2027-01-12', '2027-01-01', '2027-03-31'), ['2027-01-12', '2027-02-09', '2027-03-09']);
  eq(days({ every: 'month', nth: [{ n: 5, day: 1 }] }, '2027-03-29', '2027-01-01', '2027-12-31'), ['2027-03-29', '2027-05-31', '2027-08-30', '2027-11-29']);
  eq(days({ every: 'month', days: [1, 2, 3, 4, 5], pos: [-1] }, '2027-01-29', '2027-01-01', '2027-05-31'), ['2027-01-29', '2027-02-26', '2027-03-31', '2027-04-30', '2027-05-31']);
  eq(days({ every: 'month', days: [5], dates: [13], short: 'skip' }, '2026-11-13', '2026-01-01', '2027-12-31'), ['2026-11-13', '2027-08-13']);
});
test('years: 29 February, Thanksgiving, step', () => {
  eq(days({ every: 'year' }, '2028-02-29', '2028-01-01', '2032-12-31'), ['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29']);
  eq(days({ every: 'year', short: 'skip' }, '2028-02-29', '2028-01-01', '2036-12-31'), ['2028-02-29', '2032-02-29', '2036-02-29']);
  eq(days({ every: 'year', months: [11], nth: [{ n: 4, day: 4 }] }, '2026-11-26', '2026-01-01', '2028-12-31'), ['2026-11-26', '2027-11-25', '2028-11-23']);
  eq(days({ every: 'year', step: 2, months: [1, 6] }, '2027-01-15', '2027-01-01', '2029-12-31'), ['2027-01-15', '2027-06-15', '2029-01-15', '2029-06-15']);
  eq(days({ every: 'year', nth: [{ n: 20, day: 1 }] }, '1997-05-19', '1997-01-01', '1999-12-31'), ['1997-05-19', '1998-05-18', '1999-05-17']);
});
test('ends: until, count, far away and fast', () => {
  eq(days({ every: 'week', until: '2027-01-12' }, '2026-12-29', '2026-12-01', '2027-03-01'), ['2026-12-29', '2027-01-05', '2027-01-12']);
  eq(days({ every: 'month', dates: [31], count: 3 }, '2026-12-31', '2026-12-01', '2028-03-01'), ['2026-12-31', '2027-01-31', '2027-02-28']);
  eq(days({ every: 'month', dates: [31], count: 3 }, '2026-12-31', '2027-02-01', '2028-03-01'), ['2027-02-28']);
  eq(days({ every: 'day', count: 1 }, '2026-12-31', '2026-12-01', '2028-03-01'), ['2026-12-31']);
  const t = performance.now(); assert.equal(days({ every: 'day' }, '1990-01-01', '2090-01-01', '2090-01-31').length, 31); assert.ok(performance.now() - t < 50);
  eq(days({ every: 'month', dates: [30], months: [2], short: 'skip' }, '2027-01-30', '2027-01-01', '2090-01-01'), ['2027-01-30']); // never again, and does not hang
});
test('a weekly event keeps its clock time over daylight saving', () => {
  const ev = { id: 'a', start: at('2026-03-23', '09:00'), end: at('2026-03-23', '10:00'), zone: B, repeat: { every: 'week' } };
  const o = R.expand(ev, at('2026-03-01', '00:00'), at('2026-04-10', '00:00'), B); eq(o.map((x) => clock(x.start)), ['2026-03-23 09:00', '2026-03-30 09:00', '2026-04-06 09:00']); eq(o.map((x) => x.end - x.start), [3600000, 3600000, 3600000]);
  assert.equal(o[1].start - o[0].start, 7 * R.DAY - 3600000);
  // seen from New York, where the clocks change three weeks earlier
  eq(o.map((x) => clock(x.start, 'America/New_York')), ['2026-03-23 04:00', '2026-03-30 03:00', '2026-04-06 03:00']);
});
test('events over midnight, also in the nights when the clocks change', () => {
  const ev = { id: 'n', start: at('2026-03-27', '22:00'), end: at('2026-03-28', '06:00'), zone: B, repeat: { every: 'day' } };
  const o = R.expand(ev, at('2026-03-28', '00:00'), at('2026-03-30', '00:00'), B); eq(o.map((x) => [x.day, x.endDay, (x.end - x.start) / 3600000, clock(x.end).slice(11)]), [['2026-03-27', '2026-03-28', 8, '06:00'], ['2026-03-28', '2026-03-29', 7, '06:00'], ['2026-03-29', '2026-03-30', 8, '06:00']]);
  const one = { id: 'm', start: at('2026-12-31', '22:00'), end: at('2027-01-01', '00:00'), zone: B }; eq(R.expand(one, at('2026-12-31', '00:00'), at('2027-01-01', '00:00'), B)[0].endDay, '2026-12-31'); assert.equal(R.expand(one, at('2027-01-01', '00:00'), at('2027-01-02', '00:00'), B).length, 0);
  const gap = { id: 'g', start: at('2026-03-28', '02:00'), end: at('2026-03-28', '03:00'), zone: B, repeat: { every: 'day' } }; const g = R.expand(gap, at('2026-03-29', '00:00'), at('2026-03-30', '00:00'), B); eq(g.map((x) => [clock(x.start), clock(x.end)]), [['2026-03-29 03:00', '2026-03-29 04:00']]);
});
test('all-day events belong to days, not to zones', () => {
  const ev = { id: 'h', allDay: true, day: '2026-12-24', endDay: '2026-12-26', repeat: { every: 'year' } };
  for (const z of [B, 'Pacific/Auckland', 'America/Los_Angeles', 'Pacific/Kiritimati']) { const o = R.expand(ev, R.midnight('2027-12-26', z), R.midnight('2027-12-27', z), z); eq(o.map((x) => [x.on, x.endDay]), [['2027-12-24', '2027-12-26']]); assert.equal(R.expand(ev, R.midnight('2027-12-27', z), R.midnight('2027-12-28', z), z).length, 0); }
});
test('left out days and the next one', () => {
  const ev = { id: 'x', start: at('2026-12-29', '18:00'), end: at('2026-12-29', '19:00'), zone: B, repeat: { every: 'week' }, except: ['2027-01-05'] };
  eq(R.expand(ev, at('2026-12-28', '00:00'), at('2027-01-20', '00:00'), B).map((o) => o.on), ['2026-12-29', '2027-01-12', '2027-01-19']);
  assert.equal(R.nextAfter(ev, at('2026-12-29', '19:00'), B).on, '2027-01-12'); assert.equal(R.nextAfter(ev, at('2026-12-29', '18:30'), B).on, '2026-12-29'); assert.equal(R.lastBefore(ev, at('2027-01-10', '00:00'), B).on, '2026-12-29');
});
test('split and move a series', () => {
  const s = R.splitRule({ every: 'week', days: [2], count: 10 }, '2026-12-29', '2027-01-12'); eq(s, { before: { every: 'week', days: [2], until: '2027-01-11' }, after: { every: 'week', days: [2], count: 8 }, done: 2 });
  eq(R.moveRule({ every: 'week', days: [2, 4] }, '2026-12-29', '2026-12-30').days, [3, 4]); eq(R.moveRule({ every: 'week', days: [2] }, '2026-12-29', '2027-01-01').days, [5]); eq(R.moveRule({ every: 'month', dates: [31] }, '2026-12-31', '2027-01-04').dates, [4]);
  eq(R.moveRule({ every: 'month', nth: [{ n: -1, day: 5 }] }, '2027-01-29', '2027-01-28').nth, [{ n: -1, day: 4 }]);
  assert.equal(R.alignStart({ every: 'week', days: [5] }, '2026-12-29'), '2027-01-01'); assert.equal(R.alignStart({ every: 'month', nth: [{ n: -1, day: 5 }] }, '2026-12-29'), '2027-01-29'); assert.equal(R.alignStart({ every: 'month', dates: [31] }, '2027-02-10'), '2027-02-28');
});
test('reminders: before, over daylight saving, all-day at nine', () => {
  const ev = { id: 'r', start: at('2026-03-28', '09:00'), end: at('2026-03-28', '10:00'), zone: B, repeat: { every: 'day' }, remind: [10, 1440] };
  eq(R.reminders(ev, at('2026-03-28', '00:00'), at('2026-03-30', '00:00'), B).map((r) => [clock(r.at), r.minutes, r.on]), [['2026-03-28 08:50', 10, '2026-03-28'], ['2026-03-28 09:00', 1440, '2026-03-29'], ['2026-03-29 08:50', 10, '2026-03-29'], ['2026-03-29 09:00', 1440, '2026-03-30']]);
  const day = { id: 'd', allDay: true, day: '2026-03-30', endDay: '2026-03-30', zone: B, remind: [-540, 360] }; eq(R.reminders(day, at('2026-03-01', '00:00'), at('2026-04-01', '00:00'), 'UTC').map((r) => clock(r.at)), ['2026-03-29 18:00', '2026-03-30 09:00']);
});
test('in words', () => {
  assert.equal(R.sayRule({ every: 'week', days: [1, 4] }, '2026-12-28'), 'Every week on Monday and Thursday'); assert.equal(R.sayRule({ every: 'week', step: 2, count: 5 }, '2026-12-29'), 'Every 2 weeks on Tuesday, 5 times');
  assert.equal(R.sayRule({ every: 'month', nth: [{ n: -1, day: 5 }], until: '2027-12-31' }, '2027-01-29'), 'Every month on the last Friday, until 31 December 2027'); assert.equal(R.sayRule({ every: 'month', dates: [31] }, '2026-12-31'), 'Every month on the 31st (or the last day)');
  assert.equal(R.sayRule({ every: 'year' }, '2028-02-29'), 'Every year on 29 February'); assert.equal(R.sayRule({ every: 'month', days: [1, 2, 3, 4, 5], pos: [-1] }, '2027-01-29'), 'Every month on the last weekday'); assert.equal(R.sayRule({ every: 'week', days: [5, 1, 3, 2, 4] }), 'Every weekday'); assert.equal(R.ordinal(22), '22nd'); assert.equal(R.ordinal(12), '12th');
});
test('a big calendar is quick', () => {
  const evs = Array.from({ length: 300 }, (_, i) => ({ id: `e${i}`, title: `E${i}`, start: at('2024-01-01', '09:00') + i * 600000, end: at('2024-01-01', '10:00') + i * 600000, zone: i % 2 ? B : 'America/New_York', repeat: { every: 'day' } })); const t = performance.now();
  assert.ok(R.expandAll(evs, at('2026-12-28', '00:00'), at('2027-02-08', '00:00'), B).length >= 300 * 42); const ms = performance.now() - t; assert.ok(ms < 700, `${ms} ms`);
});

// The calendar's server route and its reminders, against a real server.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../server/helper.mjs';
import { momentOf, dayNum, midnight } from '../../shared/repeat.js';
let s, ana, ben; const B = 'Europe/Berlin'; const at = (d, h, m = 0) => momentOf(dayNum(d), h * 60 + m, B);
before(async () => { s = await startServer(); ana = await s.user('ana'); ben = await s.user('ben'); });
after(() => s.stop());
const put = async (who, ...items) => (await who.post('records/calendar.events', { items })).body.items;
const range = async (who, a, b, zone = B) => (await who.get(`calendar/range?from=${midnight(a, B)}&to=${midnight(b, B)}${zone ? `&zone=${encodeURIComponent(zone)}` : ''}`)).body.events;

test('range: repeats, all-day, hidden calendars, only one’s own', async () => {
  await ana.post('records/calendar.calendars', { items: [{ id: 'work', name: 'Work', colour: 'rust' }, { id: 'old', name: 'Old', colour: 'ink', hidden: true }] });
  await put(ana, { id: 'w', title: 'Standup', start: at('2026-12-28', 9), end: at('2026-12-28', 9, 15), zone: B, calendar: 'work', repeat: { every: 'week', days: [1, 3] } }, { id: 'x', title: 'Fair', allDay: true, day: '2026-12-29', endDay: '2026-12-31', calendar: 'work' }, { id: 'h', title: 'Hidden', start: at('2026-12-30', 9), end: at('2026-12-30', 10), calendar: 'old' }, { id: 'odd' }, { id: 'n', title: 'Night', start: at('2026-12-30', 23), end: at('2026-12-31', 2), zone: B, calendar: 'work' });
  for (const zone of [B, null]) { const l = await range(ana, '2026-12-30', '2026-12-31', zone); assert.deepEqual(l.map((e) => [e.id, e.allDay, e.colour]), [['x', true, 'rust'], ['w', false, 'rust'], ['n', false, 'rust']]); assert.equal(l[1].start, at('2026-12-30', 9)); }
  assert.deepEqual((await range(ana, '2026-12-31', '2027-01-01')).map((e) => e.id), ['x', 'n']);
  assert.deepEqual(await range(ben, '2026-12-30', '2026-12-31'), []);
  assert.equal((await ana.get('calendar/range?from=5&to=1')).status, 400); assert.equal((await ana.get('calendar/range')).status, 400); assert.equal((await ana.get('calendar/range?from=0&to=9999999999999')).status, 400); assert.equal((await s.client().get('calendar/range?from=1&to=2')).status, 401);
});
test('reminders are planned, moved and taken away with the event', async () => {
  const soon = Date.now() + 2 * 3600000; await put(ana, { id: 'r', title: 'Dentist', place: 'Main street 4', start: soon, end: soon + 3600000, zone: B, remind: [10, 60] });
  const mine = async (id) => (await ana.get('reminders')).body.reminders.filter((r) => r.key.startsWith(`calendar:${id}:`));
  let l = await mine('r'); assert.deepEqual(l.map((r) => r.at), [soon - 3600000, soon - 600000]); assert.equal(l[0].title, 'Dentist'); assert.match(l[0].body, /Main street 4/); assert.equal(l[0].args.id, 'r');
  await ana.patch('records/calendar.events/r', { start: soon + 86400000, end: soon + 90000000, remind: [0] }); l = await mine('r'); assert.deepEqual(l.map((r) => r.at), [soon + 86400000]);
  await put(ana, { id: 'd', title: 'Pills', start: soon, end: soon + 60000, zone: B, remind: [5], repeat: { every: 'day' } }); l = await mine('d'); assert.ok(l.length >= 38 && l.length <= 41, String(l.length));
  await ana.post('records/calendar.events/remove', { ids: ['r', 'd'] }); assert.equal((await mine('r')).length + (await mine('d')).length, 0); assert.equal((await ben.get('reminders')).body.reminders.length, 0);
});
test('a reminder reaches an open page', async () => {
  const page = await ana.live(); const t = Date.now(); await put(ana, { id: 'q', title: 'Now', start: t + 60900, end: t + 120000, zone: B, remind: [1] });
  const m = await page.wait('notice', (x) => x.notice.title === 'Now', 6000); assert.equal(m.notice.app, 'calendar'); assert.equal(m.notice.args.id, 'q'); page.close();
});

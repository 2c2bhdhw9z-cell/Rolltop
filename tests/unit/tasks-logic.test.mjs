// node --test tests/unit/tasks-logic.test.mjs : ticking off, moving and counting (web/apps/tasks/logic.ts)
import test from 'node:test';
import assert from 'node:assert/strict';
import { Book, complete, reopen, move, groupsFor, statsOf, linesOf, remindAt, find, keyOf } from '../../web/apps/tasks/logic.ts';
const today = '2026-12-29'; const now = new Date(2026, 11, 29, 14, 0); let n = 0; const id = () => `new${++n}`;
const T = (i, o = {}) => ({ id: i, title: i, order: 1000 * (Number(i.replace(/\D/g, '')) || 0), createdAt: 1, updatedAt: 1, ...o }); const book = (...t) => new Book(t, [{ id: 'p', name: 'Garden', sections: [{ id: 's', name: 'Later' }], createdAt: 1, updatedAt: 1 }], today);
const o = { sort: 'own', folded: {}, linger: new Set(), names: { day: (k) => k, sub: () => '', month: (k) => k } }; const put = (b, l, gone = []) => new Book([...b.items.filter((t) => !gone.includes(t.id) && !l.some((x) => x.id === t.id)), ...l], b.plist, today); const ids = (g) => g.rows.map((r) => `${'>'.repeat(r.depth)}${r.t.id}`);

test('a repeating task moves on, leaves a copy, and goes back when the copy is opened', () => {
  const b = book(T('a1', { due: '2026-12-28', repeat: { every: 1, unit: 'week', days: [1] }, remind: 0 }), T('k1', { parent: 'a1', done: true, doneAt: 5 })); const r = complete(b, ['a1'], now, id); const after = put(b, r.puts);
  assert.equal(after.byId.get('a1').due, '2027-01-04'); assert.equal(after.byId.get('k1').done, undefined); const copy = after.items.find((t) => t.repeatOf); assert.equal(copy.due, '2026-12-28'); assert.equal(copy.done, true); assert.equal(copy.repeat, undefined);
  const back = reopen(after, [copy.id]); assert.deepEqual(back.removes, [copy.id]); assert.equal(back.puts[0].due, '2026-12-28');
});
test('the last one of a series is simply done', () => { const r = complete(book(T('a1', { due: today, repeat: { every: 1, unit: 'day', until: today } })), ['a1'], now, id); assert.equal(r.puts.length, 1); assert.equal(r.puts[0].done, true); });
test('steps go along, and opening a step opens its task', () => {
  const b = book(T('a1'), T('a2', { parent: 'a1' }), T('a3', { parent: 'a2' })); const r = complete(b, ['a1'], now, id); assert.equal(r.under, 2); const after = put(b, r.puts); assert.deepEqual(reopen(after, ['a3']).puts.map((t) => t.id).sort(), ['a1', 'a2', 'a3']);
});
test('moving: order, nesting, sections and days', () => {
  let b = book(T('a1', { project: 'p' }), T('a2', { project: 'p' }), T('a3', { project: 'p' })); const g = (k) => groupsFor('p:p', b, o).find((x) => x.key === k);
  b = put(b, move(b, ['a3'], { group: g('top'), before: 'a1', depth: 0 })); assert.deepEqual(ids(g('top')), ['a3', 'a1', 'a2']); b = put(b, move(b, ['a2'], { group: g('top'), before: null, depth: 1 })); assert.deepEqual(ids(g('top')), ['a3', 'a1', '>a2']);
  b = put(b, move(b, ['a1'], { group: g('s:s'), before: null, depth: 0 })); assert.deepEqual(ids(g('s:s')), ['a1', '>a2']); assert.equal(b.byId.get('a2').section, 's');
  b = put(b, move(b, ['a2'], { group: groupsFor('today', b, o)[0], before: null, depth: 0 })); assert.equal(b.byId.get('a2').due, today); assert.equal(b.byId.get('a2').parent, 'a1', 'a date does not take a step out of its task');
  const tight = book(T('a1', { order: 5 }), T('a2', { order: 5 }), T('a3', { order: 5 })); const t2 = put(tight, move(tight, ['a3'], { group: groupsFor('none', tight, o)[0], before: 'a2', depth: 0 })); assert.deepEqual(ids(groupsFor('none', t2, o)[0]), ['a1', 'a3', 'a2']);
});
test('counting', () => {
  const at = (k, h = 10) => +new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8), h); const s = statsOf(book(T('a1', { done: true, doneAt: at(today), due: today }), T('a2', { done: true, doneAt: at('2026-12-28'), due: '2026-12-27' }), T('a3', { done: true, doneAt: at('2026-10-01') }), T('a4', { due: '2026-12-20' })));
  assert.deepEqual([s.total, s.today, s.week, s.month, s.open, s.late, s.run, s.onTime.good, s.onTime.all], [3, 1, 2, 2, 1, 1, 2, 1, 2]); assert.equal(s.days.at(-1).day, today);
});
test('small things', () => {
  assert.deepEqual(linesOf('# List\n- [ ] Bread\n- [x] Old\n2. Milk\n\n* Eggs\n---'), ['Bread', 'Milk', 'Eggs']); assert.equal(remindAt({ title: 'x', due: today, time: '10:00', remind: 30 }), +new Date(2026, 11, 29, 9, 30)); assert.equal(remindAt({ title: 'x', due: today, remind: 0, done: true }), null);
  assert.deepEqual(find(book(T('a1', { title: 'Call Ana', tags: ['work'] }), T('a2', { title: 'Mail', project: 'p' })), 'work ana').map((t) => t.id), ['a1']); assert.equal(keyOf(now), today);
});

// Notices, reminders, ties, daybook, carbon copies, find, the layout.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, sleep, until } from './helper.mjs';
let s, ana, ben;
before(async () => { s = await startServer(); ana = await s.user('ana'); ben = await s.user('ben'); });
after(() => s.stop());

test('notices: kept, pushed, read, muted, replaced by key, removed', async () => {
  const page = await ana.live(); await ana.del('notices');
  const { body } = await ana.post('notices', { title: 'Tea is ready', body: 'Green', app: 'clock', args: { id: 'x' } }); assert.equal(body.notice.title, 'Tea is ready'); assert.deepEqual(body.notice.args, { id: 'x' });
  const m = await page.wait('notice'); assert.equal(m.notice.id, body.notice.id); assert.equal(m.silent, undefined);
  await ana.patch('settings', { 'desk.muted': ['clock'] }); await ana.post('notices', { title: 'Muted', app: 'clock' }); assert.equal((await page.wait('notice', (x) => x.notice.title === 'Muted')).silent, true);
  await ana.post('notices', { title: 'One', key: 'k' }); await ana.post('notices', { title: 'Two', key: 'k' });
  let l = (await ana.get('notices')).body; assert.deepEqual(l.notices.map((n) => n.title), ['Two', 'Muted', 'Tea is ready']); assert.equal(l.unread, 3);
  await ana.post('notices/read', { ids: [body.notice.id] }); assert.ok((await ana.get('notices')).body.notices.find((n) => n.id === body.notice.id).readAt); assert.equal((await ana.get('notices')).body.unread, 2);
  await ana.post('notices/read', { all: true }); assert.equal((await ana.get('notices')).body.unread, 0); assert.ok(page.of('notices').length >= 2);
  assert.equal((await ana.del(`notices/${body.notice.id}`)).status, 200); await ana.del('notices'); assert.equal((await ana.get('notices')).body.notices.length, 0);
  assert.equal((await ana.post('notices', {})).status, 400); assert.equal((await ana.post('notices', { title: 5 })).status, 400); page.close();
});

test('reminders: fire once, same key replaces, can be cancelled, survive a restart', async () => {
  await ana.del('notices'); const page = await ana.live(); const t = Date.now();
  await ana.put('reminders/a%2Fb', { at: t + 60000, title: 'Late' }); await ana.put('reminders/a%2Fb', { at: t + 700, title: 'Soon', app: 'tasks', args: { id: '7' } }); await ana.put('reminders/no', { at: t + 700, title: 'Never' }); assert.equal((await ana.del('reminders/no')).body.removed, true);
  assert.deepEqual((await ana.get('reminders')).body.reminders.map((r) => [r.key, r.title]), [['a/b', 'Soon']]);
  const m = await page.wait('notice'); assert.equal(m.notice.title, 'Soon'); assert.deepEqual(m.notice.args, { id: '7' }); assert.ok(Date.now() - t >= 690, 'not early');
  assert.equal((await ana.get('reminders')).body.reminders.length, 0); page.close();
  await ana.put('reminders/r', { at: Date.now() + 500, title: 'Missed' }); await s.end('SIGKILL'); await sleep(700); await s.start();
  await until(async () => (await ana.get('notices')).body.notices.length === 2, 4000, 'the missed reminder'); await sleep(600);
  const l = (await ana.get('notices')).body.notices; assert.deepEqual(l.map((n) => n.title), ['Missed', 'Soon']); assert.equal(l[0].body, '', 'a few seconds late is not worth a word');
  await ana.put('reminders/old', { at: Date.now() - 3600000, title: 'Old', body: 'Water the plants' }); await until(async () => (await ana.get('notices')).body.notices[0].body.includes('while you were away'), 3000, 'the late mark');
  assert.equal((await ana.put('reminders/x', { at: 'soon', title: 'x' })).status, 400);
});

test('ties: one per pair, current names, gone while in the Trash', async () => {
  const f = await ana.file('Plan.md', 'plan'); const g = await ana.file('Budget.csv', '1,2'); const page = await ana.live(); const ref = (n) => ({ type: 'file', id: n.id, title: n.name, app: 'files', args: { fileId: n.id } });
  const task = { type: 'task', id: 't1', title: 'Call', app: 'tasks', args: { id: 't1' } };
  const a = (await ana.post('ties', { a: ref(f), b: task })).body.tie; const b = (await ana.post('ties', { a: task, b: ref(f) })).body.tie; assert.equal(a.id, b.id); assert.equal(a.other.title, 'Call'); assert.equal(b.other.title, 'Plan.md');
  await ana.post('ties', { a: ref(f), b: ref(g) }); assert.equal((await ana.post('ties', { a: ref(f), b: ref(f) })).status, 400);
  const list = async (type, id) => (await ana.get(`ties?type=${type}&id=${id}`)).body.ties.map((t) => t.other.title).sort();
  assert.deepEqual(await list('file', f.id), ['Budget.csv', 'Call']); await ana.patch(`files/item/${f.id}`, { name: 'Better plan.md' }); assert.deepEqual(await list('task', 't1'), ['Better plan.md']);
  await ana.post(`files/item/${f.id}/trash`); assert.deepEqual(await list('task', 't1'), []); assert.equal((await ana.get('ties/all')).body.ties.length, 0); await ana.post(`files/item/${f.id}/restore`); assert.deepEqual(await list('task', 't1'), ['Better plan.md']); assert.equal((await ana.get('ties/all')).body.ties.length, 2);
  assert.ok(page.of('ties').length >= 4); await ana.del(`files/item/${g.id}`); assert.deepEqual(await list('file', f.id), ['Call']);
  // a record: its present title, hidden while deleted, back after undo
  await ana.post('records/tasks.items', { item: { id: 't1', title: 'Call Mum' } }); assert.deepEqual(await list('file', f.id), ['Call Mum']); await ana.post('records/tasks.items/remove', { ids: ['t1'] }); assert.deepEqual(await list('file', f.id), []); await ana.post('records/tasks.items', { item: { id: 't1', title: 'Call Mum' } }); assert.deepEqual(await list('file', f.id), ['Call Mum']);
  assert.equal((await ana.del(`ties/${a.id}`)).status, 200); assert.equal((await ana.del(`ties/${a.id}`)).status, 404); page.close();
});

test('daybook: small steps become one line, apps can write, pause, days', async () => {
  await ana.del(`daybook?from=0&to=${Date.now() + 1e6}`); const f = await ana.file('Diary.md', 'a'); for (const t of ['ab', 'abc', 'abcd']) await ana.write(f.id, t);
  let e = (await ana.get('daybook')).body.entries; assert.equal(e.length, 1); assert.equal(e[0].verb, 'created'); assert.equal(e[0].count, 4); assert.equal(e[0].file.name, 'Diary.md');
  await ana.patch(`files/item/${f.id}`, { name: 'Journal.md' }); await ana.patch(`files/item/${f.id}`, { starred: true });
  for (let i = 0; i < 2; i++) await ana.post('daybook', { app: 'tasks', verb: 'finished', title: 'Call Mum', args: { id: 't1' } }); await ana.post('daybook', { app: 'tasks', verb: 'finished', title: 'Shop' });
  e = (await ana.get('daybook')).body.entries; assert.deepEqual(e.map((x) => [x.verb, x.title, x.count]), [['finished', 'Shop', 1], ['finished', 'Call Mum', 2], ['renamed', 'Journal.md', 1], ['created', 'Diary.md', 4]]);
  assert.equal((await ana.get(`daybook?from=${Date.now() + 1000}&to=${Date.now() + 2000}`)).body.entries.length, 0);
  const d = (await ana.get(`daybook/days?tz=${new Date().getTimezoneOffset()}`)).body.days; assert.equal(d[0].count, 4); const x = new Date(); assert.equal(d[0].day, `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`); assert.equal((await ana.get('daybook/days?tz=Pacific/Auckland')).status, 200); assert.equal((await ana.get('daybook/days?tz=Nowhere')).status, 400);
  await ana.patch('settings', { 'daybook.paused': true }); await ana.write(f.id, 'zzz'); assert.equal((await ana.post('daybook', { app: 'tasks', verb: 'x', title: 'y' })).body.paused, true); assert.equal((await ana.get('daybook')).body.entries.length, 4); await ana.patch('settings', { 'daybook.paused': null });
  assert.equal((await ana.del(`daybook/${e[0].id}`)).status, 200); assert.equal((await ana.get('daybook')).body.entries.length, 3);
});

test('carbon: newest first, no doubles, 100 kept plus pinned', async () => {
  const page = await ana.live(); const a = (await ana.post('carbon', { text: 'one', app: 'notes' })).body.item; await ana.post('carbon', { text: 'two' }); const b = (await ana.post('carbon', { text: 'one' })).body.item; assert.equal(a.id, b.id);
  assert.deepEqual((await ana.get('carbon')).body.items.map((i) => i.text), ['one', 'two']); await ana.patch(`carbon/${a.id}`, { pinned: true, label: 'Address' });
  for (let i = 0; i < 105; i++) await ana.post('carbon', { text: `n${i}` }); let l = (await ana.get('carbon')).body.items; assert.equal(l.length, 101); assert.equal(l.at(-1).label, 'Address');
  assert.equal((await ana.post('carbon', { text: 'x'.repeat(200 * 1024 + 1) })).status, 413); assert.equal((await ana.post('carbon', { text: '' })).status, 400); assert.equal((await ana.post('carbon', { text: 'y'.repeat(150000) })).status, 200); l = (await ana.get('carbon?short')).body.items; assert.equal(l[0].cut, true); assert.equal((await ana.get(`carbon/${l[0].id}`)).body.item.text.length, 150000);
  await ana.del('carbon'); assert.deepEqual((await ana.get('carbon')).body.items.map((i) => i.text), ['one']); assert.ok(page.of('carbon').length > 100); page.close();
});

test('the layout: saved, last writer wins, 1 MB', async () => {
  assert.equal((await ana.get('desk')).body.state, null); assert.equal((await ana.put('desk', { state: { drawers: [1] } })).body.rev, 1); assert.equal((await ana.put('desk', { state: { drawers: [2] } })).body.rev, 2); assert.deepEqual((await ana.get('desk')).body.state, { drawers: [2] });
  assert.equal((await ana.put('desk', { state: { x: 'x'.repeat(1024 * 1024) } })).status, 413); assert.equal((await ana.put('desk', {})).status, 400); assert.equal((await ben.get('desk')).body.state, null);
});

test('find: accents, all words, best titles first, odd data, 5000 records', async () => {
  const find = async (q, u = ana) => Object.fromEntries((await u.get(`search?q=${encodeURIComponent(q)}`)).body.groups.map((g) => [g.type, g.items]));
  await ana.file('Café Zürich.md', 'Kuchen und Äpfel'); await ana.file('MyHoliday.md', 'nothing'); await ana.file('other.md', 'the cafe was closed'); await ana.post('files/folder', { parentId: 'root', name: 'Cafes' });
  let r = await find('cafe'); assert.deepEqual(r.file.map((x) => x.title), ['Cafes', 'Café Zürich.md', 'other.md']); assert.equal((await find('ZURICH café')).file[0].title, 'Café Zürich.md'); assert.equal((await find('äpfel zurich')).file.length, 1); assert.equal((await find('holiday')).file[0].title, 'MyHoliday.md'); assert.equal((await find('cafe nowhere')).file, undefined);
  await ana.post('records/tasks.items', { items: [{ id: 'q1', title: 'Buy crème brûlée', notes: 'for Zoë' }, { id: 'q2', title: null, notes: 7 }, { id: 'q3' }, { id: 'q4', title: ['odd'], tags: { a: 1 } }] });
  r = await find('creme zoe'); assert.equal(r.task[0].title, 'Buy crème brûlée'); assert.deepEqual(r.task[0].args, { id: 'q1' }); assert.equal(r.task[0].app, 'tasks');
  await ana.post('records/calendar.events', { items: [{ title: 'Dentist', date: '2027-01-05', place: 'Main Street' }, { title: 'Main thing' }] }); assert.deepEqual((await find('main')).event.map((x) => x.title), ['Main thing', 'Dentist']);
  for (let k = 0; k < 2; k++) await ana.post('records/people.contacts', { items: Array.from({ length: 2500 }, (_, i) => ({ id: `p${k}-${i}`, name: `Person ${k} ${i}`, emails: [{ value: `p${i}@example.org` }], notes: 'met at the harbour fair, likes long walks and short letters' })) });
  const t = Date.now(); assert.equal((await find('harbour walks')).person.length, 8); const ms = Date.now() - t; assert.ok(ms < 1000, `${ms} ms`); console.log(`# find over 5000 records: ${ms} ms`);
  for (const odd of ['"', '*', "' OR 1=1", 'a AND', '((', '%', '\u0000', '日本']) assert.equal((await ana.get(`search?q=${encodeURIComponent(odd)}`)).status, 200, odd);
  assert.deepEqual(await find('cafe', ben), {}); assert.deepEqual(await find('harbour', ben), {});
});

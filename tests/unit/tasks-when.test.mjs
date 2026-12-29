// node --test tests/unit/tasks-when.test.mjs : the quick line and repeats (web/sdk/when.ts)
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuick, nextRepeat, describeRepeat, firstRepeat } from '../../web/sdk/when.ts';

const now = new Date(2026, 11, 29, 14, 20); // Tuesday 29 December 2026, 14:20
const q = (text, o) => { const r = parseQuick(text, now, o); const { spans, tags, ...rest } = r; return { ...rest, ...(tags.length ? { tags } : {}) }; };
const is = (text, want, o) => assert.deepEqual(q(text, o), want, text);

test('the line from the brief', () => {
  const r = parseQuick('Pay rent tomorrow 9am !high #home every month', now);
  assert.equal(r.title, 'Pay rent'); assert.equal(r.due, '2026-12-30'); assert.equal(r.time, '09:00'); assert.equal(r.priority, 3); assert.deepEqual(r.tags, ['home']);
  assert.deepEqual(r.repeat, { every: 1, unit: 'month', monthDay: 30 });
  assert.deepEqual(r.spans.map((s) => ['Pay rent tomorrow 9am !high #home every month'.slice(s.from, s.to), s.kind]), [['tomorrow', 'date'], ['9am', 'time'], ['!high', 'priority'], ['#home', 'tag'], ['every month', 'repeat']]);
});
test('days', () => {
  is('Call Ana today', { title: 'Call Ana', due: '2026-12-29' });
  is('Call Ana friday', { title: 'Call Ana', due: '2027-01-01' });
  is('Call Ana on Tuesday', { title: 'Call Ana', due: '2027-01-05' });
  is('Call Ana next friday', { title: 'Call Ana', due: '2027-01-08' });
  is('Call Ana next monday', { title: 'Call Ana', due: '2027-01-04' });
  is('Plan next week', { title: 'Plan', due: '2027-01-04' });
  is('Taxes by 31 may', { title: 'Taxes', due: '2027-05-31' });
  is('Taxes due May 31st, 2028', { title: 'Taxes', due: '2028-05-31' });
  is('Party 2027-02-03', { title: 'Party', due: '2027-02-03' });
  is('Party 3.2.', { title: 'Party', due: '2027-02-03' });
  is('Party 3.2.2027', { title: 'Party', due: '2027-02-03' });
  is('Party 3/2', { title: 'Party', due: '2027-02-03' });
  is('Party 3/2', { title: 'Party', due: '2027-03-02' }, { monthFirst: true });
  is('Party on the 15th', { title: 'Party', due: '2027-01-15' });
  is('Party in 3 days', { title: 'Party', due: '2027-01-01' });
  is('Party in two weeks', { title: 'Party', due: '2027-01-12' });
  is('Party in 2 months', { title: 'Party', due: '2027-02-28' });
  is('Party this weekend', { title: 'Party', due: '2027-01-02' });
  is('Party day after tomorrow', { title: 'Party', due: '2026-12-31' });
  is('Send report end of month', { title: 'Send report', due: '2026-12-31' });
  is('Leap 29 feb', { title: 'Leap', due: '2028-02-29' });
  is('Prepare monday meeting tomorrow', { title: 'Prepare monday meeting', due: '2026-12-30' });
  is('Tomorrow call mum', { title: 'Call mum', due: '2026-12-30' });
});
test('times', () => {
  is('Call 3pm', { title: 'Call', due: '2026-12-29', time: '15:00' });
  is('Call 9am', { title: 'Call', due: '2026-12-30', time: '09:00' });
  is('Call at 9', { title: 'Call', due: '2026-12-29', time: '21:00' });
  is('Call tomorrow at 9', { title: 'Call', due: '2026-12-30', time: '09:00' });
  is('Call tomorrow at 4', { title: 'Call', due: '2026-12-30', time: '16:00' });
  is('Call 18:45', { title: 'Call', due: '2026-12-29', time: '18:45' });
  is('Call tonight', { title: 'Call', due: '2026-12-29', time: '20:00' });
  is('Call tonight at 9', { title: 'Call', due: '2026-12-29', time: '21:00' });
  is('Call tomorrow morning', { title: 'Call', due: '2026-12-30', time: '09:00' });
  is('Call friday evening at 8', { title: 'Call', due: '2027-01-01', time: '20:00' });
  is('Call in 2 hours', { title: 'Call', due: '2026-12-29', time: '16:20' });
  is('Call in 45 min', { title: 'Call', due: '2026-12-29', time: '15:05' });
  is('Lunch at noon tomorrow', { title: 'Lunch', due: '2026-12-30', time: '12:00' });
  is('Meet at 5 with Tom tomorrow', { title: 'Meet with Tom', due: '2026-12-30', time: '17:00' });
  is('Meet at 5 Oak Street tomorrow', { title: 'Meet at 5 Oak Street', due: '2026-12-30' });
  is('Call this morning', { title: 'Call', due: '2026-12-29' });
  assert.equal(parseQuick('Late 23:50 in 30 min', new Date(2026, 11, 31, 23, 50)).due, '2027-01-01');
});
test('repeats', () => {
  is('Water plants every 3 days', { title: 'Water plants', due: '2026-12-29', repeat: { every: 3, unit: 'day' } });
  is('Water plants every 3 days after done', { title: 'Water plants', due: '2026-12-29', repeat: { every: 3, unit: 'day', fromDone: true } });
  is('Gym every mon, wed and fri at 18:00', { title: 'Gym', due: '2026-12-30', time: '18:00', repeat: { every: 1, unit: 'week', days: [1, 3, 5] } });
  is('Standup every weekday 9:30', { title: 'Standup', due: '2026-12-30', time: '09:30', repeat: { every: 1, unit: 'week', days: [1, 2, 3, 4, 5] } });
  is('Bins every other thursday', { title: 'Bins', due: '2026-12-31', repeat: { every: 2, unit: 'week', days: [4] } });
  is('Review every last friday', { title: 'Review', due: '2027-01-29', repeat: { every: 1, unit: 'month', nth: { n: -1, day: 5 } } });
  is('Review the first monday of every month', { title: 'Review', due: '2027-01-04', repeat: { every: 1, unit: 'month', nth: { n: 1, day: 1 } } });
  is('Invoice every 15th', { title: 'Invoice', due: '2027-01-15', repeat: { every: 1, unit: 'month', monthDay: 15 } });
  is('Invoice every month on the 1st', { title: 'Invoice', due: '2027-01-01', repeat: { every: 1, unit: 'month', monthDay: 1 } });
  is('Birthday Ana every 3 march', { title: 'Birthday Ana', due: '2027-03-03', repeat: { every: 1, unit: 'year', month: 3, monthDay: 3 } });
  is('Stretch every morning', { title: 'Stretch', due: '2026-12-30', time: '09:00', repeat: { every: 1, unit: 'day' } });
  is('Stretch daily', { title: 'Stretch', due: '2026-12-29', repeat: { every: 1, unit: 'day' } });
  is('Write weekly report friday', { title: 'Write weekly report', due: '2027-01-01' });
  is('Piano every tuesday until 1 june', { title: 'Piano', due: '2026-12-29', repeat: { every: 1, unit: 'week', days: [2], until: '2027-06-01' } });
  is('Yoga on tuesdays', { title: 'Yoga', due: '2026-12-29', repeat: { every: 1, unit: 'week', days: [2] } });
});
test('priority, tags and project', () => {
  is('Milk !!', { title: 'Milk', priority: 2 }); is('Milk p1', { title: 'Milk', priority: 3 }); is('Milk !low', { title: 'Milk', priority: 1 }); is('Buy milk!', { title: 'Buy milk!' });
  is('Milk #shop #food #shop', { title: 'Milk', tags: ['shop', 'food'] }); is('Fix bug #12', { title: 'Fix bug #12' });
  is('Sweep +Garden tomorrow', { title: 'Sweep', project: 'Garden', due: '2026-12-30' }); is('Sweep +spring cleaning tomorrow', { title: 'Sweep', project: 'Spring cleaning', due: '2026-12-30' }, { projects: ['Spring', 'Spring cleaning'] });
  is('Sweep +"New house" now', { title: 'Sweep now', project: 'New house' }); is('Learn C++ basics', { title: 'Learn C++ basics' });
});
test('words that only look like dates stay in the title', () => {
  for (const t of ['Buy sun cream', 'Read chapter 5', 'We sat there', 'Watch "Tomorrow Never Dies"', 'Weekly review', 'Order 12 eggs', 'Version 1.2.3', 'Ask may be later', 'Mark the second box', 'See https://a.b/today', 'Mail ana@friday.com', 'Good evening song', 'Raise price at 5 %']) is(t, { title: t });
  is('Watch "Tomorrow Never Dies" tomorrow', { title: 'Watch "Tomorrow Never Dies"', due: '2026-12-30' });
  is('Buy sun cream sun', { title: 'Buy sun cream', due: '2027-01-03' });
  is('Plan friday party', { title: 'Plan friday party' }, { plain: ['friday'] });
  is('tomorrow', { title: '', due: '2026-12-30' }); is('', { title: '' });
});
test('lengths, for the calendar', () => {
  is('Lunch with Ana tomorrow 12-1pm', { title: 'Lunch with Ana', due: '2026-12-30', time: '12:00', endTime: '13:00' }, { lengths: true });
  is('Workshop friday from 9 to 11', { title: 'Workshop', due: '2027-01-01', time: '09:00', endTime: '11:00' }, { lengths: true });
  is('Dentist tomorrow 14:00 for 45 min', { title: 'Dentist', due: '2026-12-30', time: '14:00', minutes: 45 }, { lengths: true });
});
test('next repeat', () => {
  const m = { every: 1, unit: 'month', monthDay: 31 }; let d = '2027-01-31'; const got = []; for (let i = 0; i < 4; i++) got.push((d = nextRepeat(m, d)));
  assert.deepEqual(got, ['2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
  assert.equal(nextRepeat({ every: 1, unit: 'week', days: [1, 3, 5] }, '2027-01-01'), '2027-01-04');
  assert.equal(nextRepeat({ every: 2, unit: 'week', days: [1, 4] }, '2027-01-04'), '2027-01-07'); assert.equal(nextRepeat({ every: 2, unit: 'week', days: [1, 4] }, '2027-01-07'), '2027-01-18');
  assert.equal(nextRepeat({ every: 1, unit: 'week', days: [0] }, '2027-01-03'), '2027-01-10');
  assert.equal(nextRepeat({ every: 1, unit: 'year', month: 2, monthDay: 29 }, '2028-02-29'), '2029-02-28'); assert.equal(nextRepeat({ every: 1, unit: 'year', month: 2, monthDay: 29 }, '2031-02-28'), '2032-02-29');
  assert.equal(nextRepeat({ every: 1, unit: 'month', nth: { n: -1, day: 5 } }, '2027-01-29'), '2027-02-26');
  assert.equal(nextRepeat({ every: 3, unit: 'day' }, '2027-01-01', '2027-01-09'), '2027-01-10'); assert.equal(nextRepeat({ every: 3, unit: 'day' }, '2027-01-01', '2027-01-10'), '2027-01-13');
  assert.equal(nextRepeat({ every: 1, unit: 'week', days: [1] }, '2026-12-07', '2026-12-29'), '2027-01-04');
  assert.equal(nextRepeat({ every: 1, unit: 'day', until: '2027-01-02' }, '2027-01-02'), null);
  assert.equal(nextRepeat({ every: 1, unit: 'day' }, '2027-03-27'), '2027-03-28'); assert.equal(nextRepeat({ every: 1, unit: 'day' }, '2027-03-28'), '2027-03-29');
  assert.equal(firstRepeat({ every: 1, unit: 'week', days: [2] }, '2026-12-29'), '2026-12-29');
});
test('repeats in words', () => {
  assert.equal(describeRepeat({ every: 1, unit: 'week', days: [1, 2, 3, 4, 5] }), 'Every weekday'); assert.equal(describeRepeat({ every: 2, unit: 'week', days: [4] }), 'Every 2 weeks on Thursday');
  assert.equal(describeRepeat({ every: 1, unit: 'month', monthDay: 22 }), 'Every month on the 22nd'); assert.equal(describeRepeat({ every: 1, unit: 'month', nth: { n: -1, day: 5 } }), 'Every month on the last Friday');
});

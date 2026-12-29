// The calendar on the server: what is planned in a range (for the desk), and reminders that are always one step ahead.
import { q, now, tx, json } from '../db.js';
import { fail } from '../http.js';
import { setting } from '../lib.js';
import { live } from '../live.js';
import { listRecords, onRecord } from './records.js';
import { remind } from './notices.js';
import { expandAll, reminders, isZone, wallOf, dayKeyOf, DAY } from '../../shared/repeat.js';

const EVENTS = 'calendar.events'; const AHEAD = 40 * DAY; const FROM_NOW = 6 * 3600000;
const zoneOf = (userId) => { const z = setting(userId, 'calendar.zone'); return isZone(z) ? z : null; };
/** Without a zone: `from` is somebody's midnight, which tells how far their clock is from UTC. */
const guess = (from) => { const h = Math.round((((from % DAY) + DAY) % DAY) / 3600000); const ahead = h > 11 ? 24 - h : -h; return ahead === 0 ? 'UTC' : `Etc/GMT${ahead > 0 ? '-' : '+'}${Math.abs(ahead)}`; };

const time = (ms, zone) => { const w = wallOf(ms, zone); return `${String(Math.floor(w.min / 60)).padStart(2, '0')}:${String(Math.floor(w.min % 60)).padStart(2, '0')}`; };
const dayName = (n) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(n * DAY);
const like = (id) => `calendar:${id.replace(/[\\%_]/g, '\\$&')}:%`;
/** Writes down the reminders of one event for the coming weeks, in place of the earlier ones. */
function plan(userId, id, ev, zone) {
  const t = now(); let list = [];
  if (ev && Array.isArray(ev.remind) && ev.remind.length) try { list = reminders(ev, t + 1, t + AHEAD, zone).slice(0, 60); } catch (e) { console.error('calendar reminder', e); }
  const had = q('SELECT COUNT(*) c FROM reminders WHERE user_id = ? AND key LIKE ? ESCAPE ?').get(userId, like(id), '\\').c; if (!had && !list.length) return false;
  tx(() => {
    q('DELETE FROM reminders WHERE user_id = ? AND key LIKE ? ESCAPE ?').run(userId, like(id), '\\');
    for (const r of list) {
      const a = wallOf(r.at, zone).n; const d = r.allDay ? Math.round(Date.parse(`${r.day}T00:00:00Z`) / DAY) : wallOf(r.start, zone).n; const when = d === a ? (r.allDay ? 'Today' : '') : d === a + 1 ? 'Tomorrow' : dayName(d);
      const body = [[when, r.allDay ? (when === 'Today' ? 'all day' : '') : time(r.start, zone)].filter(Boolean).join(', '), typeof ev.place === 'string' ? ev.place.trim().split('\n')[0] : ''].filter(Boolean).join(', ');
      remind(userId, `calendar:${id}:${r.on}:${r.minutes}`, { at: r.at, title: String(ev.title || 'Event').slice(0, 200), body: `${body.charAt(0).toUpperCase()}${body.slice(1)}`.slice(0, 500), app: 'calendar', args: { id, day: r.allDay ? r.day : dayKeyOf(wallOf(r.start, zone).n), on: r.on } });
    }
  });
  return true;
}
/** Repeating events are planned some weeks ahead, so everything is looked at again a few times a day. */
function planAll() {
  const zones = new Map();
  for (const r of q("SELECT user_id, id, data FROM records WHERE collection = ? AND data LIKE '%\"remind\":[%'").all(EVENTS)) {
    const ev = json(r.data, null); if (!ev?.remind?.length) continue; if (!zones.has(r.user_id)) zones.set(r.user_id, zoneOf(r.user_id) || 'UTC');
    try { plan(r.user_id, r.id, { ...ev, id: r.id }, zones.get(r.user_id)); } catch (e) { console.error('calendar', e); }
  }
}

export default function calendar(app) {
  app.get('/api/calendar/range', (ctx) => {
    const from = Number(ctx.query.get('from')); const to = Number(ctx.query.get('to'));
    if (!ctx.query.get('from') || !ctx.query.get('to') || !Number.isFinite(from) || !Number.isFinite(to) || Math.abs(from) > 8e15 || Math.abs(to) > 8e15 || to <= from) fail(400, 'invalid', 'Say from when to when.');
    if (to - from > 800 * DAY) fail(400, 'too_long', 'Ask for at most two years at once.');
    const me = ctx.user.id; const asked = ctx.query.get('zone'); const zone = isZone(asked) ? asked : zoneOf(me) || guess(from);
    const calendars = new Map(listRecords(me, 'calendar.calendars').map((c) => [c.id, c]));
    const events = listRecords(me, EVENTS).filter((e) => !calendars.get(e.calendar)?.hidden);
    return { zone, events: expandAll(events, from, to, zone).slice(0, 5000).map(({ event: e, on, start, end, allDay, day, endDay }) => ({ id: e.id, title: String(e.title || 'Untitled'), start, end, allDay, day, endDay, on, place: typeof e.place === 'string' ? e.place : '', colour: e.colour || calendars.get(e.calendar)?.colour || 'sky' })) };
  });
  onRecord(({ userId, collection, record, id }) => {
    if (collection !== EVENTS) return;
    if (plan(userId, id, record, zoneOf(userId) || (isZone(record?.zone) ? record.zone : 'UTC'))) live.send(userId, { type: 'reminders' });
  });
  setTimeout(planAll, 1500).unref(); setInterval(planAll, FROM_NOW).unref();
}

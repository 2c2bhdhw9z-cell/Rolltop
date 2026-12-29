// The daybook: what this person worked on, day by day. Small steps on the same thing become one line.
import { db, q, uid, now, tx, json } from '../db.js';
import { fail, notFound } from '../http.js';
import { live } from '../live.js';
import { onFile } from '../files.js';
import { setting, text, appId, argsJson } from '../lib.js';

db.exec(`
CREATE TABLE IF NOT EXISTS daybook (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, app TEXT, verb TEXT NOT NULL, grp TEXT NOT NULL,
  title TEXT NOT NULL, args TEXT, key TEXT NOT NULL, file_id TEXT, count INTEGER NOT NULL DEFAULT 1, started_at INTEGER NOT NULL, ended_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS daybook_key ON daybook(user_id, key, grp, ended_at);
CREATE INDEX IF NOT EXISTS daybook_time ON daybook(user_id, started_at);
`);
const GAP = 30 * 60 * 1000;
const waiting = new Map();
/** Typing makes a stream of small changes: open daybooks hear about it at most every two seconds. */
function tell(userId) { if (waiting.has(userId)) return; waiting.set(userId, setTimeout(() => { waiting.delete(userId); live.send(userId, { type: 'daybook' }); }, waiting.size > 500 ? 5000 : 2000).unref()); }

/** Write a line, or add to the line of the last half hour. */
export function log(userId, { app, verb, group, title, args, key, fileId }) {
  if (setting(userId, 'daybook.paused', false)) return null;
  const t = now(); const last = q('SELECT * FROM daybook WHERE user_id = ? AND key = ? AND grp = ? AND ended_at > ? ORDER BY ended_at DESC LIMIT 1').get(userId, key, group, t - GAP);
  let id = last?.id;
  if (last) q('UPDATE daybook SET count = count + 1, ended_at = ?, title = ?, args = ?, verb = ? WHERE id = ?').run(t, title, args, last.verb === 'created' && verb === 'changed' ? 'created' : verb, id);
  else { id = uid(); q('INSERT INTO daybook (id, user_id, app, verb, grp, title, args, key, file_id, started_at, ended_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(id, userId, app, verb, group, title, args, key, fileId || null, t, t); }
  tell(userId); return q('SELECT * FROM daybook WHERE id = ?').get(id);
}
const GROUP = { created: 'edit', changed: 'edit', renamed: 'move', moved: 'move', trashed: 'bin', restored: 'bin', destroyed: 'bin' };

export default function daybook(app) {
  const me = (ctx) => ctx.user.id;
  const view = (r) => {
    const e = { id: r.id, app: r.app, verb: r.verb, title: r.title, args: json(r.args, null), count: r.count, startedAt: r.started_at, endedAt: r.ended_at };
    if (r.file_id) { const n = q('SELECT name, kind, mime, trashed_at FROM nodes WHERE id = ? AND user_id = ?').get(r.file_id, r.user_id); e.file = { id: r.file_id, name: n?.name ?? r.title, kind: n?.kind, mime: n?.mime, trashed: !!n?.trashed_at, gone: !n }; }
    return e;
  };
  const time = (ctx, k, d) => { const v = ctx.query.get(k); if (v === null || v === '') return d; const n = Number(v); if (!Number.isFinite(n)) fail(400, 'invalid', 'That time is not valid.'); return n; };
  onFile(({ userId, verb, node }) => {
    const group = GROUP[verb]; if (!group || node.name.startsWith('.')) return;
    if (node.kind === 'folder' && verb === 'created') return; // apps make their own folders; only real work is written down
    log(userId, { app: 'files', verb, group, title: node.name, args: JSON.stringify(node.kind === 'folder' ? { folderId: node.id } : { fileId: node.id }), key: `file:${node.id}`, fileId: node.id });
  });
  app.get('/api/daybook', (ctx) => {
    const from = time(ctx, 'from', 0); const to = time(ctx, 'to', now() + 1);
    return { entries: q('SELECT * FROM daybook WHERE user_id = ? AND started_at < ? AND ended_at >= ? ORDER BY ended_at DESC, rowid DESC LIMIT 2000').all(me(ctx), to, from).map(view) };
  });
  // tz: minutes as in new Date().getTimezoneOffset() (Berlin in winter: -60), or a zone name such as Europe/Berlin, which also gets summer time right.
  app.get('/api/daybook/days', (ctx) => {
    const tz = ctx.query.get('tz') || '0'; let dayOf;
    if (/^-?\d{1,4}$/.test(tz)) dayOf = (t) => new Date(t - Number(tz) * 60000).toISOString().slice(0, 10);
    else { let f; try { f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }); } catch { fail(400, 'invalid', 'That time zone is not known.'); } dayOf = (t) => f.format(t); }
    const days = new Map(); const add = (d, r) => { const x = days.get(d) || { day: d, count: 0, steps: 0 }; x.count++; x.steps += r.count; days.set(d, x); };
    for (const r of q('SELECT started_at, ended_at, count FROM daybook WHERE user_id = ? ORDER BY started_at DESC LIMIT 50000').all(me(ctx))) { const a = dayOf(r.started_at); const b = dayOf(r.ended_at); add(a, r); if (b !== a) add(b, r); }
    return { days: [...days.values()].sort((a, b) => (a.day < b.day ? 1 : -1)) };
  });
  app.post('/api/daybook', async (ctx) => {
    const b = await ctx.json(); const a = appId(b.app); if (!a) fail(400, 'invalid', 'Say which app this is about.');
    const title = text(b.title, 300, 'The title', { need: true }); const verb = text(b.verb, 60, 'The verb', { need: true }); const args = argsJson(b.args);
    const r = log(me(ctx), { app: a, verb, group: `v:${verb}`, title, args, key: `${a}:${text(b.key, 200) || title}` });
    return r ? { entry: view(r) } : { entry: null, paused: true };
  });
  app.del('/api/daybook/:id', (ctx) => { if (!q('DELETE FROM daybook WHERE id = ? AND user_id = ?').run(ctx.params.id, me(ctx)).changes) notFound('That line'); live.send(me(ctx), { type: 'daybook' }, ctx.client); return { ok: true }; });
  // Tear out a stretch of the book: both ends are needed, so that nobody clears everything by accident.
  app.del('/api/daybook', (ctx) => {
    if (!ctx.query.has('from') || !ctx.query.has('to')) fail(400, 'invalid', 'Say from when to when.');
    const n = q('DELETE FROM daybook WHERE user_id = ? AND started_at >= ? AND started_at < ?').run(me(ctx), time(ctx, 'from', 0), time(ctx, 'to', 0)).changes; live.send(me(ctx), { type: 'daybook' }, ctx.client); return { removed: n };
  });
}

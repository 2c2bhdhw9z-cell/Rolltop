// The bell: notices kept on the server, and reminders that fire even when no page is open.
import { db, q, uid, now, tx, json } from '../db.js';
import { fail, notFound } from '../http.js';
import { live } from '../live.js';
import { setting, text, appId, argsJson, idList } from '../lib.js';

db.exec(`
CREATE TABLE IF NOT EXISTS notices (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
  app TEXT, args TEXT, key TEXT, created_at INTEGER NOT NULL, read_at INTEGER);
CREATE INDEX IF NOT EXISTS notices_user ON notices(user_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS notices_key ON notices(user_id, key) WHERE key IS NOT NULL;
CREATE TABLE IF NOT EXISTS reminders (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, key TEXT NOT NULL, at INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
  app TEXT, args TEXT, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, key));
CREATE INDEX IF NOT EXISTS reminders_at ON reminders(at);
`);
const KEEP = 500;
const view = (r) => ({ id: r.id, title: r.title, body: r.body, app: r.app, args: json(r.args, null), createdAt: r.created_at, readAt: r.read_at });
const viewReminder = (r) => ({ key: r.key, at: r.at, title: r.title, body: r.body, app: r.app, args: json(r.args, null), createdAt: r.created_at });

/** Write the notice down, without telling anybody yet. */
function keep(userId, { title, body, app, args, key }) {
  title = text(title, 200, 'The title', { need: true }); body = text(body, 2000, 'The body'); app = appId(app); args = argsJson(args); key = key ? String(key).slice(0, 200) : null;
  return tx(() => {
    if (key) q('DELETE FROM notices WHERE user_id = ? AND key = ?').run(userId, key);
    const id = uid(); q('INSERT INTO notices (id, user_id, title, body, app, args, key, created_at) VALUES (?,?,?,?,?,?,?,?)').run(id, userId, title, body, app, args, key, now());
    q('DELETE FROM notices WHERE user_id = ? AND id IN (SELECT id FROM notices WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT -1 OFFSET ?)').run(userId, userId, KEEP);
    return q('SELECT * FROM notices WHERE id = ?').get(id);
  });
}
function push(userId, r, quiet) {
  const muted = setting(userId, 'desk.muted', []); const silent = !!quiet || (Array.isArray(muted) && !!r.app && muted.includes(r.app));
  live.send(userId, { type: 'notice', notice: view(r), ...(silent ? { silent: true } : {}), ...(r.key ? { key: r.key } : {}) });
}
/** Put a notice in somebody's bell and tell their open pages. The same `key` replaces the earlier notice. `quiet`: kept, but nothing pops up. */
export function notify(userId, n) { const r = keep(userId, n); push(userId, r, n.quiet); return view(r); }
/** Take back a notice that is no longer true (a conversation that was read, for example). */
export function unnotify(userId, key) { const r = q('DELETE FROM notices WHERE user_id = ? AND key = ?').run(userId, key); if (r.changes) live.send(userId, { type: 'notices' }); }

// ---- reminders
let timer = null;
const LATE = 5 * 60 * 1000;
function fireDue() {
  for (;;) {
    const r = q('SELECT * FROM reminders WHERE at <= ? ORDER BY at LIMIT 1').get(now()); if (!r) break;
    // Taking the reminder away and writing the notice is one step: it can never fire twice or get lost.
    let n = null; const late = now() - r.at > LATE;
    try { n = tx(() => { q('DELETE FROM reminders WHERE user_id = ? AND key = ?').run(r.user_id, r.key); return keep(r.user_id, { title: r.title, body: late ? `${r.body ? `${r.body} · ` : ''}while you were away` : r.body, app: r.app, args: json(r.args, null) }); }); } catch (e) { console.error('reminder', e); q('DELETE FROM reminders WHERE user_id = ? AND key = ?').run(r.user_id, r.key); continue; }
    push(r.user_id, n); live.send(r.user_id, { type: 'reminders' });
  }
}
/** Wake up exactly when the next one is due, and at least every 20 seconds (the clock can be changed, the machine can sleep). */
function arm() {
  clearTimeout(timer);
  try { fireDue(); } catch (e) { console.error('reminders', e); }
  const next = q('SELECT MIN(at) at FROM reminders').get().at;
  timer = setTimeout(arm, next === null ? 20000 : Math.min(20000, Math.max(50, next - now()))); timer.unref();
}
export function remind(userId, key, { at, title, body, app, args }) {
  key = text(key, 200, 'The key', { need: true }); if (typeof at !== 'number' || !Number.isFinite(at) || at < 0 || at > 8.64e15) fail(400, 'invalid', 'The time is not valid.');
  q('INSERT INTO reminders (user_id, key, at, title, body, app, args, created_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(user_id, key) DO UPDATE SET at = excluded.at, title = excluded.title, body = excluded.body, app = excluded.app, args = excluded.args')
    .run(userId, key, Math.round(at), text(title, 200, 'The title', { need: true }), text(body, 2000, 'The body'), appId(app), argsJson(args), now());
  const r = viewReminder(q('SELECT * FROM reminders WHERE user_id = ? AND key = ?').get(userId, key)); setImmediate(arm); return r;
}

export default function notices(app) {
  const me = (ctx) => ctx.user.id; const bulk = (ctx) => live.send(me(ctx), { type: 'notices' }, ctx.client);
  app.get('/api/notices', (ctx) => ({ notices: q('SELECT * FROM notices WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 200').all(me(ctx)).map(view), unread: q('SELECT COUNT(*) c FROM notices WHERE user_id = ? AND read_at IS NULL').get(me(ctx)).c }));
  app.post('/api/notices', async (ctx) => { const b = await ctx.json(); return { notice: notify(me(ctx), { title: b.title, body: b.body, app: b.app, args: b.args, key: b.key, quiet: b.quiet }) }; });
  app.post('/api/notices/read', async (ctx) => {
    const b = await ctx.json();
    if (b.all) q('UPDATE notices SET read_at = ? WHERE user_id = ? AND read_at IS NULL').run(now(), me(ctx));
    else tx(() => { for (const id of idList(b.ids)) q('UPDATE notices SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL').run(now(), id, me(ctx)); });
    bulk(ctx); return { ok: true };
  });
  app.del('/api/notices', (ctx) => { q('DELETE FROM notices WHERE user_id = ?').run(me(ctx)); bulk(ctx); return { ok: true }; });
  app.del('/api/notices/:id', (ctx) => { if (!q('DELETE FROM notices WHERE id = ? AND user_id = ?').run(ctx.params.id, me(ctx)).changes) notFound('That notice'); bulk(ctx); return { ok: true }; });

  app.get('/api/reminders', (ctx) => ({ reminders: q('SELECT * FROM reminders WHERE user_id = ? ORDER BY at').all(me(ctx)).map(viewReminder) }));
  app.put('/api/reminders/:key', async (ctx) => { const r = remind(me(ctx), ctx.params.key, await ctx.json()); live.send(me(ctx), { type: 'reminders' }, ctx.client); return { reminder: r }; });
  // Cancelling something that already fired is fine: the answer says whether there was one.
  app.del('/api/reminders/:key', (ctx) => { const r = q('DELETE FROM reminders WHERE user_id = ? AND key = ?').run(me(ctx), ctx.params.key); if (r.changes) live.send(me(ctx), { type: 'reminders' }, ctx.client); return { ok: true, removed: r.changes > 0 }; });
  setTimeout(arm, 300).unref();
}

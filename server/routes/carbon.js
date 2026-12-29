// Carbon copies: what was copied on this desk, to paste again later.
import { db, q, uid, now, tx } from '../db.js';
import { fail, notFound } from '../http.js';
import { live } from '../live.js';
import { setting, text, appId } from '../lib.js';

db.exec(`
CREATE TABLE IF NOT EXISTS carbon (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, text TEXT NOT NULL, label TEXT NOT NULL DEFAULT '',
  app TEXT, pinned INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS carbon_user ON carbon(user_id, created_at);
`);
const KEEP = 100; const MAX = 200 * 1024; const SHORT = 2000;
const view = (r, short) => ({ id: r.id, text: short ? r.text.slice(0, SHORT) : r.text, ...(short && r.text.length > SHORT ? { cut: true } : {}), length: r.text.length, label: r.label, app: r.app, pinned: !!r.pinned, createdAt: r.created_at });
export default function carbon(app) {
  const me = (ctx) => ctx.user.id; const tell = (ctx) => live.send(me(ctx), { type: 'carbon' });
  const own = (ctx) => q('SELECT * FROM carbon WHERE id = ? AND user_id = ?').get(ctx.params.id, me(ctx)) || notFound('That copy');
  app.get('/api/carbon', (ctx) => ({ items: q('SELECT * FROM carbon WHERE user_id = ? ORDER BY created_at DESC, rowid DESC').all(me(ctx)).map((r) => view(r, ctx.query.has('short'))), paused: !!setting(me(ctx), 'carbon.paused', false) }));
  app.get('/api/carbon/:id', (ctx) => ({ item: view(own(ctx)) }));
  app.post('/api/carbon', async (ctx) => {
    const b = await ctx.json(2 * 1024 * 1024); if (typeof b.text !== 'string' || !b.text) fail(400, 'invalid', 'There is nothing to keep.');
    if (Buffer.byteLength(b.text) > MAX) fail(413, 'too_large', 'That is too long for a carbon copy (200 KB at most).');
    if (setting(me(ctx), 'carbon.paused', false)) return { item: null, paused: true };
    const label = text(b.label, 200, 'The label'); const at = Number.isFinite(b.createdAt) && b.createdAt > 0 && b.createdAt <= now() ? Math.round(b.createdAt) : now(); // an undone removal goes back to its old place
    const r = tx(() => {
      // The same text again moves its copy to the top instead of filling the list.
      const old = q('SELECT * FROM carbon WHERE user_id = ? AND text = ? ORDER BY created_at DESC LIMIT 1').get(me(ctx), b.text); const id = old?.id || uid();
      if (old) q('UPDATE carbon SET created_at = ?, label = CASE WHEN ? = \'\' THEN label ELSE ? END WHERE id = ?').run(at, label, label, id);
      else q('INSERT INTO carbon (id, user_id, text, label, app, created_at) VALUES (?,?,?,?,?,?)').run(id, me(ctx), b.text, label, appId(b.app), at); if (b.pinned === true) q('UPDATE carbon SET pinned = 1 WHERE id = ?').run(id);
      q('DELETE FROM carbon WHERE user_id = ? AND pinned = 0 AND id IN (SELECT id FROM carbon WHERE user_id = ? AND pinned = 0 ORDER BY created_at DESC, rowid DESC LIMIT -1 OFFSET ?)').run(me(ctx), me(ctx), KEEP);
      return q('SELECT * FROM carbon WHERE id = ?').get(id);
    });
    tell(ctx); return { item: view(r) };
  });
  app.patch('/api/carbon/:id', async (ctx) => {
    const b = await ctx.json(); const r = own(ctx);
    if (b.pinned && !r.pinned && q('SELECT COUNT(*) c FROM carbon WHERE user_id = ? AND pinned = 1').get(me(ctx)).c >= 200) fail(400, 'full', 'No more than 200 copies can be pinned.');
    q('UPDATE carbon SET pinned = ?, label = ? WHERE id = ?').run(b.pinned === undefined ? r.pinned : b.pinned ? 1 : 0, b.label === undefined ? r.label : text(b.label, 200, 'The label'), r.id);
    tell(ctx); return { item: view(own(ctx)) };
  });
  app.del('/api/carbon/:id', (ctx) => { own(ctx); q('DELETE FROM carbon WHERE id = ? AND user_id = ?').run(ctx.params.id, me(ctx)); tell(ctx); return { ok: true }; });
  app.del('/api/carbon', (ctx) => { const n = q('DELETE FROM carbon WHERE user_id = ? AND pinned = 0').run(me(ctx)).changes; tell(ctx); return { removed: n }; });
}

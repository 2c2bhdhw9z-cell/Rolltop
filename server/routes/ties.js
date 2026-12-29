// String: any two things can be tied together. A tie belongs to one person and is stored once, in a fixed order.
import { db, q, uid, now, tx, json } from '../db.js';
import { fail, notFound } from '../http.js';
import { live } from '../live.js';
import { onFile, pathOf } from '../files.js';
import { onRecord } from './records.js';
import { text, appId, argsJson } from '../lib.js';
import { sources } from '../sources.js';

db.exec(`
CREATE TABLE IF NOT EXISTS ties (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  a_type TEXT NOT NULL, a_id TEXT NOT NULL, a_ref TEXT NOT NULL, a_gone INTEGER NOT NULL DEFAULT 0,
  b_type TEXT NOT NULL, b_id TEXT NOT NULL, b_ref TEXT NOT NULL, b_gone INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS ties_pair ON ties(user_id, a_type, a_id, b_type, b_id);
CREATE INDEX IF NOT EXISTS ties_b ON ties(user_id, b_type, b_id);
`);
const ownFile = (userId, id) => q('SELECT * FROM nodes WHERE id = ? AND user_id = ? AND parent_id IS NOT NULL').get(id, userId);
function refIn(userId, r) {
  if (!r || typeof r !== 'object') fail(400, 'invalid', 'Two things are needed for a tie.');
  const type = text(r.type, 40, 'The type', { need: true }); const id = text(typeof r.id === 'number' ? String(r.id) : r.id, 200, 'The id', { need: true });
  if (type === 'file' && !ownFile(userId, id)) notFound('That file');
  const args = type === 'file' ? null : argsJson(r.args); return { type, id, ref: JSON.stringify({ title: text(r.title, 300) || 'Untitled', app: appId(r.app), args: json(args, null) }) };
}
/** What a tied thing looks like now, or null while it is in the Trash or gone. */
function refOut(userId, type, id, ref, gone) {
  if (gone) return null; const s = json(ref, {});
  if (type === 'file') { const n = ownFile(userId, id); if (!n || n.trashed_at) return null; return { type, id, title: n.name, app: s.app || undefined, args: { ...(s.args || {}), ...(n.kind === 'folder' ? { folderId: id } : { fileId: id }) }, path: pathOf(n), kind: n.kind, mime: n.mime }; }
  const src = sources.find((x) => x.type === type);
  if (src) { const r = q('SELECT * FROM records WHERE user_id = ? AND collection = ? AND id = ?').get(userId, src.collection, id); if (r) { try { s.title = src.title({ ...json(r.data, {}), id }) || s.title; } catch {} } }
  return { type, id, title: s.title, app: s.app || undefined, args: s.args || undefined };
}
export default function ties(app) {
  const me = (ctx) => ctx.user.id; const tell = (ctx) => live.send(me(ctx), { type: 'ties' });
  const both = (r) => ({ id: r.id, a: refOut(r.user_id, r.a_type, r.a_id, r.a_ref, r.a_gone), b: refOut(r.user_id, r.b_type, r.b_id, r.b_ref, r.b_gone), createdAt: r.created_at });
  app.get('/api/ties', (ctx) => {
    const type = ctx.query.get('type') || ''; const id = ctx.query.get('id') || ''; if (!type || !id) fail(400, 'invalid', 'Say what the ties belong to.');
    const rows = q('SELECT * FROM ties WHERE user_id = ? AND a_type = ? AND a_id = ? UNION ALL SELECT * FROM ties WHERE user_id = ? AND b_type = ? AND b_id = ? ORDER BY created_at DESC').all(me(ctx), type, id, me(ctx), type, id);
    return { ties: rows.map((r) => { const t = both(r); const other = r.a_type === type && r.a_id === id ? t.b : t.a; return other && { id: r.id, other, createdAt: r.created_at }; }).filter(Boolean) };
  });
  app.get('/api/ties/all', (ctx) => ({ ties: q('SELECT * FROM ties WHERE user_id = ? ORDER BY created_at DESC LIMIT 5000').all(me(ctx)).map(both).filter((t) => t.a && t.b) }));
  app.post('/api/ties', async (ctx) => {
    const b = await ctx.json(); let x = refIn(me(ctx), b.a); let y = refIn(me(ctx), b.b);
    if (x.type === y.type && x.id === y.id) fail(400, 'same', 'A thing cannot be tied to itself.');
    if (x.type > y.type || (x.type === y.type && x.id > y.id)) [x, y] = [y, x];
    const row = tx(() => {
      q('INSERT INTO ties (id, user_id, a_type, a_id, a_ref, b_type, b_id, b_ref, created_at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id, a_type, a_id, b_type, b_id) DO UPDATE SET a_ref = excluded.a_ref, b_ref = excluded.b_ref, a_gone = 0, b_gone = 0').run(uid(), me(ctx), x.type, x.id, x.ref, y.type, y.id, y.ref, now());
      return q('SELECT * FROM ties WHERE user_id = ? AND a_type = ? AND a_id = ? AND b_type = ? AND b_id = ?').get(me(ctx), x.type, x.id, y.type, y.id);
    });
    tell(ctx); const t = both(row); const first = b.a.type === row.a_type && String(b.a.id) === row.a_id; return { tie: { ...t, other: first ? t.b : t.a } };
  });
  app.del('/api/ties/:id', (ctx) => { if (!q('DELETE FROM ties WHERE id = ? AND user_id = ?').run(ctx.params.id, me(ctx)).changes) notFound('That tie'); tell(ctx); return { ok: true }; });

  // Names, paths and the Trash are looked up when the list is read; open lists only need a nudge.
  onFile(({ userId, verb }) => {
    if (!['renamed', 'moved', 'trashed', 'restored', 'destroyed'].includes(verb)) return;
    if (!q("SELECT 1 FROM ties WHERE user_id = ? AND (a_type = 'file' OR b_type = 'file') LIMIT 1").get(userId)) return;
    if (verb === 'destroyed') q("DELETE FROM ties WHERE user_id = ? AND ((a_type = 'file' AND a_id NOT IN (SELECT id FROM nodes WHERE user_id = ties.user_id)) OR (b_type = 'file' AND b_id NOT IN (SELECT id FROM nodes WHERE user_id = ties.user_id)))").run(userId);
    live.send(userId, { type: 'ties' });
  });
  // A deleted task or card hides its ties; putting it back (undo) brings them back.
  onRecord(({ userId, collection, record, id }) => {
    const src = sources.find((x) => x.collection === collection); if (!src) return; const gone = record ? 0 : 1; let n = 0;
    n += q('UPDATE ties SET a_gone = ? WHERE user_id = ? AND a_type = ? AND a_id = ? AND a_gone <> ?').run(gone, userId, src.type, id, gone).changes;
    n += q('UPDATE ties SET b_gone = ? WHERE user_id = ? AND b_type = ? AND b_id = ? AND b_gone <> ?').run(gone, userId, src.type, id, gone).changes;
    if (n) live.send(userId, { type: 'ties' });
  });
}

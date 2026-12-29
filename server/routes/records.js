// Small structured data of the apps, and settings. Everything is scoped by user in every query.
import { q, uid, now, tx, json } from '../db.js';
import { fail, notFound } from '../http.js';

const NAME = /^[a-z][a-z0-9-]{1,30}\.[a-zA-Z0-9_-]{1,40}$/;
const MAX = 256 * 1024;
const out = (r) => ({ ...json(r.data, {}), id: r.id, createdAt: r.created_at, updatedAt: r.updated_at });
const listeners = [];
/** fn({ userId, collection, record | null, id }) after a record changed */
export const onRecord = (fn) => listeners.push(fn);
export const listRecords = (userId, collection) => q('SELECT * FROM records WHERE user_id = ? AND collection = ? ORDER BY created_at, rowid').all(userId, collection).map(out);
export function putRecord(userId, collection, data) {
  const { id: given, createdAt, updatedAt, ...rest } = data; const id = given ? String(given) : uid();
  if (!/^[A-Za-z0-9_.:@-]{1,80}$/.test(id)) fail(400, 'bad_id', 'That id is not valid.');
  const s = JSON.stringify(rest); if (s.length > MAX) fail(413, 'too_large', 'That is too much for one record.');
  q('INSERT INTO records (user_id, collection, id, data, created_at, updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(user_id, collection, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at').run(userId, collection, id, s, Number(createdAt) || now(), now());
  return out(q('SELECT * FROM records WHERE user_id = ? AND collection = ? AND id = ?').get(userId, collection, id));
}
export default function records(app, { live }) {
  const col = (ctx) => (NAME.test(ctx.params.collection) ? ctx.params.collection : fail(400, 'bad_collection', 'That collection name is not valid.'));
  const tell = (ctx, collection, put, removed) => {
    live.send(ctx.user.id, { type: 'records', collection, put, removed }, ctx.client);
    for (const fn of listeners) { for (const r of put) try { fn({ userId: ctx.user.id, collection, record: r, id: r.id }); } catch (e) { console.error(e); } for (const id of removed) try { fn({ userId: ctx.user.id, collection, record: null, id }); } catch (e) { console.error(e); } }
  };
  app.get('/api/records/:collection', (ctx) => ({ items: listRecords(ctx.user.id, col(ctx)) }));
  app.post('/api/records/:collection', async (ctx) => {
    const c = col(ctx); const b = await ctx.json(16 * 1024 * 1024); const list = Array.isArray(b.items) ? b.items : [b.item]; if (list.length > 5000) fail(413, 'too_large', 'Too many records at once.');
    const items = tx(() => list.map((r) => putRecord(ctx.user.id, c, r && typeof r === 'object' ? r : fail(400, 'invalid', 'A record is missing.'))));
    tell(ctx, c, items, []); return { items };
  });
  app.patch('/api/records/:collection/:id', async (ctx) => {
    // Read the request first: between reading the record and writing it there must be no waiting, or a second change gets lost.
    const c = col(ctx); const b = await ctx.json(); const r = q('SELECT * FROM records WHERE user_id = ? AND collection = ? AND id = ?').get(ctx.user.id, c, ctx.params.id); if (!r) notFound('That entry');
    const next = { ...json(r.data, {}), ...b, id: r.id, createdAt: r.created_at }; for (const k of Object.keys(next)) if (next[k] === null) delete next[k];
    const item = putRecord(ctx.user.id, c, next); tell(ctx, c, [item], []); return { item };
  });
  app.post('/api/records/:collection/remove', async (ctx) => {
    const c = col(ctx); const ids = ((await ctx.json()).ids || []).map(String).slice(0, 5000);
    tx(() => { for (const id of ids) q('DELETE FROM records WHERE user_id = ? AND collection = ? AND id = ?').run(ctx.user.id, c, id); });
    tell(ctx, c, [], ids); return { removed: ids };
  });
  app.get('/api/settings', (ctx) => ({ settings: Object.fromEntries(q('SELECT key, value FROM settings WHERE user_id = ?').all(ctx.user.id).map((r) => [r.key, json(r.value, null)])) }));
  app.patch('/api/settings', async (ctx) => {
    const b = await ctx.json(); const set = {};
    tx(() => { for (const [k, v] of Object.entries(b)) { if (!/^[a-z][a-zA-Z0-9._:-]{1,80}$/.test(k)) fail(400, 'invalid', 'That setting name is not valid.'); const s = JSON.stringify(v); if (s === undefined || s.length > MAX) fail(413, 'too_large', 'That setting is too large.'); if (v === null) q('DELETE FROM settings WHERE user_id = ? AND key = ?').run(ctx.user.id, k); else q('INSERT INTO settings (user_id, key, value, updated_at) VALUES (?,?,?,?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').run(ctx.user.id, k, s, now()); set[k] = v; } });
    live.send(ctx.user.id, { type: 'settings', set }, ctx.client); return { ok: true };
  });
}

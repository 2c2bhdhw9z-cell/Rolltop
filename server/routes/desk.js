// How the desk was left: drawers, windows, layout. One JSON per person, the last writer wins.
import { db, q, now, json } from '../db.js';
import { fail } from '../http.js';
import { live } from '../live.js';

db.exec('CREATE TABLE IF NOT EXISTS desk_state (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, state TEXT NOT NULL, rev INTEGER NOT NULL, updated_at INTEGER NOT NULL)');
const MAX = 1024 * 1024;
export default function desk(app) {
  app.get('/api/desk', (ctx) => { const r = q('SELECT * FROM desk_state WHERE user_id = ?').get(ctx.user.id); return { state: r ? json(r.state, null) : null, rev: r?.rev || 0, updatedAt: r?.updated_at || null }; });
  app.put('/api/desk', async (ctx) => {
    const b = await ctx.json(MAX + 1024); if (!b.state || typeof b.state !== 'object') fail(400, 'invalid', 'The state of the desk is missing.');
    const s = JSON.stringify(b.state); if (Buffer.byteLength(s) > MAX) fail(413, 'too_large', 'The state of the desk is too large.');
    q('INSERT INTO desk_state (user_id, state, rev, updated_at) VALUES (?,?,1,?) ON CONFLICT(user_id) DO UPDATE SET state = excluded.state, rev = rev + 1, updated_at = excluded.updated_at').run(ctx.user.id, s, now());
    const { rev } = q('SELECT rev FROM desk_state WHERE user_id = ?').get(ctx.user.id); live.send(ctx.user.id, { type: 'desk', rev }, ctx.client); return { rev };
  });
}

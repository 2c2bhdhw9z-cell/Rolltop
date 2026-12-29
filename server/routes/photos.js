// Photos: a list of all pictures with their size, date and place, and small pictures for the overview.
// The server has no picture decoder. The first browser that shows a picture makes the small one and leaves it here.
import { db, q, json, now } from '../db.js';
import { fail, notFound } from '../http.js';
import * as F from '../files.js';
import { photoInfo } from '../photo-meta.js';

const VERSION = 1; const MAX_THUMB = 700 * 1024;
db.exec(`CREATE TABLE IF NOT EXISTS photos (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, blob TEXT NOT NULL, v INTEGER NOT NULL, info TEXT NOT NULL, thumb BLOB, thumb_type TEXT, made_at INTEGER NOT NULL, PRIMARY KEY (user_id, blob)) WITHOUT ROWID`);
const isPicture = "kind = 'file' AND trashed_at IS NULL AND mime LIKE 'image/%'";
const known = (userId, blob) => q('SELECT info, v, thumb IS NOT NULL AS thumb FROM photos WHERE user_id = ? AND blob = ?').get(userId, blob);
function look(userId, n) {
  const k = known(userId, n.blob); if (k && k.v === VERSION) return { info: json(k.info, {}), thumb: !!k.thumb };
  const info = photoInfo(F.blobFile(n.blob), n.mime);
  q('INSERT INTO photos (user_id, blob, v, info, made_at) VALUES (?,?,?,?,?) ON CONFLICT(user_id, blob) DO UPDATE SET v = excluded.v, info = excluded.info').run(userId, n.blob, VERSION, JSON.stringify(info), now());
  return { info, thumb: !!k?.thumb };
}
const typeOf = (b) => (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'image/jpeg' : b.toString('latin1', 1, 4) === 'PNG' ? 'image/png' : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp' : null);
const picture = (ctx) => { const n = F.need(ctx.user.id, ctx.params.id, 'file'); if (!/^image\//.test(n.mime || '')) notFound('That picture'); return n; };

export default function photos(app) {
  app.get('/api/photos/list', async (ctx) => {
    const me = ctx.user.id; const rows = q(`SELECT * FROM nodes WHERE user_id = ? AND ${isPicture}`).all(me);
    const paths = new Map(); const folder = (id) => { if (!paths.has(id)) paths.set(id, F.pathOf(F.row(me, id))); return paths.get(id); };
    const items = []; let fresh = 0;
    for (const n of rows) {
      const before = fresh; const k = known(me, n.blob); if (!k || k.v !== VERSION) fresh++;
      const { info, thumb } = look(me, n); const dir = folder(n.parent_id);
      items.push({ id: n.id, parentId: n.parent_id, name: n.name, kind: 'file', mime: n.mime, size: n.size, rev: n.rev, path: `${dir === '/' ? '' : dir}/${n.name}`, starred: !!n.starred, tags: json(n.tags, []), meta: json(n.meta, {}), createdAt: n.created_at, modifiedAt: n.modified_at, trashedAt: null,
        hash: n.blob.slice(0, 24), w: info.w || 0, h: info.h || 0, taken: info.taken || null, lat: info.lat, lon: info.lon, camera: info.camera, thumb });
      if (fresh !== before && fresh % 40 === 0) await new Promise((r) => setImmediate(r)); // let others through while many new pictures are read
    }
    return { items };
  });
  app.get('/api/photos/info/:id', (ctx) => ({ info: look(ctx.user.id, picture(ctx)).info }));
  app.get('/api/photos/thumb/:id', (ctx) => {
    const n = picture(ctx); const r = q('SELECT thumb, thumb_type FROM photos WHERE user_id = ? AND blob = ?').get(ctx.user.id, n.blob); if (!r?.thumb) notFound('The small picture');
    const etag = `"t-${n.blob.slice(0, 32)}"`; const headers = { ETag: etag, 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin', 'Content-Security-Policy': "sandbox; default-src 'none'" };
    if (ctx.req.headers['if-none-match'] === etag) { ctx.res.writeHead(304, headers).end(); return; }
    ctx.res.writeHead(200, { ...headers, 'Content-Type': r.thumb_type, 'Content-Length': r.thumb.length }).end(ctx.req.method === 'HEAD' ? undefined : Buffer.from(r.thumb));
  });
  app.put('/api/photos/thumb/:id', async (ctx) => {
    const body = await ctx.raw(MAX_THUMB); const n = picture(ctx); // looked up after the body came in: the file may have changed meanwhile
    if (Number(ctx.query.get('rev')) !== n.rev) fail(409, 'conflict', 'The picture has changed in the meantime.');
    const type = typeOf(body); if (!type) fail(400, 'invalid', 'That is not a small picture.');
    look(ctx.user.id, n); q('UPDATE photos SET thumb = ?, thumb_type = ? WHERE user_id = ? AND blob = ?').run(body, type, ctx.user.id, n.blob);
    return { ok: true };
  });
  // What belongs to pictures that are gone for good goes too.
  F.onFile(({ userId, verb }) => { if (verb === 'destroyed') { clearTimeout(timers.get(userId)); const t = setTimeout(() => { timers.delete(userId); try { q('DELETE FROM photos WHERE user_id = ? AND blob NOT IN (SELECT blob FROM nodes WHERE user_id = ? AND blob IS NOT NULL UNION SELECT v.blob FROM versions v JOIN nodes n ON n.id = v.node_id WHERE n.user_id = ?)').run(userId, userId, userId); } catch (e) { console.error('photos', e); } }, 1500); t.unref(); timers.set(userId, t); } });
}
const timers = new Map();

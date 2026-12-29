import { closeSync, createReadStream, openSync, statSync } from 'node:fs';
import { pipeline } from 'node:stream';
import { q, json } from '../db.js';
import { fail, notFound } from '../http.js';
import * as F from '../files.js';
import { readDirectory } from './zip.js';

// When the browser stops listening (seeking in a film, closing a window) the file is closed too.
const pour = (path, res, range) => pipeline(createReadStream(path, range), res, () => {});
export function sendBlob(ctx, { hash, mime, name, download }) {
  const { req, res } = ctx; const path = F.blobFile(hash); let size; try { size = statSync(path).size; } catch { notFound('The content'); }
  const etag = `"${hash.slice(0, 32)}"`;
  const headers = { 'Content-Type': F.isText(mime) && !/charset/.test(mime) ? `${mime}; charset=utf-8` : mime || 'application/octet-stream', ETag: etag, 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes', 'Cross-Origin-Resource-Policy': 'same-origin',
    // A file must never run as part of the desk.
    'Content-Security-Policy': "sandbox; default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; font-src data:",
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(name || 'file').replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}` };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers).end(); return; }
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (m && (m[1] || m[2])) {
    let a = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])); let b = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (a > b || a >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end(); return; }
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${a}-${b}/${size}`, 'Content-Length': b - a + 1 });
    if (req.method === 'HEAD') res.end(); else pour(path, res, { start: a, end: b }); return;
  }
  res.writeHead(200, { ...headers, 'Content-Length': size }); if (req.method === 'HEAD') res.end(); else pour(path, res);
}

export default function files(app) {
  const me = (ctx) => ctx.user.id;
  const find = (ctx, ref) => { const n = String(ref || 'root').startsWith('/') ? F.byPath(me(ctx), ref) : F.row(me(ctx), ref); if (!n) notFound('That folder'); return n; };
  app.get('/api/files/list', (ctx) => {
    const p = find(ctx, ctx.query.get('in')); if (p.kind !== 'folder') fail(400, 'wrong_kind', 'That is not a folder.');
    const items = q("SELECT n.*, (SELECT COUNT(*) FROM nodes k WHERE k.parent_id = n.id AND k.trashed_at IS NULL) AS kids FROM nodes n WHERE n.user_id = ? AND n.parent_id = ? AND n.trashed_at IS NULL ORDER BY n.kind DESC, n.name COLLATE NOCASE").all(me(ctx), p.id);
    return { folder: F.view(p), items: items.map((n) => ({ ...F.view(n), ...(n.kind === 'folder' ? { count: n.kids } : {}) })) };
  });
  app.get('/api/files/tree', (ctx) => ({ folders: q("SELECT * FROM nodes WHERE user_id = ? AND kind = 'folder' AND trashed_at IS NULL ORDER BY name COLLATE NOCASE").all(me(ctx)).map(F.view) }));
  app.get('/api/files/path', (ctx) => { const n = F.byPath(me(ctx), ctx.query.get('path') || '/'); if (!n) notFound('That path'); return { node: F.view(n) }; });
  app.get('/api/files/recent', (ctx) => ({ items: q("SELECT * FROM nodes WHERE user_id = ? AND kind = 'file' AND trashed_at IS NULL ORDER BY modified_at DESC LIMIT ?").all(me(ctx), Math.min(200, Number(ctx.query.get('limit')) || 40)).map(F.view) }));
  app.get('/api/files/starred', (ctx) => ({ items: q('SELECT * FROM nodes WHERE user_id = ? AND starred = 1 AND trashed_at IS NULL ORDER BY name COLLATE NOCASE').all(me(ctx)).map(F.view) }));
  app.get('/api/files/tags', (ctx) => {
    const m = new Map(); for (const r of q("SELECT tags FROM nodes WHERE user_id = ? AND trashed_at IS NULL AND tags NOT IN ('', '[]')").all(me(ctx))) for (const t of json(r.tags, [])) { const k = t.toLowerCase(); const e = m.get(k) || { tag: t, count: 0 }; e.count++; m.set(k, e); }
    return { tags: [...m.values()].sort((a, b) => a.tag.localeCompare(b.tag)) };
  });
  app.get('/api/files/tagged', (ctx) => { const t = String(ctx.query.get('tag') || '').toLowerCase(); return { items: q("SELECT * FROM nodes WHERE user_id = ? AND trashed_at IS NULL AND tags NOT IN ('', '[]') ORDER BY name COLLATE NOCASE").all(me(ctx)).filter((n) => json(n.tags, []).some((x) => x.toLowerCase() === t)).map(F.view) }; });
  app.get('/api/files/trash', (ctx) => ({ items: q('SELECT * FROM nodes WHERE user_id = ? AND trash_root = 1 AND trashed_at IS NOT NULL ORDER BY trashed_at DESC').all(me(ctx)).map(F.view) }));
  app.del('/api/files/trash', (ctx) => { const all = q('SELECT id FROM nodes WHERE user_id = ? AND trash_root = 1 AND trashed_at IS NOT NULL').all(me(ctx)); for (const n of all) F.destroy(me(ctx), n.id, ctx.client); return { removed: all.length }; });
  app.get('/api/files/by-ending', (ctx) => {
    const ends = String(ctx.query.get('endings') || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean).slice(0, 40); if (!ends.length) return { items: [] };
    const cond = ends.map(() => 'lower(name) LIKE ?').join(' OR ');
    return { items: q(`SELECT * FROM nodes WHERE user_id = ? AND kind = 'file' AND trashed_at IS NULL AND (${cond}) ORDER BY modified_at DESC LIMIT 5000`).all(me(ctx), ...ends.map((e) => `%${e.replace(/[%_]/g, '')}`)).map(F.view) };
  });
  app.get('/api/files/usage', (ctx) => {
    const r = q("SELECT COUNT(*) files, COALESCE(SUM(size),0) bytes FROM nodes WHERE user_id = ? AND kind = 'file' AND trashed_at IS NULL").get(me(ctx));
    const t = q("SELECT COUNT(*) files, COALESCE(SUM(size),0) bytes FROM nodes WHERE user_id = ? AND kind = 'file' AND trashed_at IS NOT NULL").get(me(ctx));
    const v = q('SELECT COUNT(*) files, COALESCE(SUM(v.size),0) bytes FROM versions v JOIN nodes n ON n.id = v.node_id WHERE n.user_id = ?').get(me(ctx));
    const kinds = q("SELECT CASE WHEN mime LIKE 'image/%' THEN 'Pictures' WHEN mime LIKE 'audio/%' THEN 'Sound' WHEN mime LIKE 'video/%' THEN 'Video' WHEN mime LIKE 'text/%' OR mime LIKE '%json' OR mime LIKE '%pdf' THEN 'Documents' ELSE 'Other' END kind, COUNT(*) files, SUM(size) bytes FROM nodes WHERE user_id = ? AND kind = 'file' AND trashed_at IS NULL GROUP BY 1 ORDER BY 3 DESC").all(me(ctx));
    const largest = q("SELECT * FROM nodes WHERE user_id = ? AND kind = 'file' AND trashed_at IS NULL AND size > 0 ORDER BY size DESC LIMIT 8").all(me(ctx)).map(F.view);
    return { ...r, trash: t, versions: v, kinds, largest };
  });
  // Words anywhere in the text or the name, and any part of a name ("port" finds "Report").
  app.get('/api/files/search', (ctx) => {
    const text = String(ctx.query.get('q') || '').trim().toLowerCase(); const words = text.match(/[\p{L}\p{N}]+/gu) || []; if (!text) return { items: [] };
    const limit = Math.min(300, Number(ctx.query.get('limit')) || 50); const within = ctx.query.get('in'); const top = within ? find(ctx, within) : null;
    const ids = top?.parent_id ? new Set(F.below(me(ctx), top.id).map((n) => n.id)) : null; const ok = (n) => !ids || (ids.has(n.id) && n.id !== top.id);
    const most = ids ? 2000 : limit; const out = new Map();
    const like = `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    for (const n of q("SELECT * FROM nodes WHERE user_id = ? AND parent_id IS NOT NULL AND trashed_at IS NULL AND name LIKE ? ESCAPE '\\' ORDER BY (lower(name) LIKE ? ESCAPE '\\') DESC, modified_at DESC LIMIT ?").all(me(ctx), like, like.slice(1), most)) if (ok(n)) out.set(n.id, F.view(n));
    if (words.length) for (const n of q("SELECT n.*, snippet(files_fts, 3, '\u0001', '\u0002', '…', 14) AS snip FROM files_fts JOIN nodes n ON n.id = files_fts.node_id WHERE files_fts MATCH ? AND files_fts.user_id = ? AND n.trashed_at IS NULL ORDER BY bm25(files_fts, 0, 0, 8, 1) LIMIT ?").all(words.slice(0, 12).map((w) => `"${w}"*`).join(' '), me(ctx), most)) if (ok(n)) out.set(n.id, { ...(out.get(n.id) || F.view(n)), snippet: n.snip });
    return { items: [...out.values()].slice(0, limit) };
  });
  app.post('/api/files/folder', async (ctx) => { const b = await ctx.json(); return { node: F.view(F.mkdir(me(ctx), b.parentId, b.name, ctx.client)) }; });
  app.post('/api/files/ensure', async (ctx) => { const b = await ctx.json(); return { node: F.view(F.ensure(me(ctx), b.path, ctx.client)) }; });
  app.post('/api/files/create', async (ctx) => {
    const p = find(ctx, ctx.query.get('in')); const name = F.cleanName(ctx.query.get('name')); const oc = ctx.query.get('conflict') || 'rename';
    const blob = await F.saveStream(ctx.req);
    return { node: F.view(F.create(me(ctx), p.id, name, blob, { onConflict: ['rename', 'replace', 'fail'].includes(oc) ? oc : 'rename', from: ctx.client })) };
  });
  app.get('/api/files/item/:id', (ctx) => ({ node: F.view(F.need(me(ctx), ctx.params.id)) }));
  app.patch('/api/files/item/:id', async (ctx) => ({ node: F.view(F.update(me(ctx), ctx.params.id, await ctx.json(), ctx.client)) }));
  app.del('/api/files/item/:id', (ctx) => { F.destroy(me(ctx), ctx.params.id, ctx.client); return { ok: true }; });
  app.post('/api/files/item/:id/copy', async (ctx) => { const b = await ctx.json(); return { node: F.view(F.copy(me(ctx), ctx.params.id, b.parentId, ctx.client, b.name)) }; });
  app.post('/api/files/item/:id/trash', (ctx) => ({ node: F.view(F.trash(me(ctx), ctx.params.id, ctx.client)) }));
  app.post('/api/files/item/:id/restore', (ctx) => ({ node: F.view(F.restore(me(ctx), ctx.params.id, ctx.client)) }));
  app.get('/api/files/item/:id/content', (ctx) => { const n = F.need(me(ctx), ctx.params.id, 'file'); sendBlob(ctx, { hash: n.blob, mime: n.mime, name: n.name, download: ctx.query.has('download') }); });
  app.get('/api/files/item/:id/weight', (ctx) => { const n = F.need(me(ctx), ctx.params.id); const all = F.below(me(ctx), n.id).filter((k) => k.id !== n.id && (n.trashed_at || !k.trashed_at)); const f = all.filter((k) => k.kind === 'file'); return { files: f.length, folders: all.length - f.length, bytes: f.reduce((a, k) => a + k.size, 0) }; });
  app.get('/api/files/item/:id/entries', (ctx) => {
    const n = F.need(me(ctx), ctx.params.id, 'file'); let fd; try { fd = openSync(F.blobFile(n.blob), 'r'); } catch { notFound('The content'); }
    try { return { entries: readDirectory(fd, n.size).entries.filter((e) => !e.name.startsWith('__MACOSX/')).map((e) => ({ name: e.name.replace(/\\/g, '/'), size: e.size, folder: /[\\/]$/.test(e.name) })) }; } finally { closeSync(fd); }
  });
  app.put('/api/files/item/:id/content', async (ctx) => {
    F.need(me(ctx), ctx.params.id, 'file'); const rev = ctx.query.get('rev'); const blob = await F.saveStream(ctx.req);
    return { node: F.view(F.write(me(ctx), ctx.params.id, blob, { rev: rev === null ? undefined : rev, from: ctx.client, keep: ctx.query.has('keep') })) };
  });
  app.get('/api/files/item/:id/versions', (ctx) => { const n = F.need(me(ctx), ctx.params.id, 'file'); return { current: F.view(n), versions: q('SELECT rev, size, saved_at FROM versions WHERE node_id = ? ORDER BY rev DESC').all(n.id).map((v) => ({ rev: v.rev, size: v.size, savedAt: v.saved_at })) }; });
  app.get('/api/files/item/:id/versions/:rev', (ctx) => { const n = F.need(me(ctx), ctx.params.id, 'file'); const v = q('SELECT * FROM versions WHERE node_id = ? AND rev = ?').get(n.id, Number(ctx.params.rev)); if (!v) notFound('That earlier copy'); sendBlob(ctx, { hash: v.blob, mime: n.mime, name: n.name, download: ctx.query.has('download') }); });
  app.post('/api/files/item/:id/versions/:rev/restore', (ctx) => { const n = F.need(me(ctx), ctx.params.id, 'file'); const v = q('SELECT * FROM versions WHERE node_id = ? AND rev = ?').get(n.id, Number(ctx.params.rev)); if (!v) notFound('That earlier copy'); return { node: F.view(F.write(me(ctx), n.id, { hash: v.blob, size: v.size }, { keep: true })) }; });
}

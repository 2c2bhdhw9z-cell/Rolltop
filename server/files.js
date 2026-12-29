// The file cabinet: one tree per user, contents stored once by their hash, earlier versions kept.
import { createHash, randomBytes } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, renameSync, readFileSync, unlinkSync, writeFileSync, readdirSync, statSync, utimesSync } from 'node:fs';
import { join, extname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { DATA_DIR, db, q, uid, now, tx, json } from './db.js';
import { fail, notFound } from './http.js';
import { live } from './live.js';

export const MAX_FILE = 512 * 1024 * 1024;
const MAX_VERSIONS = 150;
const MIME = { txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', tsv: 'text/tab-separated-values', json: 'application/json', html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', ts: 'text/typescript', tsx: 'text/typescript', jsx: 'text/javascript', py: 'text/x-python', sh: 'text/x-shellscript', xml: 'application/xml', yml: 'text/yaml', yaml: 'text/yaml', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac', weba: 'audio/webm', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', m4v: 'video/mp4', pdf: 'application/pdf', zip: 'application/zip', epub: 'application/epub+zip', ics: 'text/calendar', vcf: 'text/vcard', rtf: 'application/rtf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  doc: 'application/x-rolltop+json', note: 'text/markdown', sheet: 'application/x-rolltop+json', slides: 'application/x-rolltop+json', board: 'application/x-rolltop+json', tune: 'application/x-rolltop+json', vector: 'application/x-rolltop+json', paint: 'application/x-rolltop+json' };
export const mimeFor = (name) => MIME[extname(name).slice(1).toLowerCase()] || 'application/octet-stream';
export const isText = (mime) => /^text\/|json|xml|javascript|rtf/.test(mime || '');

const blobPath = (hash) => join(DATA_DIR, 'blobs', hash.slice(0, 2), hash);
function placeBlob(tmp, hash) { const p = blobPath(hash); if (existsSync(p)) { unlinkSync(tmp); try { utimesSync(p, new Date(), new Date()); } catch {} return; } mkdirSync(join(DATA_DIR, 'blobs', hash.slice(0, 2)), { recursive: true }); renameSync(tmp, p); }
export function saveBuffer(buf) { const hash = createHash('sha256').update(buf).digest('hex'); const tmp = join(DATA_DIR, 'tmp', randomBytes(8).toString('hex')); writeFileSync(tmp, buf); placeBlob(tmp, hash); return { hash, size: buf.length }; }
export async function saveStream(stream, limit = MAX_FILE) {
  const h = createHash('sha256'); let size = 0; const tmp = join(DATA_DIR, 'tmp', randomBytes(8).toString('hex'));
  try {
    await pipeline(stream, new Transform({ transform(c, _, cb) { size += c.length; if (size > limit) { cb(Object.assign(new Error('too large'), { tooLarge: true })); return; } h.update(c); cb(null, c); } }), createWriteStream(tmp));
  } catch (e) { try { unlinkSync(tmp); } catch {} if (e.tooLarge) fail(413, 'too_large', 'That file is larger than 512 MB.'); throw e; }
  const hash = h.digest('hex'); placeBlob(tmp, hash); return { hash, size };
}
export const blobFile = (hash) => blobPath(hash);
export const readBlob = (hash) => readFileSync(blobPath(hash));

// ---- the tree
export const rootId = (userId) => `root-${userId}`;
export function rootOf(userId) {
  const id = rootId(userId); let r = q('SELECT * FROM nodes WHERE id = ?').get(id);
  if (!r) { q("INSERT INTO nodes (id, user_id, parent_id, name, kind, created_at, modified_at) VALUES (?,?,NULL,'','folder',?,?)").run(id, userId, now(), now()); r = q('SELECT * FROM nodes WHERE id = ?').get(id); }
  return r;
}
export const row = (userId, id) => (id === 'root' || !id || id === rootId(userId) ? rootOf(userId) : q('SELECT * FROM nodes WHERE id = ? AND user_id = ?').get(id, userId));
export function need(userId, id, kind) { const n = row(userId, id); if (!n) notFound('That item'); if (kind && n.kind !== kind) fail(400, 'wrong_kind', kind === 'folder' ? 'That is not a folder.' : 'That is not a file.'); return n; }
export function pathOf(n) {
  const parts = []; let c = n; let guard = 0;
  while (c && c.parent_id && guard++ < 200) { parts.unshift(c.name); c = q('SELECT * FROM nodes WHERE id = ?').get(c.parent_id); }
  return `/${parts.join('/')}`;
}
export function view(n) {
  if (!n) return null;
  return { id: n.id, parentId: n.parent_id, name: n.parent_id ? n.name : 'Cabinet', kind: n.kind, mime: n.mime, size: n.size, rev: n.rev, path: pathOf(n), starred: !!n.starred, tags: json(n.tags, []), meta: json(n.meta, {}), createdAt: n.created_at, modifiedAt: n.modified_at, trashedAt: n.trashed_at, trashPath: n.trash_path || undefined };
}
export function byPath(userId, path) {
  let n = rootOf(userId);
  for (const part of String(path).split('/').filter(Boolean)) { n = q('SELECT * FROM nodes WHERE user_id = ? AND parent_id = ? AND name = ? COLLATE NOCASE AND trashed_at IS NULL').get(userId, n.id, part); if (!n) return null; }
  return n;
}
export function cleanName(name) {
  const s = String(name ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!s) fail(400, 'bad_name', 'Give it a name.');
  if (s.includes('/')) fail(400, 'bad_name', 'A name cannot contain a slash.');
  if (s === '.' || s === '..') fail(400, 'bad_name', 'That name is reserved.');
  if (Buffer.byteLength(s) > 240) fail(400, 'bad_name', 'That name is too long.');
  return s;
}
const taken = (userId, parentId, name, except) => q('SELECT id FROM nodes WHERE user_id = ? AND parent_id = ? AND name = ? COLLATE NOCASE AND trashed_at IS NULL AND id <> ?').get(userId, parentId, name, except || '');
export function freeName(userId, parentId, name, except) {
  if (!taken(userId, parentId, name, except)) return name;
  const ext = extname(name); const base = ext ? name.slice(0, -ext.length) : name; const m = /^(.*) (\d+)$/.exec(base); const stem = m ? m[1] : base; let i = m ? Number(m[2]) + 1 : 2;
  while (taken(userId, parentId, `${stem} ${i}${ext}`, except)) i++;
  return `${stem} ${i}${ext}`;
}
const listeners = [];
/** fn({ userId, verb: 'created'|'changed'|'renamed'|'moved'|'trashed'|'restored'|'destroyed', node }) */
export const onFile = (fn) => listeners.push(fn);
export function changed(userId, verb, n, from, extra = {}) {
  const node = view(n);
  live.send(userId, { type: 'files', verb, node, ...extra }, from);
  for (const fn of listeners) { try { fn({ userId, verb, node, ...extra }); } catch (e) { console.error('file listener', e); } }
}
const textIn = (v, out = [], d = 0) => { if (typeof v === 'string') { if (v.length < 20000 && !v.startsWith('data:')) out.push(v.replace(/<[^>]+>/g, ' ')); } else if (v && typeof v === 'object' && d < 12) for (const x of Object.values(v)) textIn(x, out, d + 1); return out; };
// The row in the full text table has the rowid of its node, so taking it out does not read the whole table.
const unindex = (id) => q('DELETE FROM files_fts WHERE rowid = (SELECT rowid FROM nodes WHERE id = ?)').run(id);
export function index(n) {
  unindex(n.id);
  if (n.trashed_at || !n.parent_id) return;
  let body = '';
  if (n.kind === 'file' && n.blob && isText(n.mime) && n.size < 3e6) { try { const t = readBlob(n.blob).toString('utf8'); body = n.mime.includes('json') ? textIn(json(t, '')).join('\n').slice(0, 400000) : t.slice(0, 400000); } catch {} }
  q('INSERT INTO files_fts (rowid, node_id, user_id, name, body) VALUES ((SELECT rowid FROM nodes WHERE id = ?),?,?,?,?)').run(n.id, n.id, n.user_id, `${n.name} ${json(n.tags, []).join(' ')}`, body);
}
const touch = (id) => q('UPDATE nodes SET modified_at = ? WHERE id = ?').run(now(), id);

export const children = (userId, id) => q('SELECT * FROM nodes WHERE user_id = ? AND parent_id = ? AND trashed_at IS NULL ORDER BY name COLLATE NOCASE').all(userId, id);
export function mkdir(userId, parentId, name, from, quiet) {
  const p = need(userId, parentId, 'folder'); if (p.trashed_at) fail(400, 'in_trash', 'That folder is in the Trash.'); name = cleanName(name);
  if (taken(userId, p.id, name)) fail(409, 'exists', `There is already something called “${name}” here.`);
  const id = uid(); q("INSERT INTO nodes (id, user_id, parent_id, name, kind, created_at, modified_at) VALUES (?,?,?,?,'folder',?,?)").run(id, userId, p.id, name, now(), now());
  const n = row(userId, id); index(n); if (!quiet) changed(userId, 'created', n, from); return n;
}
export function ensure(userId, path, from) {
  let n = rootOf(userId);
  for (const part of String(path).split('/').filter(Boolean)) {
    const next = q('SELECT * FROM nodes WHERE user_id = ? AND parent_id = ? AND name = ? COLLATE NOCASE AND trashed_at IS NULL').get(userId, n.id, part);
    if (next && next.kind !== 'folder') fail(409, 'exists', `“${part}” is a file, not a folder.`);
    n = next || mkdir(userId, n.id, part, from);
  }
  return n;
}
/** Put new content in the cabinet. blob = { hash, size } from saveBuffer / saveStream. */
export function create(userId, parentId, name, blob, { onConflict = 'rename', mime, meta, from, quiet } = {}) {
  const p = need(userId, parentId, 'folder'); if (p.trashed_at) fail(400, 'in_trash', 'That folder is in the Trash.'); name = cleanName(name);
  return tx(() => {
    const there = taken(userId, p.id, name);
    if (there && onConflict === 'fail') fail(409, 'exists', `There is already something called “${name}” here.`);
    if (there && onConflict === 'replace') { const old = row(userId, there.id); if (old.kind !== 'file') fail(409, 'exists', `“${name}” is a folder.`); return write(userId, old.id, blob, { from, keep: true }); }
    if (there) name = freeName(userId, p.id, name);
    const id = uid();
    q("INSERT INTO nodes (id, user_id, parent_id, name, kind, mime, size, blob, meta, created_at, modified_at) VALUES (?,?,?,?,'file',?,?,?,?,?,?)").run(id, userId, p.id, name, mime || mimeFor(name), blob.size, blob.hash, JSON.stringify(meta || {}), now(), now());
    const n = row(userId, id); index(n); if (!quiet) changed(userId, 'created', n, from); return n;
  });
}
export function write(userId, id, blob, { rev, from, keep } = {}) {
  const n = need(userId, id, 'file'); if (n.trashed_at) fail(400, 'in_trash', 'That file is in the Trash.');
  if (rev !== undefined && Number(rev) !== n.rev) fail(409, 'conflict', 'This file was saved somewhere else in the meantime.', { node: view(n) });
  if (n.blob === blob.hash) return n;
  return tx(() => {
    // Keep the old content as an earlier copy, unless it only existed for a few seconds of typing.
    // Somebody who types for an hour saves every second: then one copy every three minutes is kept.
    const lived = now() - n.modified_at; const lastKept = q('SELECT MAX(saved_at) at FROM versions WHERE node_id = ?').get(n.id).at ?? n.created_at;
    if (n.size > 0 && (keep || lived > 30000 || now() - lastKept > 180000 || blob.size < n.size * 0.7)) {
      q('INSERT OR REPLACE INTO versions (node_id, rev, blob, size, mime, saved_at) VALUES (?,?,?,?,?,?)').run(n.id, n.rev, n.blob, n.size, n.mime, n.modified_at);
      const c = q('SELECT COUNT(*) c FROM versions WHERE node_id = ?').get(n.id).c;
      if (c > MAX_VERSIONS) q('DELETE FROM versions WHERE node_id = ? AND rev IN (SELECT rev FROM versions WHERE node_id = ? ORDER BY rev LIMIT ?)').run(n.id, n.id, c - MAX_VERSIONS);
    }
    q('UPDATE nodes SET blob = ?, size = ?, rev = rev + 1, modified_at = ? WHERE id = ?').run(blob.hash, blob.size, now(), n.id);
    const m = row(userId, n.id); index(m); changed(userId, 'changed', m, from); return m;
  });
}
const inside = (userId, id, folderId) => { let c = row(userId, folderId); let g = 0; while (c && g++ < 200) { if (c.id === id) return true; c = c.parent_id ? row(userId, c.parent_id) : null; } return false; };
export function update(userId, id, b, from) {
  const n = need(userId, id); if (!n.parent_id) fail(400, 'root', 'The cabinet itself cannot be changed.');
  if (n.trashed_at) fail(400, 'in_trash', 'Restore it first.');
  let verb = 'updated'; const old = pathOf(n);
  tx(() => {
    let parent = n.parent_id; let name = n.name;
    if (b.parentId !== undefined) { const p = need(userId, b.parentId, 'folder'); if (p.trashed_at) fail(400, 'in_trash', 'That folder is in the Trash.'); if (n.kind === 'folder' && inside(userId, n.id, p.id)) fail(400, 'loop', 'A folder cannot go inside itself.'); parent = p.id; }
    if (b.name !== undefined) name = cleanName(b.name);
    if (parent !== n.parent_id || name !== n.name) {
      if (taken(userId, parent, name, n.id)) { if (b.onConflict === 'rename') name = freeName(userId, parent, name, n.id); else fail(409, 'exists', `There is already something called “${name}” there.`); }
      verb = parent !== n.parent_id ? 'moved' : 'renamed';
      q('UPDATE nodes SET parent_id = ?, name = ?, mime = CASE WHEN kind = \'file\' THEN ? ELSE mime END WHERE id = ?').run(parent, name, extname(name) !== extname(n.name) ? mimeFor(name) : n.mime, n.id);
    }
    if (b.starred !== undefined) q('UPDATE nodes SET starred = ? WHERE id = ?').run(b.starred ? 1 : 0, n.id);
    if (Array.isArray(b.tags)) q('UPDATE nodes SET tags = ? WHERE id = ?').run(JSON.stringify([...new Set(b.tags.map((t) => String(t).trim()).filter(Boolean))].slice(0, 40)), n.id);
    if (b.meta && typeof b.meta === 'object') { const meta = { ...json(n.meta, {}), ...b.meta }; for (const k of Object.keys(meta)) if (meta[k] === null) delete meta[k]; const s = JSON.stringify(meta); if (s.length > 64000) fail(413, 'too_large', 'Too many details on this file.'); q('UPDATE nodes SET meta = ? WHERE id = ?').run(s, n.id); }
    index(row(userId, n.id));
  });
  const m = row(userId, n.id); changed(userId, verb, m, from, { oldPath: old, oldParentId: n.parent_id }); return m;
}
export function copy(userId, id, parentId, from, name) {
  const n = need(userId, id); if (n.trashed_at) fail(400, 'in_trash', 'Restore it first.'); const p = need(userId, parentId || n.parent_id, 'folder'); if (p.trashed_at) fail(400, 'in_trash', 'That folder is in the Trash.');
  if (n.kind === 'folder' && inside(userId, n.id, p.id)) fail(400, 'loop', 'A folder cannot be copied into itself.');
  return tx(() => {
    const go = (src, pid, nm) => {
      const nid = uid();
      q('INSERT INTO nodes (id, user_id, parent_id, name, kind, mime, size, blob, tags, meta, created_at, modified_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(nid, userId, pid, nm, src.kind, src.mime, src.size, src.blob, src.tags, src.meta, now(), now());
      if (src.kind === 'folder') for (const k of q('SELECT * FROM nodes WHERE parent_id = ? AND user_id = ? AND trashed_at IS NULL').all(src.id, userId)) go(k, nid, k.name);
      index(row(userId, nid)); return nid;
    };
    const same = p.id === n.parent_id; const ext = n.kind === 'file' ? extname(n.name) : '';
    const want = name ? cleanName(name) : same ? `${ext ? n.name.slice(0, -ext.length) : n.name} copy${ext}` : n.name;
    const m = row(userId, go(n, p.id, freeName(userId, p.id, want))); changed(userId, 'created', m, from); return m;
  });
}
export const below = (userId, id) => q('WITH RECURSIVE t(id) AS (SELECT id FROM nodes WHERE id = ? AND user_id = ? UNION ALL SELECT n.id FROM nodes n JOIN t ON n.parent_id = t.id) SELECT n.* FROM nodes n JOIN t ON n.id = t.id').all(id, userId);
export function trash(userId, id, from) {
  const n = need(userId, id); if (!n.parent_id) fail(400, 'root', 'The cabinet itself cannot be thrown away.'); if (n.trashed_at) return n;
  const p = pathOf(n); const t = now();
  tx(() => { for (const k of below(userId, n.id)) if (!k.trashed_at) { q('UPDATE nodes SET trashed_at = ?, trash_root = ? WHERE id = ?').run(t, k.id === n.id ? 1 : 0, k.id); unindex(k.id); } q('UPDATE nodes SET trash_path = ? WHERE id = ?').run(p, n.id); });
  const m = row(userId, n.id); changed(userId, 'trashed', m, from); return m;
}
export function restore(userId, id, from) {
  const n = need(userId, id); if (!n.trashed_at) return n;
  tx(() => {
    let p = row(userId, n.parent_id);
    // The old folder is gone: make it again, or use the cabinet itself when something else has its name now.
    if (!p || p.trashed_at) { try { p = ensure(userId, String(n.trash_path || '/').split('/').slice(0, -1).join('/'), from); } catch { p = rootOf(userId); } }
    const name = freeName(userId, p.id, n.name, n.id); const t = n.trashed_at;
    for (const k of below(userId, n.id)) if (k.id !== n.id && k.trashed_at === t) q('UPDATE nodes SET trashed_at = NULL, trash_root = 0, trash_path = NULL WHERE id = ?').run(k.id);
    q('UPDATE nodes SET parent_id = ?, name = ?, trashed_at = NULL, trash_root = 0, trash_path = NULL WHERE id = ?').run(p.id, name, n.id);
    for (const k of below(userId, n.id)) index(k);
  });
  const m = row(userId, n.id); changed(userId, 'restored', m, from); return m;
}
export function destroy(userId, id, from) {
  const n = need(userId, id); if (!n.parent_id) fail(400, 'root', 'The cabinet itself cannot be removed.');
  const v = view(n);
  tx(() => {
    // Something inside that was thrown away on its own is its own line in the Trash: it stays there.
    for (const k of below(userId, n.id)) if (k.id !== n.id && k.trash_root) q("UPDATE nodes SET parent_id = 'gone' WHERE id = ?").run(k.id);
    for (const k of below(userId, n.id)) { unindex(k.id); q('DELETE FROM nodes WHERE id = ?').run(k.id); }
  });
  live.send(userId, { type: 'files', verb: 'destroyed', node: v }, from); for (const fn of listeners) { try { fn({ userId, verb: 'destroyed', node: v }); } catch {} }
}
/** Remove contents nobody points to any more. */
export function sweep() {
  const used = new Set(q('SELECT DISTINCT blob FROM nodes WHERE blob IS NOT NULL UNION SELECT DISTINCT blob FROM versions').all().map((r) => r.blob)); let n = 0;
  for (const d of readdirSync(join(DATA_DIR, 'blobs')).filter((x) => /^[0-9a-f]{2}$/.test(x))) for (const f of readdirSync(join(DATA_DIR, 'blobs', d))) { const p = join(DATA_DIR, 'blobs', d, f); if (!used.has(f) && !extraBlobs.some((has) => has(f)) && now() - statSync(p).mtimeMs > 3600000) { unlinkSync(p); n++; } }
  for (const f of readdirSync(join(DATA_DIR, 'tmp'))) { const p = join(DATA_DIR, 'tmp', f); if (now() - statSync(p).mtimeMs > 24 * 3600000) unlinkSync(p); } // uploads that broke off
  return n;
}
/** Take away these contents at once, unless somebody still has them (a deleted account leaves nothing behind). */
export function dropBlobs(hashes) {
  let n = 0;
  for (const h of new Set(hashes)) { if (!h || q('SELECT 1 FROM nodes WHERE blob = ? LIMIT 1').get(h) || q('SELECT 1 FROM versions WHERE blob = ? LIMIT 1').get(h) || extraBlobs.some((has) => has(h))) continue; try { unlinkSync(blobPath(h)); n++; } catch {} }
  return n;
}
const extraBlobs = [];
/** Routes that keep blobs outside the cabinet (letters, chat) register fn(hash) => boolean here. */
export const keepBlobs = (fn) => extraBlobs.push(fn);
const tidy = () => { try { sweep(); } catch (e) { console.error('sweep', e); } };
setTimeout(tidy, 60000).unref(); setInterval(tidy, 6 * 3600000).unref();
// The full text table is keyed by the rowid of the node since version 1: build it again once for older data.
if (q('PRAGMA user_version').get().user_version < 1) tx(() => { db.exec('DELETE FROM files_fts'); for (const n of q('SELECT * FROM nodes WHERE trashed_at IS NULL').all()) index(n); db.exec('PRAGMA user_version = 1'); });

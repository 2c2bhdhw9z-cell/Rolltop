// The account as a whole: what takes room, take everything with you, close the account, and what this program is.
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { db, q, now, tx, json } from '../db.js';
import { fail } from '../http.js';
import { live } from '../live.js';
import { publicUser, confirmPassword, endCookie } from '../auth.js';
import * as F from '../files.js';
import { zipStream } from './zip.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const version = json(readFileSync(join(root, 'package.json'), 'utf8'), {}).version || '0';
const MAX_ZIP = 3.5e9;
const KIND = (mime) => { const m = mime || ''; return m.startsWith('image/') ? 'pictures' : m.startsWith('audio/') ? 'sound' : m.startsWith('video/') ? 'video' : /^text\/|json|pdf|document|sheet|presentation|epub|rtf/.test(m) ? 'documents' : 'other'; };

// ---- everything that belongs to one person, whatever app put it there
const SKIP = new Set(['users', 'sessions', 'nodes', 'versions', 'records', 'settings', 'files_fts', 'desk_state', 'chat_members', 'chat_messages', 'chat_reactions', 'letter_boxes']); // conversations and letters add themselves
/** Tables of all routes that have a column for the person, found when they are needed: a new route is in the export from its first day. */
function ownTables() {
  const out = [];
  for (const { name } of q("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'files_fts%' ORDER BY name").all()) {
    if (SKIP.has(name) || !/^[a-z_0-9]+$/.test(name)) continue;
    const cols = db.prepare(`PRAGMA table_info(${name})`).all().map((c) => c.name); if (cols.includes('user_id')) out.push({ name, cols });
  }
  return out;
}
const HIDE = new Set(['user_id', 'token', 'pass', 'blob']);
const JSONISH = /^(args|data|state|tags|meta|a_ref|b_ref|refs|to|cc|labels|options|rule|value)$/;
const clean = (r) => Object.fromEntries(Object.entries(r).filter(([k]) => !HIDE.has(k)).map(([k, v]) => [k, typeof v === 'string' && JSONISH.test(k) ? json(v, v) : v instanceof Uint8Array ? undefined : /_at$|^at$/.test(k) && Number.isFinite(v) ? new Date(v).toISOString() : v]));
const file = (name, value) => ({ name, at: now(), data: Buffer.from(typeof value === 'string' ? value : JSON.stringify(value, null, 2), 'utf8') });

const exporters = [];
/** Routes whose tables do not have a user_id column add their part here: fn(userId) => [{ name: 'Letters/letters.json', value } | { name, blob, size, mime, at }] */
export const addToExport = (fn) => exporters.push(fn);

function collectAll(user, copies) {
  const id = user.id; const out = []; const used = new Set(); let total = 0;
  const free = (name) => { let n = name; for (let i = 2; used.has(n.toLowerCase()); i++) n = `${name.slice(0, name.length - extname(name).length)} ${i}${extname(name)}`; used.add(n.toLowerCase()); return n; };
  const put = (e) => { total += e.size || 0; if (total > MAX_ZIP) fail(413, 'too_large', 'This is more than 3.5 GB. Download the biggest files one by one in Files first.'); if (out.length > 60000) fail(413, 'too_large', 'These are more than 60,000 files. Download some folders one by one in Files first.'); out.push(e); };
  const walk = (n, name) => {
    if (n.kind === 'folder') { put({ name: `${name}/`, at: n.modified_at }); for (const k of F.children(id, n.id)) walk(k, `${name}/${k.name}`); return; }
    put({ name, at: n.modified_at, size: n.size, blob: n.blob, mime: n.mime });
    if (copies) for (const v of q('SELECT * FROM versions WHERE node_id = ? ORDER BY rev').all(n.id)) put({ name: free(`Earlier copies${name.slice('Cabinet'.length)}/${new Date(v.saved_at).toISOString().slice(0, 16).replace('T', ' ').replace(':', '.')}${extname(n.name)}`), at: v.saved_at, size: v.size, blob: v.blob, mime: v.mime || n.mime });
  };
  walk(F.rootOf(id), 'Cabinet');
  for (const n of q("SELECT * FROM nodes WHERE user_id = ? AND trashed_at IS NOT NULL AND kind = 'file' ORDER BY trashed_at").all(id)) put({ name: free(`Trash/${n.name}`), at: n.modified_at, size: n.size, blob: n.blob, mime: n.mime });
  const cols = new Map(); for (const r of q('SELECT * FROM records WHERE user_id = ? ORDER BY collection, created_at, rowid').iterate(id)) { if (!cols.has(r.collection)) cols.set(r.collection, []); cols.get(r.collection).push({ id: r.id, ...json(r.data, {}), createdAt: r.created_at, updatedAt: r.updated_at }); }
  for (const [name, items] of cols) put(file(`Data/${name}.json`, items));
  for (const t of ownTables()) { const rows = q(`SELECT * FROM ${t.name} WHERE user_id = ?`).all(id); if (rows.length) put(file(`Data/${t.name}.json`, rows.map(clean))); }
  for (const fn of exporters) for (const e of fn(id)) put(e.blob ? { ...e, name: free(e.name) } : file(free(e.name), e.value));
  put(file('Data/settings.json', Object.fromEntries(q('SELECT key, value FROM settings WHERE user_id = ? ORDER BY key').all(id).map((r) => [r.key, json(r.value, null)]))));
  const layout = q('SELECT state FROM desk_state WHERE user_id = ?').get(id); if (layout) put(file('Data/desk.json', json(layout.state, null)));
  const { picture, ...me } = publicUser(user); put(file('Data/account.json', { ...me, createdAt: new Date(me.createdAt).toISOString() }));
  const pic = /^data:image\/(\w+);base64,(.+)$/.exec(picture || ''); if (pic) put({ name: `Data/picture.${pic[1] === 'jpeg' ? 'jpg' : pic[1]}`, at: now(), data: Buffer.from(pic[2], 'base64') });
  put(file('Read me.txt', `Everything ${user.display_name} (${user.username}) had on this Rolltop desk, taken out on ${new Date().toUTCString()}.\n\nCabinet: your files in their folders.\n${copies ? 'Earlier copies: what those files looked like before, by the time each copy was saved (UTC).\n' : ''}Trash: what you had thrown away but not removed for good.\nData: what the apps keep outside of files (tasks, events, settings, daybook and so on), as JSON, a text format most programs can read.\n\nYour password is not in here: the desk only keeps a scrambled form that cannot be turned back.\n`));
  return out;
}

export default function account(app) {
  const me = (ctx) => ctx.user.id;
  app.get('/api/account/storage', (ctx) => {
    const id = me(ctx); const kinds = { documents: { files: 0, bytes: 0 }, pictures: { files: 0, bytes: 0 }, sound: { files: 0, bytes: 0 }, video: { files: 0, bytes: 0 }, other: { files: 0, bytes: 0 } };
    for (const r of q("SELECT mime, COUNT(*) files, SUM(size) bytes FROM nodes WHERE user_id = ? AND kind = 'file' AND trashed_at IS NULL GROUP BY mime").all(id)) { const k = kinds[KIND(r.mime)]; k.files += r.files; k.bytes += r.bytes; }
    const trash = q("SELECT COUNT(*) files, COALESCE(SUM(size),0) bytes FROM nodes WHERE user_id = ? AND kind = 'file' AND trashed_at IS NOT NULL").get(id);
    const copies = q('SELECT COUNT(*) files, COALESCE(SUM(v.size),0) bytes FROM versions v JOIN nodes n ON n.id = v.node_id WHERE n.user_id = ?').get(id);
    const old = q('SELECT COUNT(*) files, COALESCE(SUM(v.size),0) bytes FROM versions v JOIN nodes n ON n.id = v.node_id WHERE n.user_id = ? AND v.saved_at < ?').get(id, now() - 30 * 86400000);
    const data = q('SELECT COUNT(*) files, COALESCE(SUM(LENGTH(data)),0) bytes FROM records WHERE user_id = ?').get(id);
    const biggest = q("SELECT * FROM nodes WHERE user_id = ? AND kind = 'file' AND trashed_at IS NULL AND size > 0 ORDER BY size DESC LIMIT 12").all(id).map(F.view);
    return { kinds, trash, copies, oldCopies: old, records: data, biggest };
  });
  app.post('/api/account/copies/clear', async (ctx) => {
    const b = await ctx.json(); const days = Number(b.olderThanDays); if (!Number.isFinite(days) || days < 0) fail(400, 'invalid', 'Say how old the copies must be.'); const at = now() - days * 86400000;
    const gone = q('SELECT v.node_id, v.rev, v.blob, v.size FROM versions v JOIN nodes n ON n.id = v.node_id WHERE n.user_id = ? AND v.saved_at <= ?').all(me(ctx), at);
    tx(() => { for (const v of gone) q('DELETE FROM versions WHERE node_id = ? AND rev = ?').run(v.node_id, v.rev); }); F.dropBlobs(gone.map((v) => v.blob));
    return { removed: gone.length, bytes: gone.reduce((s, v) => s + v.size, 0) };
  });
  app.get('/api/account/export', async (ctx) => {
    const entries = collectAll(ctx.user, ctx.query.get('copies') === '1'); const d = new Date(); const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    ctx.res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="rolltop-${ctx.user.username}-${day}.zip"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    await pipeline(Readable.from(zipStream(entries)), ctx.res);
  });
  app.post('/api/account/delete', async (ctx) => {
    const b = await ctx.json(); const u = ctx.user; if (u.username.toLowerCase() === 'demo') fail(403, 'demo', 'The demo desk is shared, so it cannot be deleted. Create an account of your own to try this.');
    await confirmPassword(ctx, b.password);
    const sessions = q('SELECT id FROM sessions WHERE user_id = ?').all(u.id).map((s) => s.id); const blobs = q('SELECT blob FROM nodes WHERE user_id = ? AND blob IS NOT NULL UNION SELECT v.blob FROM versions v JOIN nodes n ON n.id = v.node_id WHERE n.user_id = ? UNION SELECT f.blob FROM letter_files f JOIN letter_boxes b ON b.letter_id = f.letter_id WHERE b.user_id = ? UNION SELECT f.blob FROM chat_files f JOIN chat_messages m ON m.id = f.message_id JOIN chat_members c ON c.room_id = m.room_id WHERE c.user_id = ?').all(u.id, u.id, u.id, u.id).map((r) => r.blob);
    for (const id of sessions) live.dropSession(id, 'signed-out');
    tx(() => { q('DELETE FROM files_fts WHERE user_id = ?').run(u.id); q('DELETE FROM users WHERE id = ?').run(u.id); });
    F.dropBlobs(blobs); endCookie(ctx); live.all({ type: 'users' }); return { ok: true };
  });
  app.get('/api/about', () => { const p = join(root, 'CREDITS.md'); return { version, node: process.versions.node, credits: existsSync(p) ? readFileSync(p, 'utf8').slice(0, 200000) : '' }; });
}

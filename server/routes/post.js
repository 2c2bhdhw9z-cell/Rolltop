// The post: letters between the people of this desk. A letter is stored once; every person has their own copy of the envelope
// (folder, star, labels, read), and the id of that envelope is the only id anybody outside ever sees.
import { db, q, uid, now, tx, json } from '../db.js';
import { fail, notFound } from '../http.js';
import { live } from '../live.js';
import { userById } from '../auth.js';
import { sendBlob } from './files.js';
import { notify, unnotify } from './notices.js';
import { provide } from './search.js';
import { addToExport } from './account.js';
import { take, check, saveCopy, fileView, guardTable } from '../enclosures.js';
import { text, idList, int, fold, setting, scheduler } from '../lib.js';

db.exec(`
CREATE TABLE IF NOT EXISTS letters (
  n INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, thread_id TEXT NOT NULL, from_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  subject TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', to_ids TEXT NOT NULL DEFAULT '[]', cc_ids TEXT NOT NULL DEFAULT '[]', bcc_ids TEXT NOT NULL DEFAULT '[]',
  state TEXT NOT NULL, send_at INTEGER, scheduled INTEGER NOT NULL DEFAULT 0, sent_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS letters_due ON letters(send_at) WHERE state = 'held';
CREATE INDEX IF NOT EXISTS letters_thread ON letters(thread_id);
CREATE TABLE IF NOT EXISTS letter_boxes (
  id TEXT PRIMARY KEY, letter_id TEXT NOT NULL REFERENCES letters(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, side TEXT NOT NULL,
  folder TEXT NOT NULL, back TEXT, read INTEGER NOT NULL DEFAULT 0, starred INTEGER NOT NULL DEFAULT 0, labels TEXT NOT NULL DEFAULT '[]', at INTEGER NOT NULL, UNIQUE (letter_id, user_id, side));
CREATE INDEX IF NOT EXISTS letter_boxes_user ON letter_boxes(user_id, folder, at);
CREATE TABLE IF NOT EXISTS letter_files (
  id TEXT PRIMARY KEY, letter_id TEXT NOT NULL REFERENCES letters(id) ON DELETE CASCADE, name TEXT NOT NULL, mime TEXT, size INTEGER NOT NULL, blob TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS letter_files_letter ON letter_files(letter_id);
CREATE INDEX IF NOT EXISTS letter_files_blob ON letter_files(blob);
CREATE VIRTUAL TABLE IF NOT EXISTS letters_fts USING fts5(subject, body, files, tokenize='unicode61 remove_diacritics 2', prefix='2 3');
-- When nobody has a copy any more (deleted for good, or the account was closed) the letter is really gone, also from the index.
CREATE TRIGGER IF NOT EXISTS letter_unread AFTER DELETE ON letter_boxes WHEN NOT EXISTS (SELECT 1 FROM letter_boxes WHERE letter_id = OLD.letter_id) BEGIN DELETE FROM letters WHERE id = OLD.letter_id; END;
CREATE TRIGGER IF NOT EXISTS letter_unfind AFTER DELETE ON letters BEGIN DELETE FROM letters_fts WHERE rowid = OLD.n; END;
`);
guardTable('letter_files');
const HOLD = Number(process.env.ROLLTOP_HOLD_MS) || 10000; // shorter in the tests
const FOLDERS = ['inbox', 'drafts', 'outbox', 'sent', 'archive', 'trash'];
const JOIN = 'SELECT b.id AS box, b.side, b.folder, b.back, b.read, b.starred, b.labels, b.at, b.user_id, l.* FROM letter_boxes b JOIN letters l ON l.id = b.letter_id';
const person = (id) => { const u = userById(id); return u ? { id: u.id, username: u.username, displayName: u.display_name, colour: u.colour } : { id, username: '', displayName: 'Somebody who left', colour: 'ink' }; };
const list = (s) => { const v = json(s, []); return Array.isArray(v) ? v : []; };
const filesOf = (letterId) => q('SELECT * FROM letter_files WHERE letter_id = ? ORDER BY rowid').all(letterId);
// Signs that were written on purpose (\*) stay, those of the formatting go.
const keepSigns = (s) => s.replace(/\\([!-/:-@[-`{-~])/g, (_, c) => String.fromCharCode(0xe000 + c.charCodeAt(0))); const freeSigns = (s) => s.replace(/[\ue021-\ue07e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xe000));
const plain = (s) => freeSigns(plainOut(keepSigns(s)));
const plainOut = (s) => s.replace(/<(https?:[^>\s]+)>/g, '$1').replace(/```[\s\S]*?```/g, ' ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^[>#\s*-]+/gm, '').replace(/[*_`~]+/g, '').replace(/\s+/g, ' ').trim();

/** What this person may see of the letter. Blind copies are known to the sender only. */
function view(r, full) {
  const sender = r.side === 'out'; const to = list(r.to_ids); const cc = list(r.cc_ids);
  return {
    id: r.box, threadId: r.thread_id, folder: r.folder, side: r.side, state: r.state, from: person(r.from_id), to: to.map(person), cc: cc.map(person), ...(sender ? { bcc: list(r.bcc_ids).map(person) } : !to.includes(r.user_id) && !cc.includes(r.user_id) ? { blind: true } : {}),
    subject: r.subject, preview: plain(r.body.slice(0, 1200)).slice(0, 180), ...(full ? { body: r.body } : {}), files: filesOf(r.id).map(fileView), read: !!r.read, starred: !!r.starred, labels: list(r.labels), at: r.at, sentAt: r.sent_at,
    ...(r.state === 'held' ? { sendAt: r.send_at, scheduled: !!r.scheduled } : {}), ...(r.state === 'draft' ? { updatedAt: r.updated_at } : {}),
  };
}
const boxOf = (userId, id) => q(`${JOIN} WHERE b.id = ? AND b.user_id = ?`).get(String(id), userId) || notFound('That letter');
const again = (r) => q(`${JOIN} WHERE b.id = ?`).get(r.box);
const tell = (userId, event, ids, from) => live.send(userId, { type: 'post', event, ...(ids ? { ids } : {}) }, from);
const index = (letterId) => { const l = q('SELECT * FROM letters WHERE id = ?').get(letterId); q('DELETE FROM letters_fts WHERE rowid = ?').run(l.n); q('INSERT INTO letters_fts (rowid, subject, body, files) VALUES (?,?,?,?)').run(l.n, l.subject, l.body, filesOf(letterId).map((f) => f.name).join(' ')); };
const burn = (r) => q('DELETE FROM letter_boxes WHERE id = ?').run(r.box); // one copy less

// ---- writing
const recipients = (v, name) => { if (v === undefined) return undefined; const ids = idList(v, 200); for (const id of ids) if (!userById(id)) fail(400, 'unknown_person', `One of the people in “${name}” has no account on this desk.`); return ids; };
/** Files from the cabinet, and files of letters this person can read (forwarding). */
function enclosed(userId, b) {
  const out = take(userId, b.attachments); for (const id of b.fromLetters === undefined ? [] : idList(b.fromLetters, 100)) { const f = fileFor(userId, id); out.push({ name: f.name, mime: f.mime, size: f.size, blob: f.blob }); } return out;
}
function saveDraft(userId, b, r) {
  if (r && r.state !== 'draft') fail(409, 'not_draft', 'This letter is already on its way.'); if (r?.folder === 'trash') fail(400, 'in_trash', 'Take it out of the Trash first.');
  const to = recipients(b.to, 'To'); const cc = recipients(b.cc, 'Copy'); const bcc = recipients(b.bcc, 'Blind copy'); const files = enclosed(userId, b);
  if (b.body !== undefined && (typeof b.body !== 'string' || b.body.length > 500000)) fail(413, 'too_large', 'That letter is too long.'); const subject = b.subject === undefined ? r?.subject ?? '' : text(b.subject, 300, 'The subject').replace(/\s+/g, ' ');
  return tx(() => {
    if (!r) {
      const id = uid(); const box = uid(); const old = b.replyTo ? boxOf(userId, b.replyTo) : null;
      q("INSERT INTO letters (id, thread_id, from_id, state, created_at, updated_at) VALUES (?,?,?,'draft',?,?)").run(id, old ? old.thread_id : id, userId, now(), now()); q("INSERT INTO letter_boxes (id, letter_id, user_id, side, folder, read, at) VALUES (?,?,?,'out','drafts',1,?)").run(box, id, userId, now()); r = again({ box });
    }
    q('UPDATE letters SET to_ids = ?, cc_ids = ?, bcc_ids = ?, subject = ?, body = ?, updated_at = ? WHERE id = ?').run(to ? JSON.stringify(to) : r.to_ids, cc ? JSON.stringify(cc) : r.cc_ids, bcc ? JSON.stringify(bcc) : r.bcc_ids, subject, b.body === undefined ? r.body : b.body.replace(/\u0000/g, ''), now(), r.id);
    if (b.removeFiles !== undefined) for (const id of idList(b.removeFiles, 100)) q('DELETE FROM letter_files WHERE id = ? AND letter_id = ?').run(id, r.id);
    check([...filesOf(r.id), ...files]); for (const f of files) q('INSERT INTO letter_files (id, letter_id, name, mime, size, blob) VALUES (?,?,?,?,?,?)').run(uid(), r.id, f.name, f.mime, f.size, f.blob);
    q('UPDATE letter_boxes SET at = ? WHERE id = ?').run(now(), r.box); index(r.id); return again(r);
  });
}

// ---- delivery
const MATCH = { from: (l) => { const u = userById(l.from_id); return u ? `${u.username} ${u.display_name}` : ''; }, subject: (l) => l.subject, body: (l) => l.body };
function applyRules(userId, l) {
  const out = { folder: 'inbox', read: 0, starred: 0, labels: [] }; const rules = setting(userId, 'post.rules', []); if (!Array.isArray(rules)) return out;
  for (const r of rules.slice(0, 200)) { const has = typeof r?.has === 'string' ? fold(r.has).trim() : ''; if (!has || r.off || !Object.hasOwn(MATCH, r.field) || !fold(MATCH[r.field](l)).includes(has)) continue; const t = r.then && typeof r.then === 'object' ? r.then : {}; if (typeof t.label === 'string' && t.label.trim()) out.labels.push(t.label.trim().slice(0, 40)); if (t.star) out.starred = 1; if (t.archive) out.folder = 'archive'; if (t.read) out.read = 1; }
  out.labels = [...new Set(out.labels)]; return out;
}
function deliverDue() {
  for (;;) {
    const l = q("SELECT * FROM letters WHERE state = 'held' AND send_at <= ? ORDER BY send_at LIMIT 1").get(now()); if (!l) return; const got = [];
    try { tx(() => {
      const t = now(); q("UPDATE letters SET state = 'sent', sent_at = ? WHERE id = ?").run(t, l.id); q("UPDATE letter_boxes SET folder = CASE WHEN folder = 'outbox' THEN 'sent' ELSE folder END, at = ? WHERE letter_id = ? AND side = 'out'").run(t, l.id);
      for (const id of new Set([...list(l.to_ids), ...list(l.cc_ids), ...list(l.bcc_ids)])) { if (!userById(id)) continue; const r = applyRules(id, l); const box = uid(); q("INSERT INTO letter_boxes (id, letter_id, user_id, side, folder, read, starred, labels, at) VALUES (?,?,?,'in',?,?,?,?,?)").run(box, l.id, id, r.folder, r.read, r.starred, JSON.stringify(r.labels), t); got.push({ id, box, ...r }); }
    }); } catch (e) { console.error('letter', e); q('UPDATE letters SET send_at = ? WHERE id = ?').run(now() + 60000, l.id); continue; } // the others must not wait for it
    if (l.from_id) tell(l.from_id, 'sent', q("SELECT id FROM letter_boxes WHERE letter_id = ? AND side = 'out'").all(l.id).map((x) => x.id));
    for (const g of got) { tell(g.id, 'arrived', [g.box]); if (!g.read && g.folder === 'inbox') notify(g.id, { title: `Letter from ${person(l.from_id).displayName}`, body: l.subject || plain(l.body.slice(0, 500)).slice(0, 120) || 'Without a subject', app: 'post', args: { letterId: g.box }, key: `post:${g.box}` }); }
  }
}
const wake = scheduler('post', () => q("SELECT MIN(send_at) at FROM letters WHERE state = 'held'").get().at, deliverDue);

// ---- reading and sorting
function fileFor(userId, id) { return q('SELECT f.* FROM letter_files f WHERE f.id = ? AND EXISTS (SELECT 1 FROM letter_boxes b WHERE b.letter_id = f.letter_id AND b.user_id = ?)').get(String(id), userId) || notFound('That file'); }
const home = (r) => (r.side === 'in' ? 'inbox' : r.state === 'draft' ? 'drafts' : r.state === 'held' ? 'outbox' : 'sent');
function move(r, folder) {
  if (folder === 'back') folder = r.folder === 'trash' && r.back ? r.back : home(r); // out of the Trash, to where it was
  if (!FOLDERS.includes(folder)) fail(400, 'invalid', 'There is no such folder.'); if (r.state === 'held') fail(409, 'held', 'This letter is waiting to be sent. Take it back first.');
  if (folder === 'archive' && r.state === 'draft') fail(400, 'invalid', 'A draft cannot be archived.'); if (!['archive', 'trash'].includes(folder)) folder = home(r); if (folder === r.folder) return;
  q('UPDATE letter_boxes SET folder = ?, back = ? WHERE id = ?').run(folder, folder === 'trash' ? r.folder : null, r.box); if (folder === 'trash') unnotify(r.user_id, `post:${r.box}`);
}
const cleanLabels = (v) => [...new Set(idList(v, 100).map((s) => s.trim().slice(0, 40)).filter(Boolean))].slice(0, 30);
function change(r, b) {
  if (b.folder !== undefined) move(r, b.folder);
  if (b.starred !== undefined) q('UPDATE letter_boxes SET starred = ? WHERE id = ?').run(b.starred ? 1 : 0, r.box); if (b.labels !== undefined) q('UPDATE letter_boxes SET labels = ? WHERE id = ?').run(JSON.stringify(cleanLabels(b.labels)), r.box);
  if (b.read !== undefined) { q('UPDATE letter_boxes SET read = ? WHERE id = ?').run(b.read ? 1 : 0, r.box); if (b.read) unnotify(r.user_id, `post:${r.box}`); }
}
/** All words, in the subject, the text, the names of the files or the names of the people. */
function matching(userId, query) {
  const raw = (query.normalize('NFC').match(/[\p{L}\p{N}]+/gu) || []).slice(0, 12); const words = raw.map((w) => ({ w: fold(w), n: new Set(q('SELECT rowid FROM letters_fts WHERE letters_fts MATCH ?').all(`"${w}"*`).map((x) => x.rowid)) })); const names = new Map(); const nameFor = (id) => { if (!names.has(id)) { const u = userById(id); names.set(id, u ? fold(`${u.username} ${u.display_name}`) : ''); } return names.get(id); };
  return (r) => { const who = [r.from_id, ...list(r.to_ids), ...list(r.cc_ids), ...(r.side === 'out' ? list(r.bcc_ids) : [])].map(nameFor).join(' '); return words.length > 0 && words.every((x) => x.n.has(r.n) || who.includes(x.w)); };
}

/** `from:ben to:"Ana Berg" subject:roses label:Garden has:file is:unread in:archive before:<ms> after:<ms>`: every one narrows the search. */
const IN = { inbox: 'inbox', draft: 'drafts', drafts: 'drafts', outbox: 'outbox', sent: 'sent', archive: 'archive', trash: 'trash' };
const IS = { unread: (r) => !r.read, read: (r) => !!r.read, starred: (r) => !!r.starred, draft: (r) => r.state === 'draft', sent: (r) => r.side === 'out' && r.state === 'sent', waiting: (r) => r.state === 'held' };
function operators(query) {
  const tests = []; let folder = null; const named = (ids, v) => ids.some((id) => { const u = userById(id); return !!u && fold(`${u.username} ${u.display_name}`).split(/\s+/).some((w, i, a) => a.slice(i).join(' ').startsWith(v)); });
  const rest = query.replace(/(^|\s)(from|to|subject|label|has|is|in|before|after):("[^"]*"?|\S*)/gi, (_, sp, name, raw) => {
    const v = fold(raw.replace(/"/g, '')).trim(); if (!v) return sp; const op = name.toLowerCase();
    if (op === 'from') tests.push((r) => named([r.from_id], v)); else if (op === 'to') tests.push((r) => named([...list(r.to_ids), ...list(r.cc_ids), ...(r.side === 'out' ? list(r.bcc_ids) : [])], v)); else if (op === 'subject') tests.push((r) => fold(r.subject).includes(v)); else if (op === 'label') tests.push((r) => list(r.labels).some((l) => fold(l).startsWith(v)));
    else if (op === 'has') tests.push(/^(file|files|attachment|enclosure|picture)s?$/.test(v) ? (r) => filesOf(r.id).some((f) => v.startsWith('picture') ? (f.mime || '').startsWith('image/') : true) : (r) => filesOf(r.id).some((f) => fold(f.name).includes(v))); else if (op === 'is') tests.push(Object.hasOwn(IS, v) ? IS[v] : () => false); else if (op === 'in') { if (Object.hasOwn(IN, v)) folder = IN[v]; else tests.push(() => false); }
    else if (/^\d{8,}$/.test(v)) tests.push(op === 'before' ? (r) => r.at < Number(v) : (r) => r.at >= Number(v)); return sp;
  }).trim();
  return { rest, tests, folder };
}

export default function post(app) {
  const me = (ctx) => ctx.user.id;
  app.get('/api/post/folders', (ctx) => {
    const c = Object.fromEntries(q('SELECT folder, COUNT(*) c, SUM(read = 0) u FROM letter_boxes WHERE user_id = ? GROUP BY folder').all(me(ctx)).map((r) => [r.folder, r])); const labels = new Map();
    for (const r of q("SELECT labels, read FROM letter_boxes WHERE user_id = ? AND labels <> '[]' AND folder <> 'trash'").all(me(ctx))) for (const l of list(r.labels)) { const x = labels.get(l) || { name: l, count: 0, unread: 0 }; x.count++; if (!r.read) x.unread++; labels.set(l, x); }
    return { folders: FOLDERS.map((id) => ({ id, count: c[id]?.c || 0, unread: c[id]?.u || 0 })), labels: [...labels.values()].sort((a, b) => a.name.localeCompare(b.name)), starred: q("SELECT COUNT(*) c FROM letter_boxes WHERE user_id = ? AND starred = 1 AND folder <> 'trash'").get(me(ctx)).c, unread: c.inbox?.u || 0 };
  });
  app.get('/api/post/letters', (ctx) => {
    const g = (k) => ctx.query.get(k); const limit = int(g('limit'), 50, 1, 200); const query = (g('q') || '').trim(); const ops = operators(query); const folder = ops.folder || g('folder'); const label = g('label'); const cond = ['b.user_id = ?']; const args = [me(ctx)]; if (folder && !FOLDERS.includes(folder)) fail(400, 'invalid', 'There is no such folder.');
    if (folder) { cond.push('b.folder = ?'); args.push(folder); } else cond.push("b.folder <> 'trash'"); if (g('starred')) cond.push('b.starred = 1'); if (g('unread')) cond.push('b.read = 0'); if (label) { cond.push('EXISTS (SELECT 1 FROM json_each(b.labels) j WHERE j.value = ?)'); args.push(label); }
    // `before` is the `next` of the last page: time and id, so that letters of the same moment are not lost.
    const cur = /^(\d+)-(.+)$/.exec(g('before') || ''); if (cur) { cond.push('(b.at < ? OR (b.at = ? AND b.id < ?))'); args.push(Number(cur[1]), Number(cur[1]), cur[2]); }
    const sql = `${JOIN} WHERE ${cond.join(' AND ')} ORDER BY b.at DESC, b.id DESC`; let rows;
    if (query) { const words = ops.rest ? matching(me(ctx), ops.rest) : () => ops.tests.length > 0 || !!ops.folder; const fits = (r) => ops.tests.every((t) => t(r)) && words(r); rows = []; for (const r of q(sql).iterate(...args)) if (fits(r)) { rows.push(r); if (rows.length > limit) break; } } else rows = q(`${sql} LIMIT ?`).all(...args, limit + 1);
    const more = rows.length > limit; rows = rows.slice(0, limit); const z = rows.at(-1);
    return { letters: rows.map((r) => ({ ...view(r), threadCount: q('SELECT COUNT(DISTINCT l.id) c FROM letters l JOIN letter_boxes b ON b.letter_id = l.id WHERE l.thread_id = ? AND b.user_id = ?').get(r.thread_id, me(ctx)).c })), more, next: more ? `${z.at}-${z.box}` : null };
  });
  app.get('/api/post/letters/:id', (ctx) => {
    const r = boxOf(me(ctx), ctx.params.id); const seen = new Set(); // a letter to oneself has two envelopes: the thread shows it once
    const thread = q(`${JOIN} WHERE b.user_id = ? AND l.thread_id = ? AND (b.folder <> 'trash' OR b.id = ?) ORDER BY (b.id = ?) DESC, b.side`).all(me(ctx), r.thread_id, r.box, r.box).filter((x) => !seen.has(x.id) && seen.add(x.id)).sort((a, b) => a.at - b.at || a.n - b.n);
    return { letter: view(r, true), thread: thread.map((x) => view(x, true)) };
  });
  app.patch('/api/post/letters/:id', async (ctx) => { const b = await ctx.json(); const r = boxOf(me(ctx), ctx.params.id); tx(() => change(r, b)); tell(me(ctx), 'changed', [r.box], ctx.client); return { letter: view(again(r), true) }; });
  // The first time a letter goes to the Trash, the second time it is gone.
  app.del('/api/post/letters/:id', (ctx) => { const r = boxOf(me(ctx), ctx.params.id); const gone = r.folder === 'trash'; tx(() => (gone ? burn(r) : move(r, 'trash'))); tell(me(ctx), 'changed', [r.box], ctx.client); return { ok: true, gone }; });
  app.del('/api/post/trash', (ctx) => { const all = q(`${JOIN} WHERE b.user_id = ? AND b.folder = 'trash'`).all(me(ctx)); tx(() => all.forEach(burn)); tell(me(ctx), 'changed', undefined, ctx.client); return { removed: all.length }; });
  app.post('/api/post/bulk', async (ctx) => {
    const b = await ctx.json(); const rows = idList(b.ids, 5000).map((id) => boxOf(me(ctx), id)); const label = b.op === 'label' || b.op === 'unlabel' ? text(b.label, 40, 'The label', { need: true }) : ''; let done = 0;
    const ops = { inbox: (r) => move(r, 'inbox'), restore: (r) => move(r, 'back'), archive: (r) => move(r, 'archive'), trash: (r) => move(r, 'trash'), read: (r) => change(r, { read: true }), unread: (r) => change(r, { read: false }), star: (r) => change(r, { starred: true }), unstar: (r) => change(r, { starred: false }), label: (r) => change(r, { labels: [...list(r.labels), label] }), unlabel: (r) => change(r, { labels: list(r.labels).filter((l) => l !== label) }), delete: (r) => { if (r.folder !== 'trash') fail(400, 'not_in_trash', 'Only letters in the Trash can be deleted for good.'); burn(r); } };
    const op = Object.hasOwn(ops, String(b.op)) ? ops[b.op] : fail(400, 'invalid', 'That is not something that can be done with letters.');
    tx(() => { for (const r of rows) { op(r); done++; } }); tell(me(ctx), 'changed', rows.map((r) => r.box), ctx.client); return { done };
  });

  app.post('/api/post/drafts', async (ctx) => { const r = saveDraft(me(ctx), await ctx.json()); tell(me(ctx), 'changed', [r.box], ctx.client); return { letter: view(r, true) }; });
  app.patch('/api/post/drafts/:id', async (ctx) => { const b = await ctx.json(); const r = saveDraft(me(ctx), b, boxOf(me(ctx), ctx.params.id)); tell(me(ctx), 'changed', [r.box], ctx.client); return { letter: view(r, true) }; });
  app.del('/api/post/drafts/:id', (ctx) => { const r = boxOf(me(ctx), ctx.params.id); if (r.state !== 'draft') fail(409, 'not_draft', 'This letter is not a draft.'); tx(() => burn(r)); tell(me(ctx), 'changed', [r.box], ctx.client); return { ok: true }; });
  app.post('/api/post/send', async (ctx) => {
    const b = await ctx.json(); let later = 0; if (b.sendAt !== undefined && b.sendAt !== null) { if (typeof b.sendAt !== 'number' || !Number.isFinite(b.sendAt) || b.sendAt > 8.64e15) fail(400, 'invalid', 'The time to send is not valid.'); later = b.sendAt > now() + HOLD ? Math.round(b.sendAt) : 0; }
    const r = tx(() => {
      const d = saveDraft(me(ctx), b, b.draftId ? boxOf(me(ctx), b.draftId) : undefined); const all = [...list(d.to_ids), ...list(d.cc_ids), ...list(d.bcc_ids)]; if (!all.length) fail(400, 'nobody', 'Say who the letter is for.');
      q("UPDATE letters SET state = 'held', send_at = ?, scheduled = ? WHERE id = ?").run(later || now() + HOLD, later ? 1 : 0, d.id); q("UPDATE letter_boxes SET folder = 'outbox', at = ? WHERE id = ?").run(now(), d.box); return again(d);
    });
    wake(); tell(me(ctx), 'changed', [r.box], ctx.client); return { letter: view(r, true), undoUntil: r.send_at };
  });
  // Within ten seconds, or any time before a planned letter leaves: it becomes a draft again.
  app.post('/api/post/letters/:id/undo', (ctx) => {
    const r = boxOf(me(ctx), ctx.params.id); if (r.side !== 'out' || r.state !== 'held' || r.send_at <= now()) fail(409, 'too_late', 'The letter has already left.');
    tx(() => { q("UPDATE letters SET state = 'draft', send_at = NULL, scheduled = 0, updated_at = ? WHERE id = ?").run(now(), r.id); q("UPDATE letter_boxes SET folder = 'drafts', at = ? WHERE id = ?").run(now(), r.box); }); wake(); tell(me(ctx), 'changed', [r.box], ctx.client); return { letter: view(again(r), true) };
  });
  app.get('/api/post/files/:id', (ctx) => { const f = fileFor(me(ctx), ctx.params.id); sendBlob(ctx, { hash: f.blob, mime: f.mime, name: f.name, download: ctx.query.has('download') }); });
  app.post('/api/post/files/:id/save', async (ctx) => { const b = await ctx.json(); return { node: saveCopy(me(ctx), fileFor(me(ctx), ctx.params.id), b.folder, ctx.client) }; });

  addToExport((userId) => { const rows = q(`${JOIN} WHERE b.user_id = ? ORDER BY b.at`).all(userId); const names = (l) => l.map((p) => p.displayName); return rows.length ? [{ name: 'Letters/letters.json', value: rows.map((r) => { const v = view(r, true); return { folder: v.folder, from: v.from.displayName, to: names(v.to), copy: names(v.cc), ...(v.bcc ? { blindCopy: names(v.bcc) } : {}), subject: v.subject, body: v.body, sentAt: v.sentAt && new Date(v.sentAt).toISOString(), labels: v.labels, starred: v.starred, files: v.files.map((f) => f.name) }; }) }, ...rows.flatMap((r) => filesOf(r.id).map((f) => ({ name: `Letters/Files/${f.name}`, blob: f.blob, size: f.size, mime: f.mime, at: r.at })))] : []; });
  provide({ type: 'letter', label: 'Letters', find: (userId, words, limit, whole) => { const fits = matching(userId, whole); const out = []; for (const r of q(`${JOIN} WHERE b.user_id = ? AND b.folder <> 'trash' ORDER BY b.at DESC`).iterate(userId)) { if (!fits(r)) continue; out.push({ id: r.box, title: r.subject || 'Without a subject', detail: `${r.side === 'in' ? `From ${person(r.from_id).displayName}` : `To ${list(r.to_ids).map((x) => person(x).displayName).join(', ') || 'nobody yet'}`} · ${plain(r.body.slice(0, 300)).slice(0, 80)}`, icon: 'mail', app: 'post', args: { letterId: r.box }, at: r.at }); if (out.length >= limit) break; } return out; } });
}

// Conversations between the people of this desk: rooms (open or by invitation) and direct talks between two.
// Whoever is not a member gets 404 for everything, as if the room did not exist.
import { db, q, uid, now, tx, json } from '../db.js';
import { fail, notFound } from '../http.js';
import { live } from '../live.js';
import { userById } from '../auth.js';
import { sendBlob } from './files.js';
import { notify, unnotify } from './notices.js';
import { provide } from './search.js';
import { addToExport } from './account.js';
import { take, saveCopy, fileView, guardTable } from '../enclosures.js';
import { text, idList, int, fold } from '../lib.js';

db.exec(`
CREATE TABLE IF NOT EXISTS chat_rooms (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', topic TEXT NOT NULL DEFAULT '', open INTEGER NOT NULL DEFAULT 0,
  pair TEXT UNIQUE, created_by TEXT REFERENCES users(id) ON DELETE SET NULL, created_at INTEGER NOT NULL, last_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS chat_members (
  room_id TEXT NOT NULL REFERENCES chat_rooms(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, owner INTEGER NOT NULL DEFAULT 0,
  joined_at INTEGER NOT NULL, read_seq INTEGER NOT NULL DEFAULT 0, muted INTEGER NOT NULL DEFAULT 0, pinned INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (room_id, user_id));
CREATE INDEX IF NOT EXISTS chat_members_user ON chat_members(user_id);
CREATE TABLE IF NOT EXISTS chat_messages (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, room_id TEXT NOT NULL REFERENCES chat_rooms(id) ON DELETE CASCADE, user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'text', text TEXT NOT NULL DEFAULT '', data TEXT, reply_to TEXT, key TEXT, created_at INTEGER NOT NULL, edited_at INTEGER, deleted_at INTEGER);
CREATE INDEX IF NOT EXISTS chat_messages_room ON chat_messages(room_id, seq);
CREATE UNIQUE INDEX IF NOT EXISTS chat_messages_key ON chat_messages(user_id, key) WHERE key IS NOT NULL;
CREATE TABLE IF NOT EXISTS chat_reactions (
  message_id TEXT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, emoji TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (message_id, user_id, emoji));
CREATE TABLE IF NOT EXISTS chat_files (
  id TEXT PRIMARY KEY, message_id TEXT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE, name TEXT NOT NULL, mime TEXT, size INTEGER NOT NULL, blob TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS chat_files_message ON chat_files(message_id);
CREATE INDEX IF NOT EXISTS chat_files_blob ON chat_files(blob);
CREATE VIRTUAL TABLE IF NOT EXISTS chat_fts USING fts5(text, tokenize='unicode61 remove_diacritics 2', prefix='2 3');
-- These also run when an account is closed: a room without people is gone, a room without an owner gets the longest member.
CREATE TRIGGER IF NOT EXISTS chat_empty AFTER DELETE ON chat_members WHEN NOT EXISTS (SELECT 1 FROM chat_members WHERE room_id = OLD.room_id) BEGIN DELETE FROM chat_rooms WHERE id = OLD.room_id; END;
CREATE TRIGGER IF NOT EXISTS chat_heir AFTER DELETE ON chat_members WHEN OLD.owner = 1 AND NOT EXISTS (SELECT 1 FROM chat_members WHERE room_id = OLD.room_id AND owner = 1) BEGIN UPDATE chat_members SET owner = 1 WHERE rowid = (SELECT rowid FROM chat_members WHERE room_id = OLD.room_id ORDER BY joined_at, rowid LIMIT 1); END;
CREATE TRIGGER IF NOT EXISTS chat_unfind AFTER DELETE ON chat_messages BEGIN DELETE FROM chat_fts WHERE rowid = OLD.seq; END;
`);
guardTable('chat_files');
const MAX_TEXT = 20000;
const nameOf = (id) => (id && userById(id)?.display_name) || 'Somebody';
const membersOf = (roomId) => q('SELECT * FROM chat_members WHERE room_id = ? ORDER BY joined_at, rowid').all(roomId);
const idsOf = (roomId) => membersOf(roomId).map((m) => m.user_id);
const people = (ids) => { const n = ids.map(nameOf); return n.length < 2 ? n[0] || 'nobody' : `${n.slice(0, -1).join(', ')} and ${n.at(-1)}`; };
const SYSTEM = { made: (w) => `${w} started this room.`, added: (w, d) => `${w} added ${people(d.userIds || [])}.`, joined: (w) => `${w} joined.`, left: (w) => `${w} left.`, removed: (w, d) => `${w} removed ${people(d.userIds || [])}.`, renamed: (w, d) => `${w} renamed the room to “${d.name}”.`, topic: (w, d) => (d.topic ? `${w} changed the topic to “${d.topic}”.` : `${w} removed the topic.`), opened: (w) => `${w} opened the room to everybody.`, closed: (w) => `${w} made the room by invitation only.` };
function message(m) {
  const d = json(m.data, null); let reply = null;
  if (m.reply_to) { const r = q('SELECT * FROM chat_messages WHERE id = ? AND room_id = ?').get(m.reply_to, m.room_id); reply = r ? { id: r.id, seq: r.seq, userId: r.user_id, text: r.deleted_at ? '' : r.text.slice(0, 200), deleted: !!r.deleted_at } : null; }
  const by = new Map(); for (const r of q('SELECT * FROM chat_reactions WHERE message_id = ? ORDER BY created_at, rowid').all(m.id)) by.set(r.emoji, [...(by.get(r.emoji) || []), r.user_id]);
  return { id: m.id, seq: m.seq, conversationId: m.room_id, userId: m.user_id, kind: m.kind, text: m.kind === 'system' ? SYSTEM[d?.verb]?.(nameOf(m.user_id), d) || '' : m.text, ...(m.kind === 'system' ? { data: d } : {}), ...(m.key ? { key: m.key } : {}), replyTo: reply, files: q('SELECT * FROM chat_files WHERE message_id = ? ORDER BY rowid').all(m.id).map(fileView), reactions: [...by].map(([emoji, userIds]) => ({ emoji, userIds })), createdAt: m.created_at, editedAt: m.edited_at, deleted: !!m.deleted_at };
}
function conversation(room, userId) {
  const members = membersOf(room.id); const mine = members.find((m) => m.user_id === userId); const other = room.kind === 'direct' ? members.find((m) => m.user_id !== userId) : null;
  const last = q("SELECT * FROM chat_messages WHERE room_id = ? AND deleted_at IS NULL ORDER BY (kind = 'system'), seq DESC LIMIT 1").get(room.id);
  const unread = q("SELECT COUNT(*) c, MIN(seq) first FROM chat_messages WHERE room_id = ? AND seq > ? AND kind = 'text' AND deleted_at IS NULL AND user_id IS NOT ?").get(room.id, mine.read_seq, userId);
  return { id: room.id, kind: room.kind, name: other ? nameOf(other.user_id) : room.name, topic: room.topic, open: !!room.open, ...(room.kind === 'direct' ? { otherId: other?.user_id ?? null } : {}), members: members.map((m) => ({ userId: m.user_id, owner: !!m.owner, joinedAt: m.joined_at, readSeq: m.read_seq })), owner: !!mine.owner, muted: !!mine.muted, pinned: !!mine.pinned, hidden: !!mine.hidden, readSeq: mine.read_seq, unread: unread.c, firstUnreadSeq: unread.first, last: last ? message(last) : null, createdBy: room.created_by, createdAt: room.created_at, lastAt: room.last_at };
}
/** The room, only if this person is in it. */
function roomOf(userId, id) { const r = q('SELECT r.* FROM chat_rooms r JOIN chat_members m ON m.room_id = r.id AND m.user_id = ? WHERE r.id = ?').get(userId, String(id)); return r || notFound('That conversation'); }
/** A message in one of this person's conversations. */
function messageOf(userId, id) { const m = q('SELECT x.* FROM chat_messages x JOIN chat_members m ON m.room_id = x.room_id AND m.user_id = ? WHERE x.id = ?').get(userId, String(id)); return m || notFound('That message'); }
const toMembers = (roomId, msg, from) => live.sendMany(idsOf(roomId), { type: 'chat', conversationId: roomId, ...msg }, from);
const tellRoom = (roomId) => { const room = q('SELECT * FROM chat_rooms WHERE id = ?').get(roomId); if (room) for (const id of idsOf(roomId)) live.send(id, { type: 'chat', event: 'conversation', conversationId: roomId, conversation: conversation(room, id) }); };

// ---- who has which conversation open right now
const looking = new Map(); // conn -> room id
const looks = (userId, roomId) => { for (const [c, r] of looking) { if (c.dropped || c.ws.readyState !== 1) { looking.delete(c); continue; } if (c.userId === userId && r === roomId) return true; } return false; };

function insert(roomId, userId, { kind = 'text', body = '', data = null, replyTo = null, key = null, files = [] }) {
  return tx(() => {
    const id = uid(); const t = now();
    const seq = Number(q('INSERT INTO chat_messages (id, room_id, user_id, kind, text, data, reply_to, key, created_at) VALUES (?,?,?,?,?,?,?,?,?)').run(id, roomId, userId, kind, body, data && JSON.stringify(data), replyTo, key, t).lastInsertRowid);
    for (const f of files) q('INSERT INTO chat_files (id, message_id, name, mime, size, blob) VALUES (?,?,?,?,?,?)').run(uid(), id, f.name, f.mime, f.size, f.blob);
    if (kind === 'text') { q('INSERT INTO chat_fts (rowid, text) VALUES (?,?)').run(seq, `${body} ${files.map((f) => f.name).join(' ')}`); q('UPDATE chat_members SET hidden = 0 WHERE room_id = ?').run(roomId); q('UPDATE chat_rooms SET last_at = ? WHERE id = ?').run(t, roomId); }
    // What somebody wrote themselves is read, together with everything before it.
    if (kind === 'text') q('UPDATE chat_members SET read_seq = ? WHERE room_id = ? AND user_id = ?').run(seq, roomId, userId);
    return q('SELECT * FROM chat_messages WHERE id = ?').get(id);
  });
}
function system(roomId, userId, data) { const m = message(insert(roomId, userId, { kind: 'system', data })); toMembers(roomId, { event: 'message', message: m }); }
function ring(room, m, fromId) {
  const said = m.text.replace(/\s+/g, ' ').trim().slice(0, 160) || (m.files.length === 1 ? `sent ${m.files[0].name}` : `sent ${m.files.length} files`); const low = fold(m.text);
  for (const c of membersOf(room.id)) {
    if (c.user_id === fromId || looks(c.user_id, room.id)) continue;
    const called = room.kind === 'room' && new RegExp(`(^|[^\\p{L}\\p{N}._-])@${fold(userById(c.user_id)?.username).replace(/[.\-]/g, '\\$&')}(?![\\p{L}\\p{N}_-])`, 'u').test(low); if (c.muted && !called) continue;
    const n = q("SELECT COUNT(*) c FROM chat_messages WHERE room_id = ? AND seq > ? AND kind = 'text' AND deleted_at IS NULL AND user_id IS NOT ?").get(room.id, c.read_seq, c.user_id).c;
    notify(c.user_id, { title: room.kind === 'direct' ? nameOf(fromId) : called ? `${nameOf(fromId)} mentioned you in ${room.name}` : `${nameOf(fromId)} in ${room.name}`, body: n > 1 ? `${said} (${n} new)` : said, app: 'chat', args: { conversationId: room.id }, key: `chat:${room.id}` });
  }
}
function addMembers(room, byId, ids) {
  const fresh = ids.filter((id) => !q('SELECT 1 FROM chat_members WHERE room_id = ? AND user_id = ?').get(room.id, id)); for (const id of fresh) if (!userById(id)) notFound('That person');
  const seq = q('SELECT MAX(seq) s FROM chat_messages WHERE room_id = ?').get(room.id).s || 0;
  tx(() => { for (const id of fresh) q('INSERT INTO chat_members (room_id, user_id, joined_at, read_seq) VALUES (?,?,?,?)').run(room.id, id, now(), seq); });
  return fresh;
}
function removeMember(room, userId) {
  q('DELETE FROM chat_members WHERE room_id = ? AND user_id = ?').run(room.id, userId); // the triggers above look after the rest
  for (const [c, r] of looking) if (c.userId === userId && r === room.id) looking.delete(c);
  unnotify(userId, `chat:${room.id}`); live.send(userId, { type: 'chat', event: 'gone', conversationId: room.id });
}

export default function chat(app) {
  const me = (ctx) => ctx.user.id;
  app.get('/api/chat', (ctx) => {
    const rooms = q('SELECT r.* FROM chat_rooms r JOIN chat_members m ON m.room_id = r.id WHERE m.user_id = ? ORDER BY r.last_at DESC').all(me(ctx)).map((r) => conversation(r, me(ctx)));
    // A direct talk that somebody opened without writing anything shows up only for that person.
    const list = rooms.filter((c) => c.kind === 'room' || c.last || c.createdBy === me(ctx)); return { conversations: list, unread: list.reduce((s, c) => s + (c.muted ? 0 : c.unread), 0) };
  });
  app.get('/api/chat/open', (ctx) => ({ rooms: q("SELECT r.*, (SELECT COUNT(*) FROM chat_members m WHERE m.room_id = r.id) AS n FROM chat_rooms r WHERE r.open = 1 AND r.kind = 'room' AND NOT EXISTS (SELECT 1 FROM chat_members m WHERE m.room_id = r.id AND m.user_id = ?) ORDER BY r.name COLLATE NOCASE").all(me(ctx)).map((r) => ({ id: r.id, name: r.name, topic: r.topic, memberCount: r.n, createdAt: r.created_at, lastAt: r.last_at })) }));
  app.get('/api/chat/search', (ctx) => ({ messages: find(me(ctx), ctx.query.get('q') || '', int(ctx.query.get('limit'), 50, 1, 200), ctx.query.get('in')).map((m) => ({ ...message(m), conversationName: conversation(q('SELECT * FROM chat_rooms WHERE id = ?').get(m.room_id), me(ctx)).name })) }));
  app.post('/api/chat/rooms', async (ctx) => {
    const b = await ctx.json(); const name = text(b.name, 80, 'The name', { need: true }); const ids = b.memberIds === undefined ? [] : idList(b.memberIds, 500).filter((id) => id !== me(ctx)); const id = uid();
    tx(() => { q("INSERT INTO chat_rooms (id, kind, name, topic, open, created_by, created_at, last_at) VALUES (?,'room',?,?,?,?,?,?)").run(id, name, text(b.topic, 300, 'The topic'), b.open ? 1 : 0, me(ctx), now(), now()); q('INSERT INTO chat_members (room_id, user_id, owner, joined_at) VALUES (?,?,1,?)').run(id, me(ctx), now()); addMembers({ id }, me(ctx), ids); });
    system(id, me(ctx), { verb: 'made' }); tellRoom(id); const room = roomOf(me(ctx), id);
    for (const u of ids) notify(u, { title: `${nameOf(me(ctx))} added you to ${name}`, app: 'chat', args: { conversationId: id }, key: `chat:${id}` }); if (b.open) live.all({ type: 'chat.open' });
    return { conversation: conversation(room, me(ctx)) };
  });
  app.post('/api/chat/direct', async (ctx) => {
    const { userId } = await ctx.json(); if (typeof userId !== 'string' || !userById(userId)) notFound('That person'); if (userId === me(ctx)) fail(400, 'self', 'You cannot start a conversation with yourself.');
    const pair = [userId, me(ctx)].sort().join(':');
    const room = tx(() => {
      const old = q('SELECT * FROM chat_rooms WHERE pair = ?').get(pair); if (old) { q('UPDATE chat_members SET hidden = 0 WHERE room_id = ? AND user_id = ?').run(old.id, me(ctx)); return old; }
      const id = uid(); q("INSERT INTO chat_rooms (id, kind, pair, created_by, created_at, last_at) VALUES (?,'direct',?,?,?,?)").run(id, pair, me(ctx), now(), now()); for (const u of [me(ctx), userId]) q('INSERT INTO chat_members (room_id, user_id, joined_at) VALUES (?,?,?)').run(id, u, now()); return q('SELECT * FROM chat_rooms WHERE id = ?').get(id);
    });
    return { conversation: conversation(room, me(ctx)) };
  });
  app.get('/api/chat/rooms/:id', (ctx) => ({ conversation: conversation(roomOf(me(ctx), ctx.params.id), me(ctx)) }));
  app.patch('/api/chat/rooms/:id', async (ctx) => {
    const b = await ctx.json(); const r = roomOf(me(ctx), ctx.params.id); const mine = q('SELECT * FROM chat_members WHERE room_id = ? AND user_id = ?').get(r.id, me(ctx)); const said = [];
    if (r.kind === 'direct' && ['name', 'topic', 'open'].some((k) => b[k] !== undefined)) fail(400, 'direct', 'A conversation between two people has no name of its own.');
    tx(() => {
      q('UPDATE chat_members SET muted = ?, pinned = ?, hidden = ? WHERE room_id = ? AND user_id = ?').run(b.muted === undefined ? mine.muted : b.muted ? 1 : 0, b.pinned === undefined ? mine.pinned : b.pinned ? 1 : 0, b.hidden === undefined ? mine.hidden : b.hidden ? 1 : 0, r.id, me(ctx));
      if (b.name !== undefined) { const name = text(b.name, 80, 'The name', { need: true }); if (name !== r.name) { q('UPDATE chat_rooms SET name = ? WHERE id = ?').run(name, r.id); said.push({ verb: 'renamed', name }); } }
      if (b.topic !== undefined) { const topic = text(b.topic, 300, 'The topic'); if (topic !== r.topic) { q('UPDATE chat_rooms SET topic = ? WHERE id = ?').run(topic, r.id); said.push({ verb: 'topic', topic }); } }
      if (b.open !== undefined && !!b.open !== !!r.open) { if (!mine.owner) fail(403, 'owner_only', 'Only the owner of the room can open or close it.'); q('UPDATE chat_rooms SET open = ? WHERE id = ?').run(b.open ? 1 : 0, r.id); said.push({ verb: b.open ? 'opened' : 'closed' }); }
    });
    for (const d of said) system(r.id, me(ctx), d); if (said.length) { tellRoom(r.id); if (r.open || b.open) live.all({ type: 'chat.open' }); } else live.send(me(ctx), { type: 'chat', event: 'conversation', conversationId: r.id, conversation: conversation(roomOf(me(ctx), r.id), me(ctx)) });
    return { conversation: conversation(roomOf(me(ctx), r.id), me(ctx)) };
  });
  app.post('/api/chat/rooms/:id/join', (ctx) => {
    const r = q("SELECT * FROM chat_rooms WHERE id = ? AND open = 1 AND kind = 'room'").get(ctx.params.id); if (!r) return { conversation: conversation(roomOf(me(ctx), ctx.params.id), me(ctx)) };
    if (addMembers(r, me(ctx), [me(ctx)]).length) { system(r.id, me(ctx), { verb: 'joined' }); tellRoom(r.id); } return { conversation: conversation(r, me(ctx)) };
  });
  app.post('/api/chat/rooms/:id/members', async (ctx) => {
    const b = await ctx.json(); const r = roomOf(me(ctx), ctx.params.id); if (r.kind === 'direct') fail(400, 'direct', 'Start a room to talk with more people.');
    const fresh = addMembers(r, me(ctx), idList(b.userIds, 500));
    if (fresh.length) { system(r.id, me(ctx), { verb: 'added', userIds: fresh }); tellRoom(r.id); for (const u of fresh) notify(u, { title: `${nameOf(me(ctx))} added you to ${r.name}`, app: 'chat', args: { conversationId: r.id }, key: `chat:${r.id}` }); }
    return { conversation: conversation(r, me(ctx)) };
  });
  app.del('/api/chat/rooms/:id/members/:userId', (ctx) => {
    const r = roomOf(me(ctx), ctx.params.id); if (r.kind === 'direct') fail(400, 'direct', 'A conversation between two people cannot be left. You can put it away instead.');
    const who = ctx.params.userId === 'me' ? me(ctx) : ctx.params.userId; const them = q('SELECT * FROM chat_members WHERE room_id = ? AND user_id = ?').get(r.id, who); if (!them) notFound('That person');
    if (who !== me(ctx) && !q('SELECT owner FROM chat_members WHERE room_id = ? AND user_id = ?').get(r.id, me(ctx)).owner) fail(403, 'owner_only', 'Only the owner of the room can remove people.');
    removeMember(r, who); if (q('SELECT 1 FROM chat_rooms WHERE id = ?').get(r.id)) { system(r.id, me(ctx), who === me(ctx) ? { verb: 'left' } : { verb: 'removed', userIds: [who] }); tellRoom(r.id); } if (r.open) live.all({ type: 'chat.open' });
    return { ok: true };
  });

  app.get('/api/chat/rooms/:id/messages', (ctx) => {
    const r = roomOf(me(ctx), ctx.params.id); const limit = int(ctx.query.get('limit'), 50, 1, 200); const before = int(ctx.query.get('before'), 0, 0, Number.MAX_SAFE_INTEGER); const after = int(ctx.query.get('after'), 0, 0, Number.MAX_SAFE_INTEGER); const around = int(ctx.query.get('around'), 0, 0, Number.MAX_SAFE_INTEGER);
    const older = (seq, n) => q('SELECT * FROM chat_messages WHERE room_id = ? AND seq < ? ORDER BY seq DESC LIMIT ?').all(r.id, seq, n).reverse(); const newer = (seq, n) => q('SELECT * FROM chat_messages WHERE room_id = ? AND seq > ? ORDER BY seq LIMIT ?').all(r.id, seq, n);
    const rows = around ? [...older(around, limit >> 1), ...newer(around - 1, limit >> 1)] : after ? newer(after, limit) : older(before || Number.MAX_SAFE_INTEGER, limit); const a = rows[0]?.seq; const z = rows.at(-1)?.seq;
    return { messages: rows.map(message), more: !!a && !!q('SELECT 1 FROM chat_messages WHERE room_id = ? AND seq < ? LIMIT 1').get(r.id, a), moreAfter: !!z && !!q('SELECT 1 FROM chat_messages WHERE room_id = ? AND seq > ? LIMIT 1').get(r.id, z) };
  });
  app.get('/api/chat/rooms/:id/files', (ctx) => { const r = roomOf(me(ctx), ctx.params.id); return { files: q('SELECT f.*, m.seq, m.id AS message_id, m.user_id, m.created_at FROM chat_files f JOIN chat_messages m ON m.id = f.message_id WHERE m.room_id = ? AND m.deleted_at IS NULL ORDER BY m.seq DESC, f.rowid LIMIT 200').all(r.id).map((f) => ({ ...fileView(f), seq: f.seq, messageId: f.message_id, userId: f.user_id, createdAt: f.created_at })) }; });
  app.post('/api/chat/rooms/:id/messages', async (ctx) => {
    const b = await ctx.json(); const r = roomOf(me(ctx), ctx.params.id); if (b.text !== undefined && typeof b.text !== 'string') fail(400, 'invalid', 'The message must be text.'); const body = (b.text || '').replace(/\u0000/g, '').replace(/^\s*\n|\s+$/g, ''); if (body.length > MAX_TEXT) fail(413, 'too_large', 'That message is too long.');
    const key = b.key ? text(b.key, 80, 'The key') : null; if (key) { const old = q('SELECT * FROM chat_messages WHERE user_id = ? AND key = ?').get(me(ctx), key); if (old) { if (old.room_id !== r.id) fail(409, 'exists', 'That message was already sent.'); return { message: message(old) }; } } // sent again after a lost answer
    const files = take(me(ctx), b.files); if (!body && !files.length) fail(400, 'empty', 'Write something first.');
    if (b.replyTo && !q('SELECT 1 FROM chat_messages WHERE id = ? AND room_id = ?').get(String(b.replyTo), r.id)) notFound('The message you answer');
    const m = message(insert(r.id, me(ctx), { body, replyTo: b.replyTo ? String(b.replyTo) : null, key, files })); toMembers(r.id, { event: 'message', message: m }, ctx.client); unnotify(me(ctx), `chat:${r.id}`); ring(r, m, me(ctx)); return { message: m };
  });
  const changed = (ctx, id) => { const m = message(q('SELECT * FROM chat_messages WHERE id = ?').get(id)); toMembers(m.conversationId, { event: 'changed', message: m }, ctx.client); return { message: m }; };
  const own = (ctx) => { const m = messageOf(me(ctx), ctx.params.id); if (m.user_id !== me(ctx) || m.kind !== 'text') fail(403, 'not_yours', 'Only your own messages can be changed.'); if (m.deleted_at) notFound('That message'); return m; };
  app.patch('/api/chat/messages/:id', async (ctx) => {
    const b = await ctx.json(); const m = own(ctx); if (typeof b.text !== 'string') fail(400, 'invalid', 'The message must be text.'); const body = b.text.replace(/\u0000/g, '').trim(); if (body.length > MAX_TEXT) fail(413, 'too_large', 'That message is too long.'); const files = q('SELECT name FROM chat_files WHERE message_id = ?').all(m.id); if (!body && !files.length) fail(400, 'empty', 'Write something, or delete the message.');
    if (body !== m.text) tx(() => { q('UPDATE chat_messages SET text = ?, edited_at = ? WHERE id = ?').run(body, now(), m.id); q('DELETE FROM chat_fts WHERE rowid = ?').run(m.seq); q('INSERT INTO chat_fts (rowid, text) VALUES (?,?)').run(m.seq, `${body} ${files.map((f) => f.name).join(' ')}`); }); return changed(ctx, m.id);
  });
  app.del('/api/chat/messages/:id', (ctx) => { const m = own(ctx); tx(() => { q("UPDATE chat_messages SET text = '', deleted_at = ? WHERE id = ?").run(now(), m.id); q('DELETE FROM chat_files WHERE message_id = ?').run(m.id); q('DELETE FROM chat_reactions WHERE message_id = ?').run(m.id); q('DELETE FROM chat_fts WHERE rowid = ?').run(m.seq); }); return changed(ctx, m.id); });
  app.post('/api/chat/messages/:id/react', async (ctx) => {
    const b = await ctx.json(); const m = messageOf(me(ctx), ctx.params.id); if (m.deleted_at || m.kind !== 'text') notFound('That message'); const emoji = text(b.emoji, 32, 'The sign', { need: true }); if (/[\p{L}<>&]/u.test(emoji)) fail(400, 'invalid', 'Choose a sign.');
    tx(() => { if (q('DELETE FROM chat_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?').run(m.id, me(ctx), emoji).changes) return; if (q('SELECT COUNT(DISTINCT emoji) c FROM chat_reactions WHERE message_id = ?').get(m.id).c >= 30) fail(400, 'full', 'That is enough signs for one message.'); q('INSERT INTO chat_reactions (message_id, user_id, emoji, created_at) VALUES (?,?,?,?)').run(m.id, me(ctx), emoji, now()); }); return changed(ctx, m.id);
  });
  app.post('/api/chat/rooms/:id/read', async (ctx) => {
    const b = await ctx.json(); const r = roomOf(me(ctx), ctx.params.id); const max = q('SELECT MAX(seq) s FROM chat_messages WHERE room_id = ?').get(r.id).s || 0; const seq = b.seq === undefined ? max : int(b.seq, max, 0, max);
    // `unread: true` puts the mark back on purpose; otherwise it only moves forward.
    const n = b.unread ? q('UPDATE chat_members SET read_seq = ? WHERE room_id = ? AND user_id = ?').run(Math.max(0, seq - 1), r.id, me(ctx)) : q('UPDATE chat_members SET read_seq = ? WHERE room_id = ? AND user_id = ? AND read_seq < ?').run(seq, r.id, me(ctx), seq);
    const c = conversation(r, me(ctx)); if (n.changes) toMembers(r.id, { event: 'read', userId: me(ctx), seq: c.readSeq }); if (!c.unread) unnotify(me(ctx), `chat:${r.id}`); return { unread: c.unread, readSeq: c.readSeq };
  });
  const fileOf = (ctx) => { const f = q('SELECT * FROM chat_files WHERE id = ?').get(ctx.params.id); if (!f) notFound('That file'); try { messageOf(me(ctx), f.message_id); } catch { notFound('That file'); } return f; };
  app.get('/api/chat/files/:id', (ctx) => { const f = fileOf(ctx); sendBlob(ctx, { hash: f.blob, mime: f.mime, name: f.name, download: ctx.query.has('download') }); });
  app.post('/api/chat/files/:id/save', async (ctx) => { const b = await ctx.json(); return { node: saveCopy(me(ctx), fileOf(ctx), b.folder, ctx.client) }; });

  // ---- live
  live.on('chat.looking', (conn, m) => { if (typeof m.conversationId === 'string' && q('SELECT 1 FROM chat_members WHERE room_id = ? AND user_id = ?').get(m.conversationId, conn.userId)) looking.set(conn, m.conversationId); else looking.delete(conn); });
  live.on('chat.typing', (conn, m) => {
    if (typeof m.conversationId !== 'string' || now() - (conn.typedAt || 0) < 700) return; conn.typedAt = now(); const ids = idsOf(m.conversationId); if (!ids.includes(conn.userId)) return;
    live.sendMany(ids.filter((id) => id !== conn.userId), { type: 'chat.typing', conversationId: m.conversationId, userId: conn.userId });
  });
  // Who is here. A reload closes and opens the page within a moment: that is not leaving.
  const told = new Map(); live.onPresence((userId) => setTimeout(() => { const online = live.online(userId); if (told.get(userId) === online) return; told.set(userId, online); live.all({ type: 'presence', userId, online }); }, live.online(userId) ? 50 : 3000).unref());

  function find(userId, query, limit, roomId) {
    const words = (query.normalize('NFC').match(/[\p{L}\p{N}]+/gu) || []).slice(0, 12); if (!words.length) return []; const match = words.map((w) => `"${w}"*`).join(' ');
    return q('SELECT m.* FROM chat_fts JOIN chat_messages m ON m.seq = chat_fts.rowid JOIN chat_members c ON c.room_id = m.room_id AND c.user_id = ? WHERE chat_fts MATCH ? AND (? IS NULL OR m.room_id = ?) ORDER BY m.seq DESC LIMIT ?').all(userId, match, roomId || null, roomId || null, limit);
  }
  addToExport((userId) => q('SELECT r.* FROM chat_rooms r JOIN chat_members m ON m.room_id = r.id WHERE m.user_id = ? ORDER BY r.created_at').all(userId).flatMap((r) => { const rows = q("SELECT * FROM chat_messages WHERE room_id = ? AND deleted_at IS NULL ORDER BY seq").all(r.id).map(message); if (!rows.length) return []; const name = conversation(r, userId).name.replace(/[/\\\u0000-\u001f]/g, '-') || 'Conversation'; return [{ name: `Conversations/${name}.json`, value: rows.map((m) => ({ at: new Date(m.createdAt).toISOString(), from: m.kind === 'system' ? null : nameOf(m.userId), text: m.text, files: m.files.map((f) => f.name) })) }, ...q('SELECT f.*, m.created_at AS at FROM chat_files f JOIN chat_messages m ON m.id = f.message_id WHERE m.room_id = ? ORDER BY m.seq').all(r.id).map((f) => ({ name: `Conversations/Files/${f.name}`, blob: f.blob, size: f.size, mime: f.mime, at: f.at }))]; }));
  provide({ type: 'message', label: 'Messages', find: (userId, words, limit, whole) => find(userId, whole, limit).map((m) => ({ id: m.id, title: m.text.replace(/\s+/g, ' ').slice(0, 120) || 'A file', detail: `${nameOf(m.user_id)} · ${conversation(q('SELECT * FROM chat_rooms WHERE id = ?').get(m.room_id), userId).name}`, icon: 'chat', app: 'chat', args: { conversationId: m.room_id, messageId: m.id, seq: m.seq }, at: m.created_at })) });
}

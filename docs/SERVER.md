# The server

Every address starts with `/api`. Bodies and answers are JSON unless said otherwise. All times are milliseconds. Everything is scoped by the signed-in user: an id that belongs to somebody else answers **404**, the same as an id that never was.

Errors: `{ error: code, message }` with a sentence a person can read. `400` wrong input, `401 signed_out` or `wrong` password, `403 origin` (another page asked), `404 not_found`, `409 conflict | exists`, `413 too_large`, `423 locked` (the lid is down; only `GET /me`, `auth/unlock`, `auth/lock`, `auth/logout` and `health` work), `429 slow_down`.

Live messages come over `/api/live` and are read with `live.on(type, fn)`. When a message was caused by a page, `from` is that page's client id, so it can skip its own.

Tests: `npm test`, or one file: `node --test tests/server/talk.test.mjs`.

## Notices and reminders

| Method, path | Body | Answer | Live |
|---|---|---|---|
| GET `/notices` | | `{ notices: Notice[], unread }`, newest 200 | |
| POST `/notices` | `{ title, body?, app?, args?, key?, quiet? }` | `{ notice }`; the same `key` replaces the earlier one | `notice` `{ notice, silent? }` |
| POST `/notices/read` | `{ ids }` or `{ all: true }` | `{ ok }` | `notices` |
| DELETE `/notices/:id`, `/notices` | | `{ ok }` | `notices` |
| GET `/reminders` | | `{ reminders: [{ key, at, title, body, app, args }] }` | |
| PUT `/reminders/:key` | `{ at, title, body?, app?, args? }` | `{ reminder }`; a time in the past fires at once | `reminders`, and `notice` when it fires |
| DELETE `/reminders/:key` | | `{ ok, removed }` | `reminders` |

Setting `desk.muted` (app ids): their notices are kept but come with `silent: true` (also inside `notice`). In server code: `notify(userId, { title, body, app, args, key?, quiet? })`, `unnotify(userId, key)`, `remind(userId, key, {...})` from `routes/notices.js`. A reminder fires exactly once, also after a restart; more than 5 minutes late it says "while you were away".

## Ties

| Method, path | Body | Answer | Live |
|---|---|---|---|
| GET `/ties?type=&id=` | | `{ ties: [{ id, other: Ref, createdAt }] }` | |
| GET `/ties/all` | | `{ ties: [{ id, a: Ref, b: Ref, createdAt }] }` | |
| POST `/ties` | `{ a: Ref, b: Ref }` | `{ tie }`; the same pair in any order gives the same tie | `ties` |
| DELETE `/ties/:id` | | `{ ok }` | `ties` |

`Ref = { type, id, title, app?, args? }`. Refs of type `file` (files and folders) always have the present name, plus `path`, `kind` and `mime`, and are hidden while in the Trash. Refs whose type is in `server/sources.js` have the present title and are hidden while the record is deleted (undo brings them back).

## Daybook

| Method, path | Body | Answer | Live |
|---|---|---|---|
| GET `/daybook?from=&to=` | | `{ entries: [{ id, app, verb, title, args, count, startedAt, endedAt, file? }] }`, newest first | |
| GET `/daybook/days?tz=` | | `{ days: [{ day: 'YYYY-MM-DD', count, steps }] }`; `tz` is `getTimezoneOffset()` or a zone name like `Europe/Berlin` | |
| POST `/daybook` | `{ app, verb, title, args?, key? }` | `{ entry }`, or `{ entry: null, paused: true }` | `daybook` (at most every 2 s) |
| DELETE `/daybook/:id`, `/daybook?from=&to=` | | `{ ok }`, `{ removed }` | `daybook` |

The same thing with the same verb within 30 minutes is one line with a `count`. File work is written down by the server: `created` (with all changes after it), `changed`, `renamed`, `moved`, `trashed`, `restored`, `destroyed`; `file = { id, name, kind, mime, trashed, gone }` tells whether it can still be opened. Setting `daybook.paused` stops everything.

## Carbon copies

| Method, path | Body | Answer | Live |
|---|---|---|---|
| GET `/carbon` (`?short`) | | `{ items: [{ id, text, length, label, app, pinned, createdAt, cut? }], paused }`; `?short` cuts texts to 2,000 characters | |
| GET `/carbon/:id` | | `{ item }` with the whole text | |
| POST `/carbon` | `{ text, label?, app? }` | `{ item }`; the same text moves to the top; 200 KB at most | `carbon` |
| PATCH `/carbon/:id` | `{ pinned?, label? }` | `{ item }` | `carbon` |
| DELETE `/carbon/:id`, `/carbon` | | one, or all that are not pinned | `carbon` |

The last 100 are kept, pinned ones on top of that. Setting `carbon.paused` stops it.

## Find

GET `/search?q=&limit=&type=` gives `{ groups: [{ type, label, items: [{ type, id, title, detail, icon, app, args, at }] }] }`. All words must be in it, capitals and accents do not matter, the best titles come first. `type=file,task` asks only for those. Files have `app: 'file'` and `args: { fileId, node }` (open them with `os.openFile(args.node)`).

To make a collection findable and tieable, add a line to `server/sources.js`: `{ collection, type, label, icon, app, fields, title(r), detail(r), args(r), skip?(r) }`. Other data: `provide({ type, label, find(userId, words, limit, whole) })` from `routes/search.js`.

## Layout, zip

| Method, path | Body | Answer | Live |
|---|---|---|---|
| GET `/desk` | | `{ state, rev, updatedAt }` (`state: null` at first) | |
| PUT `/desk` | `{ state }`, 1 MB at most | `{ rev }`, last writer wins | `desk` `{ rev }` |
| GET `/files/zip?ids=a,b` | | the zip file (folders with everything in them) | |
| POST `/files/item/:id/unzip` | | `{ node, files, skipped }`: a new folder next to the zip; 2,000 things and 500 MB at most, all or nothing | `files` |

## Chat

`Conversation = { id, kind: 'room'|'direct', name, topic, open, otherId?, members: [{ userId, owner, joinedAt, readSeq }], owner, muted, pinned, hidden, readSeq, unread, firstUnreadSeq, last: Message|null, lastAt }`
`Message = { id, seq, conversationId, userId, kind: 'text'|'system', text, replyTo: { id, seq, userId, text, deleted }|null, files: [{ id, name, mime, size }], reactions: [{ emoji, userIds }], createdAt, editedAt, deleted, key? }`

| Method, path (after `/chat`) | Body | Answer |
|---|---|---|
| GET `` | | `{ conversations, unread }` |
| GET `/open` | | `{ rooms: [{ id, name, topic, memberCount }] }` that you could join |
| POST `/rooms` | `{ name, topic?, memberIds?, open? }` | `{ conversation }` |
| POST `/direct` | `{ userId }` | `{ conversation }`, one per pair |
| GET, PATCH `/rooms/:id` | `{ name?, topic?, open? }` (room), `{ muted?, pinned?, hidden? }` (only for you) | `{ conversation }`; `open` only by the owner |
| POST `/rooms/:id/join` | | `{ conversation }` (open rooms) |
| POST `/rooms/:id/members` | `{ userIds }` | `{ conversation }`; new members can read what was written before |
| DELETE `/rooms/:id/members/:userId` | | `me` leaves; others only by the owner |
| GET `/rooms/:id/messages?before=&after=&around=&limit=` | | `{ messages, more, moreAfter }`, oldest first; the three are `seq` numbers |
| POST `/rooms/:id/messages` | `{ text?, files?: [fileId], replyTo?, key? }` | `{ message }`; the same `key` again gives the same message |
| GET `/rooms/:id/files` | | `{ files: [{ id, name, mime, size, seq, messageId, userId, createdAt }] }`, newest first |
| PATCH, DELETE `/messages/:id` | `{ text }` | `{ message }`, own messages only |
| POST `/messages/:id/react` | `{ emoji }` | `{ message }`, on and off |
| POST `/rooms/:id/read` | `{ seq?, unread? }` | `{ unread, readSeq }` |
| GET `/search?q=&in=` | | `{ messages: [Message & { conversationName }] }` |
| GET `/files/:id` (`?download`), POST `/files/:id/save` | `{ folder? }` | the file; `{ node }` in `/Downloads` |

Live, only to members: `chat` with `conversationId` and `event`: `message { message }`, `changed { message }` (edited, deleted, signs), `read { userId, seq }`, `conversation { conversation }` (members, name, mute), `gone`. `chat.open` when the list of open rooms changed. `presence { userId, online }`.
The page sends `live.send({ type: 'chat.typing', conversationId })` (others get `chat.typing { conversationId, userId }`) and `live.send({ type: 'chat.looking', conversationId | null })` when a conversation is really in view: then no notice is made. Notices: `app: 'chat'`, `args: { conversationId }`, one per conversation, gone when it is read. Muted conversations only ring for `@username`.

## Post

`Letter = { id, threadId, folder, side: 'in'|'out', state: 'draft'|'held'|'sent', from, to, cc, bcc? (sender only), blind?, subject, preview, body (single letters), files, read, starred, labels, at, sentAt, sendAt?, scheduled? }`; people are `{ id, username, displayName, colour }`. Folders: `inbox drafts outbox sent archive trash`; letters wait in `outbox` for 10 seconds or until `sendAt`.

| Method, path (after `/post`) | Body | Answer |
|---|---|---|
| GET `/folders` | | `{ folders: [{ id, count, unread }], labels: [{ name, count, unread }], starred, unread }` |
| GET `/letters?folder=&label=&starred=1&unread=1&q=&before=&limit=` | | `{ letters (with threadCount), more, next }`; give `next` as `before`. `q` knows `from: to: subject: label: has:file is:unread in:archive before:<ms> after:<ms>` |
| GET `/letters/:id` | | `{ letter, thread }`, does not mark it read |
| PATCH `/letters/:id` | `{ folder?, read?, starred?, labels? }`; folder `back` is where it was | `{ letter }` |
| DELETE `/letters/:id` | | `{ gone }`: first into the Trash, from there for good |
| POST `/bulk` | `{ ids, op, label? }`, op: `inbox restore archive trash read unread star unstar label unlabel delete` | `{ done }` |
| DELETE `/trash` | | `{ removed }` |
| POST `/drafts`, PATCH, DELETE `/drafts/:id` | `{ to?, cc?, bcc?, subject?, body?, replyTo?, attachments?: [fileId], fromLetters?: [letterFileId], removeFiles?: [letterFileId] }` | `{ letter }`; `replyTo` (a letter id, only when new) keeps the thread |
| POST `/send` | the same, plus `draftId?`, `sendAt?` | `{ letter, undoUntil }` |
| POST `/letters/:id/undo` | | `{ letter }` as a draft again, or `409 too_late` |
| GET `/files/:id` (`?download`), POST `/files/:id/save` | `{ folder? }` | the file; `{ node }` in `/Downloads` |

Live: `post` with `event` `arrived | sent | changed` and `ids`. Notice on arrival: `app: 'post'`, `args: { letterId }`. Setting `post.rules`: `[{ field: 'from'|'subject'|'body', has, then: { label?, star?, archive?, read? }, off? }]`.

## For server code

- `routes/*.js` are loaded by themselves: `export default (app, { live }) => { ... }`; make your own tables with `db.exec('CREATE TABLE IF NOT EXISTS ...')`, with a `user_id` that references `users(id) ON DELETE CASCADE`.
- Read the body (`await ctx.json()`) **before** reading what you are going to change: between reading and writing there must be no `await`.
- `q(sql)` takes only plain values; an object or `undefined` answers 400.
- `server/lib.js`: `text appId argsJson idList int setting fold wordsOf scheduler`. `server/enclosures.js`: files that travel (`take`, `saveCopy`, `guardTable`). A table that points to contents by `blob` must be registered with `guardTable` or `keepBlobs`, or the sweep removes the contents.
- `tests/server/helper.mjs` starts a server with its own data and gives clients: `const ana = await s.user('ana'); await ana.post('notices', { title: 'x' })`.

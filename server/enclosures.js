// Files that travel with a message or a letter. They are fixed at the moment of sending: the content is shared by its hash,
// so later changes to the sender's file (or throwing it away) do not touch what the others got.
import { q } from './db.js';
import { fail } from './http.js';
import * as F from './files.js';
import { idList } from './lib.js';

const MAX = 50; const MAX_BYTES = 1024 * 1024 * 1024;
/** The sender's own files as plain { name, mime, size, blob }. */
export function take(userId, fileIds) {
  if (fileIds === undefined || fileIds === null) return [];
  const files = idList(fileIds, 1000).map((id) => { const n = F.need(userId, id, 'file'); if (n.trashed_at) fail(400, 'in_trash', `“${n.name}” is in the Trash.`); return { name: n.name, mime: n.mime, size: n.size, blob: n.blob }; });
  return check(files);
}
export function check(files) {
  if (files.length > MAX) fail(413, 'too_large', `No more than ${MAX} files at once.`); if (files.reduce((s, f) => s + f.size, 0) > MAX_BYTES) fail(413, 'too_large', 'These files are too large together (1 GB at most).');
  return files;
}
/** Puts a copy of a received file into the reader's own cabinet. */
export function saveCopy(userId, file, folder, from) {
  let p = null;
  if (folder) { p = String(folder).startsWith('/') ? F.ensure(userId, folder, from) : F.need(userId, String(folder), 'folder'); } else p = F.ensure(userId, '/Downloads', from);
  return F.view(F.create(userId, p.id, file.name, { hash: file.blob, size: file.size }, { from }));
}
export const fileView = (f) => ({ id: f.id, name: f.name, mime: f.mime, size: f.size });
/** All blobs in one of these tables stay. */
export const guardTable = (table) => F.keepBlobs((hash) => !!q(`SELECT 1 FROM ${table} WHERE blob = ? LIMIT 1`).get(hash));

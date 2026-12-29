// Notes: everything the app needs to know about linked notes in one answer, and renaming that keeps the links right.
import { q, tx, json } from '../db.js';
import { fail } from '../http.js';
import * as F from '../files.js';
import { resolver, relink } from '../notes-text.js';

const HOME = '/Notes'; const BIG = 1_000_000;
const inHome = (path) => path.toLowerCase().startsWith('/notes/');
const isNote = (n) => n.kind === 'file' && /\.md$/i.test(n.name);
const short = (path) => path.slice(HOME.length + 1).replace(/\.md$/i, '');
const read = (n) => { try { return n.size > BIG ? F.readBlob(n.blob).subarray(0, BIG).toString('utf8') : F.readBlob(n.blob).toString('utf8'); } catch { return ''; } };
/** All living things under /Notes, with their paths, read with one question. */
function everything(userId) {
  const home = F.byPath(userId, HOME); if (!home || home.kind !== 'folder') return { home: null, nodes: [] };
  const rows = q('WITH RECURSIVE t(id) AS (SELECT id FROM nodes WHERE id = ? AND user_id = ? UNION ALL SELECT n.id FROM nodes n JOIN t ON n.parent_id = t.id WHERE n.trashed_at IS NULL) SELECT n.* FROM nodes n JOIN t ON n.id = t.id').all(home.id, userId);
  const by = new Map(rows.map((r) => [r.id, r])); const paths = new Map([[home.id, HOME]]);
  const path = (r) => { let p = paths.get(r.id); if (!p) { p = `${path(by.get(r.parent_id))}/${r.name}`; paths.set(r.id, p); } return p; };
  return { home, nodes: rows.filter((r) => r.id !== home.id).map((r) => ({ row: r, path: path(r) })) };
}
const view = ({ row: n, path }) => ({ id: n.id, parentId: n.parent_id, name: n.name, kind: n.kind, mime: n.mime, size: n.size, rev: n.rev, path, starred: !!n.starred, tags: json(n.tags, []), meta: json(n.meta, {}), createdAt: n.created_at, modifiedAt: n.modified_at, trashedAt: null });

export default function notes(app) {
  app.get('/api/notes/all', (ctx) => {
    const { home, nodes } = everything(ctx.user.id);
    return { home: home ? F.view(home) : null, folders: nodes.filter((x) => x.row.kind === 'folder').map(view), notes: nodes.filter((x) => isNote(x.row)).map((x) => ({ ...view(x), text: read(x.row) })), files: nodes.filter((x) => x.row.kind === 'file' && !isNote(x.row)).map(view) };
  });
  /** { id, name?, parentId? }: renames or moves a note and writes the links to it again. */
  app.post('/api/notes/move', async (ctx) => {
    const b = await ctx.json(); const me = ctx.user.id; const n = F.need(me, b.id); const path = F.pathOf(n); const patch = {};
    if (b.name !== undefined) patch.name = String(b.name); if (b.free) patch.onConflict = 'rename'; if (b.parentId !== undefined) patch.parentId = String(b.parentId);
    if (!Object.keys(patch).length) fail(400, 'nothing', 'Nothing to change.');
    if (!isNote(n) || !inHome(path)) return { node: F.view(F.update(me, n.id, patch, ctx.client)), links: 0, notes: 0 };
    return tx(() => {
      const old = everything(me).nodes.filter((x) => isNote(x.row)); const before = resolver(old.map((x) => ({ id: x.row.id, path: short(x.path) }))); const was = new Map(old.map((x) => [x.row.id, short(x.path)]));
      const m = F.update(me, n.id, patch, ctx.client); const newPath = F.pathOf(m); let links = 0; let changed = 0;
      if (inHome(newPath) && isNote(m)) {
        const next = everything(me).nodes.filter((x) => isNote(x.row)); const list = next.map((x) => ({ id: x.row.id, path: short(x.path) })); const after = resolver(list); const now = list.find((x) => x.id === n.id);
        for (const x of next) {
          if (x.row.size > BIG * 4) continue; const text = F.readBlob(x.row.blob).toString('utf8'); if (!text.includes('[')) continue;
          const r = relink(text, { id: n.id, before, after, now, pathBefore: was.get(x.row.id) ?? short(x.path), pathAfter: short(x.path) });
          if (r) { F.write(me, x.row.id, F.saveBuffer(Buffer.from(r.text)), { from: ctx.client }); links += r.count; if (x.row.id !== n.id) changed++; }
        }
      }
      return { node: F.view(F.row(me, n.id)), links, notes: changed };
    });
  });
}

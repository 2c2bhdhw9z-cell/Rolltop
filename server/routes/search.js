// Find: one question over files, records, letters and conversations. Every source is asked only for this user's things.
import { q, json } from '../db.js';
import * as F from '../files.js';
import { fold, wordsOf, int } from '../lib.js';
import { sources } from '../sources.js';

const providers = [];
/** Other routes add their own things: { type, label, order?, find(userId, words, limit) -> [{ title, detail, icon, app, args, at, score? }] } */
export const provide = (p) => providers.push(p);

/** How well a title fits: 0 when not all words are in it. */
export function rank(title, words, whole) {
  const t = fold(title); if (!words.every((w) => t.includes(w))) return 0;
  if (t === whole) return 100; if (t.startsWith(whole)) return 90; if (t.startsWith(words[0])) return 80;
  return words.every((w) => new RegExp(`(^|[^\\p{L}\\p{N}])${w}`, 'u').test(t)) ? 70 : 50;
}
const flat = (v, d = 0) => (typeof v === 'string' ? (v.startsWith('data:') ? '' : v.slice(0, 20000)) : typeof v === 'number' ? String(v) : v && typeof v === 'object' && d < 5 ? Object.values(v).map((x) => flat(x, d + 1)).join(' ') : '');
const best = (items, limit) => items.sort((a, b) => b.score - a.score || (b.at || 0) - (a.at || 0)).slice(0, limit).map(({ score, ...x }) => x);
const around = (body, words) => { const line = body.replace(/\s+/g, ' ').trim(); const i = fold(line).indexOf(words[0]); return i > 60 ? `…${line.slice(i - 30, i + 90)}` : line.slice(0, 120); };

const iconOf = (n) => (n.kind === 'folder' ? 'folder' : /\.sheet$|\.csv$/i.test(n.name) ? 'file-sheet' : /\.slides$/i.test(n.name) ? 'file-slides' : /^image\//.test(n.mime) ? 'file-image' : /^audio\//.test(n.mime) ? 'file-audio' : /^video\//.test(n.mime) ? 'file-video' : /pdf$/.test(n.mime) ? 'file-pdf' : /zip$/.test(n.mime) ? 'file-zip' : /^text\/(plain|markdown)/.test(n.mime) ? 'file-text' : 'file');
function findFiles(userId, words, whole, limit, raw) {
  const hits = new Map();
  const add = (n, score, snippet) => { const old = hits.get(n.id); if (!old || old.score < score) hits.set(n.id, { n, score, snippet: snippet ?? old?.snippet }); };
  for (const n of q('SELECT id, name, tags, modified_at FROM nodes WHERE user_id = ? AND trashed_at IS NULL AND parent_id IS NOT NULL').all(userId)) { const s = rank(n.name, words, whole); if (s) add(n, s); else if (n.tags !== '[]' && rank(`${n.name} ${json(n.tags, []).join(' ')}`, words, whole)) add(n, 40); }
  const rows = q("SELECT n.id, n.modified_at, snippet(files_fts, 3, '', '', '…', 14) AS snip FROM files_fts JOIN nodes n ON n.id = files_fts.node_id WHERE files_fts MATCH ? AND files_fts.user_id = ? AND n.trashed_at IS NULL ORDER BY bm25(files_fts, 0, 0, 8, 1) LIMIT ?").all((raw.match(/[\p{L}\p{N}]+/gu) || []).slice(0, 12).map((w) => `"${w}"*`).join(' '), userId, limit * 3);
  rows.forEach((n, i) => add(n, 30 - i / 1000, n.snip));
  return [...hits.values()].sort((a, b) => b.score - a.score || b.n.modified_at - a.n.modified_at).slice(0, limit).map(({ n, score, snippet }) => {
    const v = F.view(F.row(userId, n.id));
    return { type: 'file', id: v.id, title: v.name, detail: score < 40 && snippet ? snippet.replace(/\s+/g, ' ').trim() : v.path.split('/').slice(0, -1).join('/') || '/', icon: iconOf(v), app: 'file', args: { fileId: v.id, node: v }, at: v.modifiedAt }; // the desk knows which app opens it
  });
}
function findRecords(userId, src, words, whole, limit) {
  const out = [];
  for (const row of q('SELECT id, data, created_at, updated_at FROM records WHERE user_id = ? AND collection = ?').all(userId, src.collection)) {
    try {
      const data = json(row.data, null); if (!data || typeof data !== 'object') continue; const r = { ...data, id: row.id, createdAt: row.created_at, updatedAt: row.updated_at }; if (src.skip?.(r)) continue;
      const title = src.title(r); let score = title ? rank(title, words, whole) : 0; let body = '';
      if (!score) { body = src.fields.map((f) => flat(r[f])).filter(Boolean).join(' '); const all = fold(`${title} ${body}`); if (!words.every((w) => all.includes(w))) continue; score = 20; }
      out.push({ type: src.type, id: row.id, title: title || 'Untitled', detail: src.detail(r) || (body ? around(body, words) : ''), icon: src.icon, app: src.app, args: src.args(r), at: row.updated_at, score });
    } catch { /* an odd record must not break the search */ }
  }
  return best(out, limit);
}
export default function search(app) {
  app.get('/api/search', (ctx) => {
    const raw = (ctx.query.get('q') || '').normalize('NFC').slice(0, 300); const words = wordsOf(raw); if (!words.length) return { groups: [] };
    const whole = fold(raw).trim(); const limit = int(ctx.query.get('limit'), 8, 1, 100); const me = ctx.user.id; const groups = [];
    const only = ctx.query.get('type'); const want = (t) => !only || only.split(',').includes(t);
    if (want('file')) { const items = findFiles(me, words, whole, limit, raw); if (items.length) groups.push({ type: 'file', label: 'Files', items }); }
    for (const src of sources) if (want(src.type)) { const items = findRecords(me, src, words, whole, limit); if (items.length) groups.push({ type: src.type, label: src.label, items }); }
    for (const p of providers) if (want(p.type)) { try { const items = best(p.find(me, words, limit, whole).map((x) => ({ score: rank(x.title, words, whole) || 20, type: p.type, ...x })), limit); if (items.length) groups.push({ type: p.type, label: p.label, items }); } catch (e) { console.error('search', p.type, e); } }
    return { groups };
  });
}

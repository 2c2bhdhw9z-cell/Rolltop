// Everything that changes tasks goes through here, so that undo and reminders never miss a change.
import { useSyncExternalStore } from 'react';
import { store, os, newId, type Quick, type Rec, type RepeatRule } from '@rt/sdk';
import { apply, complete, keyOf, move, remindAt, reopen, type Book, type Drop, type P, type Patch, type Project, type T, type Task } from './logic';
import { clock, longDay } from './names';

type Col = 'items' | 'projects';
const cols = { items: store<Task>('tasks.items'), projects: store<Project>('tasks.projects') };
interface Step { label: string; merge?: string; at: number; list: Map<string, { col: Col; id: string; before: Rec<any> | null; after: Rec<any> | null }> }
let past: Step[] = []; let next: Step[] = []; let snap = { undo: '', redo: '' }; const subs = new Set<() => void>();
const tell = () => { snap = { undo: past[past.length - 1]?.label ?? '', redo: next[next.length - 1]?.label ?? '' }; subs.forEach((f) => f()); };
export const useHistory = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => snap);

const same = (a: any, b: any) => JSON.stringify(a) === JSON.stringify(b);
const SELF = new Set(['id', 'createdAt', 'updatedAt']);
/** Only the fields that differ; a field that went away is null. */
const diff = (from: any, to: any) => { const o: Record<string, any> = {}; for (const k of new Set([...Object.keys(from), ...Object.keys(to)])) if (!SELF.has(k) && !same(from[k], to[k])) o[k] = to[k] ?? null; return o; };
const ring = (id: string, before: T | null, after: T | null) => {
  const a = before ? remindAt(before) : null; const b = after ? remindAt(after) : null; if (a === b && (!b || before?.title === after?.title)) return; const key = `task-${id}`;
  if (b && b > Date.now()) os.remindAt({ at: b, title: after!.title, body: `Due ${[after!.due === keyOf(new Date(b)) ? (after!.time ? 'at' : 'today') : `on ${longDay(after!.due!)}${after!.time ? ' at' : ''}`, after!.time ? clock(after!.time) : ''].filter(Boolean).join(' ')}`, app: 'tasks', args: { id }, key }).catch((e) => os.fail(e, 'The reminder was not saved.')); else if (a) os.cancelReminder(key).catch(() => {});
};
async function write(list: Step['list'], back: boolean) {
  const jobs: Promise<any>[] = [];
  for (const col of ['items', 'projects'] as Col[]) {
    const s = cols[col] as any; const mine = [...list.values()].filter((c) => c.col === col); if (!mine.length) continue; const puts: any[] = []; const gone: string[] = [];
    for (const c of mine) {
      const from = back ? c.after : c.before; const to = back ? c.before : c.after; const cur = s.get(c.id);
      if (!to) { gone.push(c.id); if (col === 'items') ring(c.id, from, null); continue; }
      if (from && cur) { const d = diff(from, to); if (!Object.keys(d).length) continue; const nextRec = apply(cur, d as any); if (col === 'items') ring(c.id, cur, nextRec as T); puts.push({ rec: nextRec, d }); } else { if (col === 'items') ring(c.id, null, to); puts.push({ rec: to }); }
    }
    if (puts.length === 1 && puts[0].d) jobs.push(s.patch(puts[0].rec.id, puts[0].d)); else if (puts.length) jobs.push(s.putMany(puts.map((p) => p.rec))); if (gone.length) jobs.push(s.remove(gone));
  }
  await Promise.all(jobs);
}
/** One undoable step. Records are written whole; `removes` are deleted. */
export function change(label: string, o: { puts?: T[]; removes?: string[]; projects?: P[]; dropProjects?: string[]; merge?: string }): Promise<boolean> {
  const list: Step['list'] = new Map(); const add = (col: Col, rec: any | null, id: string) => { const before = (cols[col] as any).get(id) ?? null; if (!before && !rec) return; if (before && rec && !Object.keys(diff(before, rec)).length) return; list.set(`${col}:${id}`, { col, id, before, after: rec }); };
  o.puts?.forEach((r) => add('items', r, r.id)); o.removes?.forEach((id) => add('items', null, id)); o.projects?.forEach((r) => add('projects', r, r.id)); o.dropProjects?.forEach((id) => add('projects', null, id));
  if (!list.size) return Promise.resolve(true); const last = past[past.length - 1]; const now = Date.now();
  if (o.merge && last?.merge === o.merge && now - last.at < 4000 && [...list.keys()].every((k) => last.list.has(k))) { for (const [k, c] of list) last.list.get(k)!.after = c.after; last.at = now; } else past = [...past, { label, merge: o.merge, at: now, list }].slice(-100);
  next = []; tell(); return write(list, false).then(() => true, (e) => { past = past.filter((s) => s.list !== list); tell(); os.fail(e, 'That was not saved.'); return false; });
}
export function undo() { const s = past[past.length - 1]; if (!s) return false; past = past.slice(0, -1); next = [...next, { ...s, merge: undefined }]; tell(); write(s.list, true).catch((e) => os.fail(e, 'That could not be undone.')); return s.label; }
export function redo() { const s = next[next.length - 1]; if (!s) return false; next = next.slice(0, -1); past = [...past, s]; tell(); write(s.list, false).catch((e) => os.fail(e, 'That could not be done again.')); return s.label; }
/** A toast whose Undo takes back exactly the last step, if nothing came after it. */
export function say(text: string) { const s = past[past.length - 1]; os.toast(text, { action: { label: 'Undo', run: () => { if (past[past.length - 1] === s) undo(); else if (past.includes(s)) { past = past.filter((x) => x !== s); tell(); write(s.list, true).catch((e) => os.fail(e)); } } } }); }

export const named = (n: number, first?: string) => (n === 1 && first ? (first.length > 40 ? `“${first.slice(0, 38)}…”` : `“${first}”`) : `${n} tasks`);
/** Ticked just now: stays in its place for a moment, so that the eye can follow. */
const linger = new Map<string, any>(); let lingerSnap: ReadonlySet<string> = new Set(); const lingerSubs = new Set<() => void>(); const tellLinger = () => { lingerSnap = new Set(linger.keys()); lingerSubs.forEach((f) => f()); };
export const useLinger = () => useSyncExternalStore((f) => { lingerSubs.add(f); return () => { lingerSubs.delete(f); }; }, () => lingerSnap);
const hold = (ids: string[]) => { for (const id of ids) { clearTimeout(linger.get(id)); linger.set(id, setTimeout(() => { linger.delete(id); tellLinger(); }, 1100)); } tellLinger(); };

export function finish(book: Book, ids: string[], dayName: (k: string) => string) {
  const open = ids.filter((i) => book.byId.get(i) && !book.byId.get(i)!.done); if (!open.length) return; const r = complete(book, open, new Date(), newId); const first = book.byId.get(open[0])!; hold(r.puts.filter((t) => t.done && book.byId.has(t.id)).map((t) => t.id));
  change(open.length === 1 ? `Done: ${first.title}` : `${open.length} tasks done`, { puts: r.puts }); for (const id of open.slice(0, 20)) os.log({ app: 'tasks', verb: 'finished', title: book.byId.get(id)!.title, args: { id }, key: `done-${id}` });
  if (r.moved.length && open.length === 1) say(`Done. ${named(1, first.title)} comes back ${dayName(r.moved[0].to)}`); else if (r.under) say(`Done, with ${r.under === 1 ? 'one step' : `${r.under} steps`} under it`); else say(open.length === 1 ? `Done: ${named(1, first.title)}` : `${open.length} tasks done`);
}
export function unfinish(book: Book, ids: string[]) { const r = reopen(book, ids); change('Opened again', r); }
export const toggle = (book: Book, t: T, dayName: (k: string) => string) => (t.done ? unfinish(book, [t.id]) : finish(book, [t.id], dayName));
export function edit(book: Book, ids: string[], p: Patch | ((t: T) => Patch), label: string, o: { merge?: string; quiet?: boolean; deep?: boolean } = {}) {
  const puts = new Map<string, T>(); for (const id of ids) { const t = (cols.items.get(id) as T | undefined) ?? book.byId.get(id); if (!t) continue; const q = typeof p === 'function' ? p(t) : p; puts.set(id, apply(t, q)); if (o.deep) for (const k of book.below(id)) if (!puts.has(k.id)) puts.set(k.id, apply(k, q)); }
  return change(label, { puts: [...puts.values()], merge: o.merge });
}
export function removeTasks(book: Book, ids: string[]) { const all = [...new Set(ids.flatMap((i) => [i, ...book.below(i).map((k) => k.id)]))]; const t = book.byId.get(ids[0]); change(`Deleted ${named(ids.length, t?.title)}`, { removes: all }); const extra = all.length - ids.length; say(`Deleted ${named(ids.length, t?.title)}${extra > 0 ? ` and ${extra} under it` : ''}`); }
export function drop(book: Book, ids: string[], d: Drop, tag?: string) { const puts = move(book, ids, d, tag); return change(`Moved ${named(ids.length, book.byId.get(ids[0])?.title)}`, { puts }); }
export function skip(book: Book, t: T, to: string, dayName: (k: string) => string) { change('Skipped once', { puts: [{ ...t, due: to }] }); say(`Skipped. It comes back ${dayName(to)}`); }

export const TONES = ['rust', 'sky', 'moss', 'plum', 'brass', 'teal', 'rose', 'ink'];
export const newProject = (book: Book, name: string, tone?: string): P => ({ id: newId(), name: name.trim().slice(0, 80), tone: tone ?? TONES.find((t) => !book.plist.some((p) => p.tone === t && !p.archived)) ?? TONES[book.plist.length % 8], order: Date.now(), createdAt: Date.now(), updatedAt: Date.now() });

export interface Fresh { title: string; note?: string; due?: string; time?: string; priority?: number; tags?: string[]; repeat?: RepeatRule; project?: string; section?: string; parent?: string; order?: number }
/** Makes a task from the understood line and from where it was typed. A project that does not exist yet is made with it. */
export function fromQuick(book: Book, text: string, q: Quick, where: Patch, today: string): { task: T; project?: P } {
  const at = Date.now(); const raw = !q.title; const task: any = { id: newId(), createdAt: at, updatedAt: at, order: at, title: (raw ? text : q.title).trim().slice(0, 500) }; let project: P | undefined;
  for (const [k, v] of Object.entries(where)) if (v !== null && v !== undefined) task[k] = v;
  if (raw) return { task: apply(task, {}) };
  const day = q.spans.some((s) => s.kind === 'date' || s.kind === 'repeat'); if (q.due && (day || !where.due || (where.due === today && q.due > today))) task.due = q.due; if (q.time) { task.time = q.time; task.remind = 0; }
  if (q.repeat) task.repeat = q.repeat; if (q.priority) task.priority = q.priority; if (q.tags.length) task.tags = [...new Set([...(task.tags ?? []), ...q.tags])];
  if (q.project) { const old = book.plist.find((p) => p.name.toLowerCase() === q.project!.toLowerCase()); if (!old) project = newProject(book, q.project); if (task.project !== (old ?? project)!.id) { task.project = (old ?? project)!.id; delete task.section; } }
  return { task: apply(task, {}), project };
}
export const current = (id: string) => cols.items.get(id) as T | undefined;

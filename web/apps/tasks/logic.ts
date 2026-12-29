// The rules of the task list, without React and without the server. Tested in tests/unit/tasks-logic.test.mjs.
import { nextRepeat, type RepeatRule } from '../../sdk/when.ts';

export interface Task {
  title: string; note?: string; due?: string; time?: string; done?: boolean; doneAt?: number; priority?: number;
  project?: string; section?: string; tags?: string[]; parent?: string; order?: number; repeat?: RepeatRule;
  /** Minutes before the time (or before 9:00 on the day, without a time). */
  remind?: number;
  /** This is the ticked-off copy of a repeating task. */
  repeatOf?: string;
}
export type T = Task & { id: string; createdAt: number; updatedAt: number };
export interface Section { id: string; name: string }
export interface Project { name: string; tone?: string; order?: number; sections?: Section[]; archived?: boolean; board?: boolean; note?: string }
export type P = Project & { id: string; createdAt: number; updatedAt: number };
export type Patch = { [K in keyof Task]?: Task[K] | null };

const pad = (n: number) => String(n).padStart(2, '0');
export const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const dateOf = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const shift = (k: string, n: number) => { const d = dateOf(k); d.setDate(d.getDate() + n); return keyOf(d); };
export const daysBetween = (a: string, b: string) => Math.round((+dateOf(b) - +dateOf(a)) / 864e5);
export const mondayOf = (k: string) => shift(k, -((dateOf(k).getDay() + 6) % 7));

export const orderOf = (t: T) => t.order ?? t.createdAt ?? 0;
export type SortBy = 'own' | 'date' | 'priority' | 'name' | 'new';
const byOwn = (a: T, b: T) => orderOf(a) - orderOf(b) || (a.id < b.id ? -1 : 1);
const byDay = (a: T, b: T) => (a.due ?? '9').localeCompare(b.due ?? '9') || (a.time ?? '99').localeCompare(b.time ?? '99') || byOwn(a, b);
export const sorters: Record<SortBy, (a: T, b: T) => number> = {
  own: byOwn, date: byDay, priority: (a, b) => (b.priority ?? 0) - (a.priority ?? 0) || byDay(a, b), name: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }) || byOwn(a, b), new: (a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0),
};
/** Within one day: what has a time first, by time; the rest in the person's own order. */
export const withinDay = (a: T, b: T) => (a.time ?? '99').localeCompare(b.time ?? '99') || byOwn(a, b);

export class Book {
  byId = new Map<string, T>(); kids = new Map<string, T[]>(); projects = new Map<string, P>(); private names = new Map<string, P>(); items: T[]; plist: P[]; today: string;
  constructor(items: T[], plist: P[], today: string) {
    this.items = items; this.plist = plist; this.today = today;
    for (const t of items) this.byId.set(t.id, t);
    for (const p of plist) { this.projects.set(p.id, p); this.names.set(p.name.toLowerCase(), p); }
    for (const t of items) if (t.parent && t.parent !== t.id && this.byId.has(t.parent)) { const l = this.kids.get(t.parent); if (l) l.push(t); else this.kids.set(t.parent, [t]); }
    for (const l of this.kids.values()) l.sort(byOwn);
  }
  /** Other apps may write a project's name instead of its id. A project that is gone counts as none. */
  projectOf(t: T): P | undefined { return t.project ? this.projects.get(t.project) ?? this.names.get(t.project.toLowerCase()) : undefined; }
  sectionOf(t: T): string | undefined { const p = this.projectOf(t); return p?.sections?.some((s) => s.id === t.section) ? t.section : undefined; }
  parentOf(t: T): T | undefined { return t.parent && t.parent !== t.id ? this.byId.get(t.parent) : undefined; }
  childrenOf(id: string): T[] { return this.kids.get(id) ?? []; }
  below(id: string, seen = new Set<string>()): T[] { if (seen.has(id)) return []; seen.add(id); return this.childrenOf(id).flatMap((c) => [c, ...this.below(c.id, seen)]); }
  depthOf(t: T): number { let n = 0; let p = this.parentOf(t); while (p && n < 9) { n++; p = this.parentOf(p); } return n; }
  isLate(t: T): boolean { return !t.done && !!t.due && t.due < this.today; }
  progress(id: string): { done: number; all: number } | null { const k = this.childrenOf(id); return k.length ? { done: k.filter((x) => x.done).length, all: k.length } : null; }
}

export interface Row { t: T; depth: number; kids: number; folded: boolean; /** shown without its parent */ loose?: boolean }
export interface Group {
  key: string; title: string; sub?: string; tone?: string; rows: Row[]; count: number;
  /** What a task gets when it is dropped or added here. Missing: it cannot be dropped here. */
  patch?: Patch;
  /** Rows can be put in any order. */
  free?: boolean; late?: boolean; closed?: boolean; section?: string; project?: string; hint?: string; done?: boolean; month?: boolean;
}

/** A flat list of rows: each task that fits, with everything under it, unless it is folded. */
export function rowsOf(book: Book, list: T[], sort: (a: T, b: T) => number, folded: Record<string, boolean>, nest = true): Row[] {
  const inside = new Set(list.map((t) => t.id)); const out: Row[] = []; const seen = new Set<string>();
  const covered = (t: T) => { let p = book.parentOf(t); let n = 0; while (p && n++ < 9) { if (inside.has(p.id)) return true; p = book.parentOf(p); } return false; };
  const put = (t: T, depth: number, loose: boolean) => {
    if (seen.has(t.id)) return; seen.add(t.id); const kids = nest ? book.childrenOf(t.id) : []; const shut = !!folded[t.id];
    out.push({ t, depth, kids: book.childrenOf(t.id).length, folded: shut, loose }); if (!shut) for (const k of kids) put(k, depth + 1, false);
  };
  for (const t of [...list].sort(sort)) if (!nest || !covered(t)) put(t, 0, !!book.parentOf(t));
  return out;
}

export interface ViewOptions { sort: SortBy; folded: Record<string, boolean>; linger: ReadonlySet<string>; names: { day: (k: string) => string; sub: (k: string) => string; month: (k: string) => string }; doneShown?: number }

export function groupsFor(view: string, book: Book, o: ViewOptions): Group[] {
  const { today } = book; const open = book.items.filter((t) => !t.done || o.linger.has(t.id)); const sort = sorters[o.sort]; const free = o.sort === 'own';
  const group = (g: Omit<Group, 'rows' | 'count'>, list: T[], by = sort, nest = true): Group => { const rows = rowsOf(book, list, by, o.folded, nest); return { ...g, rows, count: rows.filter((r) => !r.depth && !r.t.done).length }; };
  const doneOn = (k: string) => book.items.filter((t) => t.done && t.doneAt && !o.linger.has(t.id) && keyOf(new Date(t.doneAt)) === k).sort((a, b) => b.doneAt! - a.doneAt!);
  const flat = (g: Omit<Group, 'rows' | 'count'>, list: T[]): Group => ({ ...g, rows: list.map((t) => ({ t, depth: 0, kids: book.childrenOf(t.id).length, folded: true, loose: !!book.parentOf(t) })), count: list.length });
  if (view === 'today') {
    const late = open.filter((t) => t.due && t.due < today); const now = open.filter((t) => t.due === today); const done = doneOn(today);
    return [...(late.length ? [group({ key: 'late', title: 'Overdue', late: true }, late, byDay)] : []), group({ key: `day:${today}`, title: late.length ? 'Today' : '', patch: { due: today }, free: true }, now, withinDay), ...(done.length ? [flat({ key: 'done', title: 'Done today', done: true, closed: true }, done)] : [])];
  }
  if (view === 'upcoming') {
    const out: Group[] = []; const late = open.filter((t) => t.due && t.due < today); if (late.length) out.push(group({ key: 'late', title: 'Overdue', late: true }, late, byDay));
    for (let i = 0; i < 14; i++) { const k = shift(today, i); const l = open.filter((t) => t.due === k); if (i < 8 || l.length) out.push(group({ key: `day:${k}`, title: o.names.day(k), sub: o.names.sub(k), patch: { due: k }, free: true }, l, withinDay)); }
    const months = new Map<string, T[]>(); for (const t of open) if (t.due && t.due >= shift(today, 14)) { const m = t.due.slice(0, 7); const l = months.get(m); if (l) l.push(t); else months.set(m, [t]); }
    for (const m of [...months.keys()].sort()) out.push(group({ key: `month:${m}`, title: o.names.month(`${m}-01`), month: true }, months.get(m)!, byDay));
    return out;
  }
  if (view === 'all') {
    const none = open.filter((t) => !book.projectOf(t)); const out = [group({ key: 'none', title: 'No project', patch: { project: null, section: null }, free }, none)];
    for (const p of book.plist) { const l = open.filter((t) => book.projectOf(t) === p); if (l.length || !p.archived) out.push(group({ key: `p:${p.id}`, title: p.name, tone: p.tone, project: p.id, patch: { project: p.id, section: null }, free }, l)); }
    return out.filter((g) => g.rows.length || g.key !== 'none');
  }
  if (view === 'none') return [group({ key: 'none', title: '', patch: { project: null, section: null }, free }, open.filter((t) => !book.projectOf(t)))];
  if (view.startsWith('p:')) {
    const p = book.projects.get(view.slice(2)); if (!p) return []; const mine = open.filter((t) => book.projectOf(t) === p); const done = book.items.filter((t) => t.done && !o.linger.has(t.id) && book.projectOf(t) === p && !book.parentOf(t)).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
    const top = mine.filter((t) => !book.sectionOf(t)); const secs = p.sections ?? [];
    return [group({ key: 'top', title: '', patch: { project: p.id, section: null }, free }, top), ...secs.map((s) => group({ key: `s:${s.id}`, title: s.name, section: s.id, patch: { project: p.id, section: s.id }, free }, mine.filter((t) => book.sectionOf(t) === s.id))), ...(done.length ? [flat({ key: 'done', title: 'Done', done: true, closed: true }, done)] : [])];
  }
  if (view.startsWith('t:')) {
    const tag = view.slice(2).toLowerCase(); return [group({ key: view, title: '', patch: {}, free }, open.filter((t) => t.tags?.some((x) => x.toLowerCase() === tag)))];
  }
  if (view === 'done') {
    const list = book.items.filter((t) => t.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)).slice(0, o.doneShown ?? 100); const days = new Map<string, T[]>();
    for (const t of list) { const k = t.doneAt ? keyOf(new Date(t.doneAt)) : ''; const l = days.get(k); if (l) l.push(t); else days.set(k, [t]); }
    return [...days].map(([k, l]) => flat({ key: `done:${k}`, title: k ? o.names.day(k) : 'Some time', sub: k ? o.names.sub(k) : '', done: true }, l));
  }
  return [];
}

/** The seven days of a week, and what has no day yet. */
export function weekGroups(book: Book, monday: string, o: ViewOptions): { days: Group[]; tray: Group } {
  const open = book.items.filter((t) => !t.done || o.linger.has(t.id)); const g = (key: string, title: string, patch: Patch, list: T[], sub?: string): Group => ({ key, title, sub, patch, free: true, rows: rowsOf(book, list, withinDay, {}, false), count: list.filter((t) => !t.done).length });
  return { days: Array.from({ length: 7 }, (_, i) => { const k = shift(monday, i); return g(`day:${k}`, o.names.day(k), { due: k }, open.filter((t) => t.due === k), o.names.sub(k)); }), tray: g('nodate', 'No date', { due: null, time: null }, open.filter((t) => !t.due && !book.parentOf(t))) };
}

/** Everything that has each of the words in its title, note, tags or project. */
export function find(book: Book, text: string): T[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean); if (!words.length) return [];
  return book.items.filter((t) => { const s = [t.title, t.note, ...(t.tags ?? []).map((x) => `#${x}`), book.projectOf(t)?.name].filter(Boolean).join('\n').toLowerCase(); return words.every((w) => s.includes(w)); })
    .sort((a, b) => Number(!!a.done) - Number(!!b.done) || (a.done ? (b.doneAt ?? 0) - (a.doneAt ?? 0) : byDay(a, b)));
}

// ---- changes. Each returns whole records to write.

const clean = <X extends object>(o: X): X => { for (const k of Object.keys(o)) { const v = (o as any)[k]; if (v === null || v === undefined || (k !== 'title' && v === '') || (Array.isArray(v) && !v.length)) delete (o as any)[k]; } return o; };
export const apply = (t: T, p: Patch): T => clean({ ...t, ...p } as any);

/** Ticks tasks off. A repeating one leaves a done copy behind and moves on to its next day. */
export function complete(book: Book, ids: string[], now: Date, newId: () => string): { puts: T[]; moved: { t: T; to: string }[]; under: number } {
  const puts = new Map<string, T>(); const moved: { t: T; to: string }[] = []; let under = 0; const at = +now; const today = keyOf(now);
  for (const id of ids) {
    const t = book.byId.get(id); if (!t || t.done || puts.get(id)?.done) continue;
    const next = t.repeat ? nextRepeat(t.repeat, t.repeat.fromDone ? today : t.due ?? today, today) : null;
    if (next) {
      const { repeat: _r, remind: _m, ...rest } = t; const copy = clean({ ...rest, id: newId(), done: true, doneAt: at, repeatOf: t.id, createdAt: at }) as T; puts.set(copy.id, copy);
      puts.set(t.id, { ...t, due: next }); for (const k of book.below(t.id)) if (k.done) puts.set(k.id, apply(k, { done: null, doneAt: null })); moved.push({ t, to: next });
    } else {
      puts.set(t.id, { ...t, done: true, doneAt: at }); for (const k of book.below(t.id)) if (!k.done) { puts.set(k.id, { ...k, done: true, doneAt: at }); under++; }
    }
  }
  return { puts: [...puts.values()], moved, under };
}
/** Takes the tick away. The done copy of a repeating task goes back into its series if that is still open. */
export function reopen(book: Book, ids: string[]): { puts: T[]; removes: string[] } {
  const puts = new Map<string, T>(); const removes: string[] = [];
  for (const id of ids) {
    const t = book.byId.get(id); if (!t?.done) continue; const from = t.repeatOf ? puts.get(t.repeatOf) ?? book.byId.get(t.repeatOf) : undefined;
    if (from && !from.done && t.due && from.due && from.due > t.due) { removes.push(t.id); puts.set(from.id, { ...from, due: t.due }); continue; }
    puts.set(t.id, apply(t, { done: null, doneAt: null })); let p = book.parentOf(t); let n = 0; while (p && n++ < 9) { if (p.done && !puts.has(p.id)) puts.set(p.id, apply(p, { done: null, doneAt: null })); p = book.parentOf(p); }
  }
  return { puts: [...puts.values()], removes };
}

/** Numbers for `n` things between two neighbours, or null when there is no room and all must be numbered again. */
export function between(a: number | null, b: number | null, n: number): number[] | null {
  if (a === null && b === null) return Array.from({ length: n }, (_, i) => Date.now() + i);
  if (a === null) return Array.from({ length: n }, (_, i) => b! - (n - i) * 1000); if (b === null) return Array.from({ length: n }, (_, i) => a + (i + 1) * 1000);
  const step = (b - a) / (n + 1); return step > 0.01 ? Array.from({ length: n }, (_, i) => a + step * (i + 1)) : null;
}

export interface Drop { group: Group; /** row before which it lands; null: at the end */ before: string | null; depth: number }
/** Moves tasks into a group, at a place, under a parent. */
export function move(book: Book, ids: string[], drop: Drop, tag?: string): T[] {
  const { group } = drop; const dragged = new Set(ids); const all = ids.map((i) => book.byId.get(i)).filter((t): t is T => !!t); const roots = all.filter((t) => { let p = book.parentOf(t); let n = 0; while (p && n++ < 9) { if (dragged.has(p.id)) return false; p = book.parentOf(p); } return true; });
  const gone = new Set(roots.flatMap((t) => [t.id, ...book.below(t.id).map((k) => k.id)])); const rows = group.rows.filter((r) => !gone.has(r.t.id));
  let i = drop.before ? rows.findIndex((r) => r.t.id === drop.before) : rows.length; if (i < 0) i = rows.length;
  let parent: T | undefined; if (drop.depth > 0) for (let k = i - 1; k >= 0; k--) { if (rows[k].depth === drop.depth - 1) { parent = rows[k].t; break; } if (rows[k].depth < drop.depth - 1) break; }
  const depth = parent ? drop.depth : 0; const sib = (from: number, by: 1 | -1) => { for (let k = from; k >= 0 && k < rows.length; k += by) { if (rows[k].depth === depth) return rows[k].t; if (rows[k].depth < depth) return null; } return null; };
  const byDate = group.key.startsWith('day:') || group.key === 'nodate'; const puts = new Map<string, T>();
  const patchFor = (t: T): Patch => {
    const p: Patch = { ...(group.patch ?? {}) }; if (tag && !t.tags?.includes(tag)) p.tags = [...(t.tags ?? []), tag];
    if (parent) { p.parent = parent.id; p.project = parent.project ?? null; p.section = parent.section ?? null; if (byDate && !t.due) delete p.due; }
    else if (t.parent) { const shown = group.rows.some((r) => r.t.id === t.id && !r.loose); if (!byDate || shown) p.parent = null; }
    return p;
  };
  const patches = roots.map((t) => apply(t, patchFor(t))); const before = sib(i - 1, -1); const after = sib(i, 1);
  // Things with a time stay in the order of their times, so they are no neighbours to measure from.
  const usable = (t: T | null) => (t && !(byDate && t.time) ? orderOf(t) : null); let nums = between(usable(before), usable(after), roots.length);
  if (group.free) {
    if (!nums) {
      const list = rows.filter((r) => r.depth === depth && (depth === 0 || r.t.parent === parent?.id)).map((r) => r.t); const k = after ? list.indexOf(after) : list.length; list.splice(k < 0 ? list.length : k, 0, ...patches); const base = orderOf(list.find((t) => !gone.has(t.id)) ?? list[0]);
      list.forEach((t, n) => puts.set(t.id, { ...t, order: base + n * 1000 })); nums = [];
    } else patches.forEach((t, n) => puts.set(t.id, { ...t, order: nums![n] }));
  } else patches.forEach((t) => puts.set(t.id, t));
  for (const t of patches) { const old = book.byId.get(t.id)!; if (old.project !== t.project || old.section !== t.section) for (const k of book.below(t.id)) puts.set(k.id, apply(puts.get(k.id) ?? k, { project: t.project ?? null, section: t.section ?? null })); }
  return [...puts.values()];
}

/** When the reminder should ring, or null. */
export function remindAt(t: Task): number | null {
  if (t.done || t.remind === undefined || t.remind === null || !t.due) return null; const [y, m, d] = t.due.split('-').map(Number); const [h, i] = (t.time ?? '09:00').split(':').map(Number);
  return +new Date(y, m - 1, d, h, i) - t.remind * 60000;
}

// ---- looking back
export interface Stats {
  total: number; today: number; week: number; month: number; open: number; late: number; days: { day: string; n: number }[]; weekdays: number[];
  onTime: { good: number; all: number }; wait: number | null; best: { day: string; n: number } | null; run: number; projects: { id: string; name: string; tone?: string; open: number; done: number }[];
}
export function statsOf(book: Book, span = 28): Stats {
  const done = book.items.filter((t) => t.done && t.doneAt); const count = new Map<string, number>(); for (const t of done) { const k = keyOf(new Date(t.doneAt!)); count.set(k, (count.get(k) ?? 0) + 1); }
  const { today } = book; const days = Array.from({ length: span }, (_, i) => { const day = shift(today, i - span + 1); return { day, n: count.get(day) ?? 0 }; }); const monday = mondayOf(today); const from = days[0].day; const recent = done.filter((t) => { const k = keyOf(new Date(t.doneAt!)); return k >= from && k <= today; });
  const weekdays = [0, 0, 0, 0, 0, 0, 0]; for (const t of recent) weekdays[(new Date(t.doneAt!).getDay() + 6) % 7]++;
  const dated = recent.filter((t) => t.due); const good = dated.filter((t) => keyOf(new Date(t.doneAt!)) <= t.due!).length; const own = recent.filter((t) => !t.repeatOf); const waits = own.map((t) => (t.doneAt! - t.createdAt) / 864e5).filter((n) => n >= 0).sort((a, b) => a - b);
  let run = 0; for (let k = count.get(today) ? today : shift(today, -1); count.get(k); k = shift(k, -1)) run++;
  const open = book.items.filter((t) => !t.done); const best = days.reduce<{ day: string; n: number } | null>((m, d) => (d.n > (m?.n ?? 0) ? d : m), null);
  const projects = book.plist.map((p) => ({ id: p.id, name: p.name, tone: p.tone, open: open.filter((t) => book.projectOf(t) === p).length, done: done.filter((t) => book.projectOf(t) === p).length })).filter((p) => p.open + p.done > 0);
  return { total: done.length, today: count.get(today) ?? 0, week: [...count].reduce((n, [k, v]) => n + (k >= monday && k <= today ? v : 0), 0), month: recent.length, open: open.length, late: open.filter((t) => book.isLate(t)).length, days, weekdays, onTime: { good, all: dated.length }, wait: waits.length ? waits[Math.floor(waits.length / 2)] : null, best, run, projects };
}

/** The open tasks of some groups as a Markdown checklist. */
export function toMarkdown(title: string, groups: Group[], when: (t: T) => string, projectName: (t: T) => string | undefined): string {
  const line = (r: Row) => `${'  '.repeat(r.depth)}- [${r.t.done ? 'x' : ' '}] ${r.t.title}${r.t.priority ? ` ${'!'.repeat(r.t.priority)}` : ''}${r.t.due ? ` (${when(r.t)})` : ''}${(r.t.tags ?? []).map((x) => ` #${x}`).join('')}${r.t.note ? `\n${r.t.note.split('\n').map((l) => `${'  '.repeat(r.depth + 1)}${l}`).join('\n')}` : ''}`;
  void projectName; return `# ${title}\n${groups.filter((g) => g.rows.length).map((g) => `${g.title ? `\n## ${g.title}${g.sub ? `, ${g.sub}` : ''}\n` : ''}\n${g.rows.map(line).join('\n')}\n`).join('')}`;
}
/** Lines of pasted text as titles: takes away bullets, boxes and numbers. A ticked box is left out. */
export function linesOf(text: string): string[] {
  return text.split(/\r?\n/).filter((l) => !/^\s*(?:[-*+]\s+)?\[[xX]\]/.test(l)).map((l) => l.replace(/^\s*(?:[-*+•–]\s+)?(?:\[ ?\]\s*)?(?:\d{1,3}[.)]\s+)?/, '').trim()).filter((l) => l && !/^#{1,6}\s/.test(l) && !/^[-=_*]{3,}$/.test(l));
}

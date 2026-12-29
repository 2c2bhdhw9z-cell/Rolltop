// All notes of this person in memory: who links to whom, tags, search. Kept right by the live messages of the desk.
import { useSyncExternalStore } from 'react';
import { api, addDays, dayKey, ending, files, formatLongDay, fromDayKey, live, stem, type FileNode } from '@rt/sdk';
import { linksIn, mask, resolver, tagsIn } from '../../../server/notes-text.js';
import { headingKey } from './markdown';

export interface NoteLink { at: number; end: number; from: number; to: number; target: string; heading: string; alias: string; embed: boolean; wiki: boolean }
export interface Head { level: number; text: string; at: number }
export interface Note { id: string; node: FileNode; title: string; path: string; folder: string; text: string; low: string; masked: string; links: NoteLink[]; tags: string[]; heads: Head[]; excerpt: string; todo: number; done: number }
export const HOME = '/Notes'; export const DAYS = 'Days'; export const TEMPLATES = 'Templates'; export const PICTURES = 'Pictures';
const PLAIN = [/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, /\[\[(?:[^[\]|]*\|)?([^[\]]*)\]\]/g, /\[([^\]]*)\]\([^)]*\)/g];
export const plainText = (s: string) => s.replace(PLAIN[0], '').replace(PLAIN[1], '$1').replace(PLAIN[2], '$1').replace(/^\s*(?:#{1,6}\s+|>\s?|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/gm, '').replace(/[*_~`]{1,3}|==/g, '').replace(/^\|?[\s:|-]{5,}$/gm, '').replace(/\s*\|\s*/g, ' ');
export const countWords = (s: string) => (s.match(/[\p{L}\p{N}]+(?:['’.,-][\p{L}\p{N}]+)*/gu) || []).length;
export function headsOf(masked: string): Head[] { const out: Head[] = []; const re = /^ {0,3}(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/gm; let m; while ((m = re.exec(masked))) out.push({ level: m[1].length, text: plainText(m[2]).trim(), at: m.index }); return out; }
function read(node: FileNode, raw: string): Note {
  const text = raw.replace(/\r\n?/g, '\n'); const masked = mask(text); const rel = node.path.slice(HOME.length + 1); const cut = rel.lastIndexOf('/');
  const boxes = masked.match(/^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]/gm) || []; const done = boxes.filter((b) => /x\]$/i.test(b)).length;
  return { id: node.id, node, title: stem(node.name), path: rel.replace(/\.md$/i, ''), folder: cut < 0 ? '' : rel.slice(0, cut), text, low: text.toLowerCase(), masked, links: linksIn(text, masked) as NoteLink[], tags: [...new Map((tagsIn(text, masked) as { tag: string }[]).map((t) => [t.tag.toLowerCase(), t.tag])).values()], heads: headsOf(masked), excerpt: plainText(text.replace(/^---\n[\s\S]*?\n---\n?/, '').slice(0, 600)).replace(/\s+/g, ' ').trim().slice(0, 160), todo: boxes.length - done, done };
}
const isDay = (n: Pick<Note, 'folder' | 'title'>) => n.folder === DAYS && /^\d{4}-\d{2}-\d{2}$/.test(n.title);
export const dayOf = (n: Pick<Note, 'folder' | 'title'> | null | undefined) => (n && isDay(n) ? n.title : null);
/** What a note is called on screen: a day note by its day. */
export const nameOf = (n: Pick<Note, 'folder' | 'title'>) => { if (!isDay(n)) return n.title; const today = dayKey(); if (n.title === today) return 'Today'; if (n.title === dayKey(addDays(new Date(), -1))) return 'Yesterday'; const d = fromDayKey(n.title); return `${formatLongDay(d)}${d.getFullYear() === new Date().getFullYear() ? '' : ` ${d.getFullYear()}`}`; };

export interface Mention { note: Note; link: NoteLink }
/** One moment of the whole book. The expensive parts are worked out when somebody asks. */
export class Snap {
  constructor(readonly ready: boolean, readonly error: any, readonly home: FileNode | null, readonly map: Map<string, Note>, readonly folders: FileNode[], readonly pics: Map<string, FileNode>, readonly names: number) {}
  private memo: Record<string, any> = {}; private once<T>(k: string, f: () => T): T { return k in this.memo ? this.memo[k] : (this.memo[k] = f()); }
  get notes(): Note[] { return this.once('notes', () => [...this.map.values()].filter((n) => n.folder !== TEMPLATES && !n.folder.startsWith(`${TEMPLATES}/`))); }
  get templates(): Note[] { return this.once('templates', () => [...this.map.values()].filter((n) => n.folder === TEMPLATES).sort((a, b) => a.title.localeCompare(b.title))); }
  get resolve(): (target: string, from?: string) => Note | null { return this.once('resolve', () => resolver([...this.map.values()]) as any); }
  /** id -> the places that link to it; and the links that lead nowhere yet. */
  private get web() { return this.once('web', () => { const back = new Map<string, Mention[]>(); const lost = new Map<string, { name: string; from: Note[] }>(); for (const n of this.notes) for (const l of n.links) { if (!l.target) continue; const to = this.resolve(l.target, n.path); if (to) { if (to.id === n.id) continue; const b = back.get(to.id); if (b) b.push({ note: n, link: l }); else back.set(to.id, [{ note: n, link: l }]); } else if (l.wiki && !/\.[a-z0-9]{2,5}$/i.test(l.target)) { const k = l.target.toLowerCase(); const b = lost.get(k); if (b) { if (!b.from.includes(n)) b.from.push(n); } else lost.set(k, { name: l.target, from: [n] }); } } return { back, lost }; }); }
  back(id: string): Mention[] { return this.web.back.get(id) || []; }
  get lost() { return [...this.web.lost.values()]; }
  get tags(): { tag: string; count: number }[] { return this.once('tags', () => { const m = new Map<string, { tag: string; count: number }>(); for (const n of this.notes) for (const t of n.tags) { const k = t.toLowerCase(); const e = m.get(k); if (e) e.count++; else m.set(k, { tag: t, count: 1 }); } return [...m.values()].sort((a, b) => a.tag.localeCompare(b.tag)); }); }
  picture(src: string, folder: string): FileNode | null { const s = src.replace(/^\.\//, '').toLowerCase(); const abs = s.startsWith('/notes/') ? s.slice(7) : s.replace(/^\//, ''); return (folder && this.pics.get(`${folder.toLowerCase()}/${abs}`)) || this.pics.get(abs) || this.pics.get(`${PICTURES.toLowerCase()}/${abs}`) || null; }
  /** Places in other notes that say the name of this one without linking it. */
  loose(note: Note): { note: Note; at: number; end: number }[] {
    const name = note.title.toLowerCase(); if (name.length < 3 || /^new note( \d+)?$/.test(name)) return []; const out: { note: Note; at: number; end: number }[] = []; const letter = /[\p{L}\p{N}]/u;
    for (const n of this.notes) { if (n.id === note.id) continue; const low = n.masked.toLowerCase(); for (let i = low.indexOf(name); i >= 0; i = low.indexOf(name, i + 1)) { const e = i + name.length; if ((i && letter.test(low[i - 1])) || (e < low.length && letter.test(low[e])) || n.links.some((l) => i < l.end && e > l.at)) continue; const line = low.slice(low.lastIndexOf('\n', i) + 1, i); if (/\]\([^)]*$|https?:\/\/\S*$/.test(line)) continue; out.push({ note: n, at: i, end: e }); break; } if (out.length > 60) break; }
    return out;
  }
}
let map = new Map<string, Note>(); let folders: FileNode[] = []; let pics = new Map<string, FileNode>(); let home: FileNode | null = null; let ready = false; let error: any = null; let names = 0; let asked = false;
let snap = new Snap(false, null, null, map, folders, pics, 0); const subs = new Set<() => void>();
const tell = (renamed = true) => { if (renamed) names++; snap = new Snap(ready, error, home, map, folders, pics, names); subs.forEach((f) => f()); };
export const loadBook = async () => {
  asked = true; try { const r = await api.get('notes/all'); home = r.home; folders = r.folders; const old = map; map = new Map(r.notes.map((n: any) => { const { text, ...node } = n; const o = old.get(node.id); return [node.id, o && o.node.rev === node.rev && o.node.path === node.path ? { ...o, node } : read(node, text)]; })); pics = new Map(r.files.map((f: FileNode) => [f.path.slice(HOME.length + 1).toLowerCase(), f])); ready = true; error = null; } catch (e) { error = e; } tell();
};
let timer: any = 0; const later = () => { clearTimeout(timer); timer = setTimeout(loadBook, 90); };
const inHome = (p: string) => p.toLowerCase().startsWith('/notes/'); const isMd = (n: FileNode) => ending(n.name) === '.md';
live.on('files', async (m) => {
  if (!asked) return; const n = m.node as FileNode; const here = inHome(n.path) && !n.trashedAt && m.verb !== 'destroyed';
  if (n.kind === 'folder') { if (inHome(n.path) || n.path.toLowerCase() === '/notes' || inHome(m.oldPath || '') || (m.oldPath || '').toLowerCase() === '/notes' || folders.some((f) => f.id === n.id) || home?.id === n.id) later(); return; }
  if (!isMd(n)) { let hit = false; for (const [k, f] of pics) if (f.id === n.id) { pics.delete(k); hit = true; } if (here) { pics.set(n.path.slice(HOME.length + 1).toLowerCase(), n); hit = true; } if (hit) { pics = new Map(pics); tell(); } return; }
  const old = map.get(n.id); if (!here) { if (old) { map = new Map(map); map.delete(n.id); tell(); } return; }
  if (old && old.node.rev >= n.rev) { if (old.node.path === n.path) { map = new Map(map).set(n.id, { ...old, node: n }); tell(false); } else { map = new Map(map).set(n.id, read(n, old.text)); tell(); } return; }
  try { const text = await files.readText(n.id); const now = map.get(n.id); if (now && now.node.rev > n.rev) return; map = new Map(map).set(n.id, read(now && now.node.rev === n.rev ? now.node : n, text)); tell(!old || old.node.path !== n.path); } catch { /* gone in the meantime */ }
});
live.on('resync', () => { if (asked) loadBook(); });
export const useBook = () => useSyncExternalStore((f) => { subs.add(f); if (!asked) loadBook(); return () => { subs.delete(f); }; }, () => snap);
export const book = () => snap;
export const whenReady = () => (snap.ready ? Promise.resolve(snap) : new Promise<Snap>((ok) => { const f = () => { if (snap.ready || snap.error) { subs.delete(f); ok(snap); } }; subs.add(f); if (!asked) loadBook(); }));

/* ---- things to do ---- */
/** A name that can be a file and the target of a link. */
export const cleanTitle = (s: string) => s.replace(/[\u0000-\u001f]/g, ' ').replace(/\[/g, '(').replace(/\]/g, ')').replace(/[/\\|]/g, '-').replace(/[#^]/g, '').replace(/\s+/g, ' ').replace(/^\.+/, '').trim().slice(0, 120).trim();
export async function makeNote(o: { title: string; folder?: string; text?: string; auto?: boolean }): Promise<FileNode> {
  const where = o.folder ? `${HOME}/${o.folder}` : HOME; const dir = await files.ensure(where); const node = await files.create(dir.id, `${cleanTitle(o.title) || 'New note'}.md`, o.text || '');
  const full = o.auto ? await files.update(node.id, { meta: { auto: true } }) : node; map = new Map(map).set(full.id, map.get(full.id) || read(full, o.text || '')); tell(); return full;
}
export const moveNote = async (id: string, to: { name?: string; parentId?: string; free?: boolean }) => (await api.post('notes/move', { id, ...to })) as { node: FileNode; links: number; notes: number };
/** The first line of a note as its name, or ''. */
export function nameFrom(text: string) { const l = text.replace(/^---\n[\s\S]*?\n---\n?/, '').split('\n').find((x) => plainText(x).trim()); if (!l) return ''; const t = cleanTitle(plainText(l)); return t.length <= 60 ? t : t.slice(0, 60).replace(/\s+\S*$/, ''); }

/* ---- search ---- */
export interface Hit { note: Note; score: number; count: number; bits: { at: number; end: number; text: string; marks: [number, number][] }[] }
/** Words, "exact words", -without, #tag. */
export function findNotes(s: Snap, q: string, limit = 200): Hit[] {
  const want: string[] = []; const not: string[] = []; const tags: string[] = []; for (const m of q.toLowerCase().matchAll(/(-?)"([^"]+)"?|(\S+)/g)) { if (m[2]) (m[1] ? not : want).push(m[2]); else if (/^-./.test(m[3])) not.push(m[3].slice(1)); else if (/^#./.test(m[3])) tags.push(m[3].slice(1)); else if (m[3] !== '#' && m[3] !== '-' && m[3] !== '"') want.push(m[3]); }
  if (!want.length && !tags.length && !not.length) return []; const out: Hit[] = [];
  for (const n of s.notes) {
    const title = `${n.title} ${nameOf(n)}`.toLowerCase(); if (!tags.every((t) => n.tags.some((x) => x.toLowerCase() === t || x.toLowerCase().startsWith(`${t}/`)))) continue; if (not.some((w) => title.includes(w) || n.low.includes(w)) || !want.every((w) => title.includes(w) || n.low.includes(w))) continue;
    let score = 0; let count = 0; const at: [number, number][] = []; for (const w of want) { if (title === w) score += 100; else if (title.startsWith(w)) score += 60; else if (title.includes(w)) score += 40; if (n.heads.some((h) => h.text.toLowerCase().includes(w))) score += 12; for (let i = n.low.indexOf(w); i >= 0 && count < 500; i = n.low.indexOf(w, i + w.length)) { count++; if (at.length < 40) at.push([i, i + w.length]); } }
    const bits: Hit['bits'] = []; at.sort((a, b) => a[0] - b[0]); for (const [a, e] of at) { if (bits.length && a < bits[bits.length - 1].end + 40) continue; if (bits.length >= 3) break; const ls = n.text.lastIndexOf('\n', a) + 1; let le = n.text.indexOf('\n', a); if (le < 0) le = n.text.length; const f = Math.max(ls, a - 28); const t = Math.min(le, Math.max(e, f + 110)); const text = n.text.slice(f, t); const marks: [number, number][] = []; const low = text.toLowerCase(); for (const w of want) for (let i = low.indexOf(w); i >= 0; i = low.indexOf(w, i + w.length)) marks.push([i, i + w.length]); bits.push({ at: a, end: t, text: `${f > ls ? '…' : ''}${text}${t < le ? '…' : ''}`, marks: marks.sort((x, y) => x[0] - y[0]).map(([x, y]) => (f > ls ? [x + 1, y + 1] : [x, y]) as [number, number]) }); }
    out.push({ note: n, score: score + Math.min(count, 20), count, bits });
  }
  return out.sort((a, b) => b.score - a.score || b.note.node.modifiedAt - a.note.node.modifiedAt).slice(0, limit);
}
export const placeOf = (n: Note, heading: string) => { const k = headingKey(heading); return n.heads.find((h) => headingKey(h.text) === k)?.at ?? null; };

import { useSyncExternalStore } from 'react';
import { ApiError, api, ending, files, live, type FileNode } from '@rt/sdk';

/** Where the window is: a folder id, or ':recent', ':starred', ':trash', ':tag:<name>'. */
export type At = string;
export const isFolder = (at: At) => !at.startsWith(':');
export const tagOf = (at: At) => (at.startsWith(':tag:') ? at.slice(5) : null);
export type ViewMode = 'list' | 'grid' | 'columns';
export type SortKey = 'name' | 'modifiedAt' | 'size' | 'kind' | 'trashedAt';
export interface SortBy { key: SortKey; dir: 'asc' | 'desc' }

// ---- what kind of thing is it
export type Kind = 'folder' | 'document' | 'picture' | 'sound' | 'video' | 'code' | 'archive' | 'other';
export const KINDS: { id: Kind; label: string; icon: string }[] = [
  { id: 'folder', label: 'Folders', icon: 'folder' }, { id: 'document', label: 'Documents', icon: 'file-text' }, { id: 'picture', label: 'Pictures', icon: 'file-image' }, { id: 'sound', label: 'Sound', icon: 'file-audio' },
  { id: 'video', label: 'Video', icon: 'file-video' }, { id: 'code', label: 'Code and data', icon: 'file-code' }, { id: 'archive', label: 'Archives', icon: 'file-zip' }, { id: 'other', label: 'Everything else', icon: 'file' },
];
const NAMES: Record<string, [Kind, string]> = {
  '.md': ['document', 'Markdown text'], '.txt': ['document', 'Plain text'], '.doc': ['document', 'Write document'], '.docx': ['document', 'Word document'], '.rtf': ['document', 'Rich text'], '.pdf': ['document', 'PDF document'], '.epub': ['document', 'Book'],
  '.sheet': ['document', 'Spreadsheet'], '.xlsx': ['document', 'Excel spreadsheet'], '.csv': ['document', 'Table (CSV)'], '.tsv': ['document', 'Table (TSV)'], '.slides': ['document', 'Slides'], '.pptx': ['document', 'PowerPoint slides'],
  '.board': ['picture', 'Board'], '.vector': ['picture', 'Vector drawing'], '.paint': ['picture', 'Painting'], '.svg': ['picture', 'SVG drawing'], '.tune': ['sound', 'Tune'],
  '.html': ['code', 'Web page'], '.htm': ['code', 'Web page'], '.css': ['code', 'Style sheet'], '.js': ['code', 'JavaScript'], '.mjs': ['code', 'JavaScript'], '.jsx': ['code', 'JavaScript'], '.ts': ['code', 'TypeScript'], '.tsx': ['code', 'TypeScript'],
  '.json': ['code', 'JSON data'], '.py': ['code', 'Python'], '.sh': ['code', 'Shell script'], '.xml': ['code', 'XML data'], '.yml': ['code', 'YAML data'], '.yaml': ['code', 'YAML data'], '.sql': ['code', 'SQL'],
  '.zip': ['archive', 'Zip archive'], '.gz': ['archive', 'Gzip archive'], '.tar': ['archive', 'Tar archive'], '.7z': ['archive', '7-Zip archive'], '.ics': ['document', 'Calendar file'], '.vcf': ['document', 'Contact card'],
  '.ttf': ['other', 'Font'], '.otf': ['other', 'Font'], '.woff': ['other', 'Font'], '.woff2': ['other', 'Font'],
};
type Like = Pick<FileNode, 'name' | 'kind' | 'mime'>;
export function kindOf(n: Like): Kind {
  if (n.kind === 'folder') return 'folder';
  const known = NAMES[ending(n.name)]; if (known) return known[0];
  const m = n.mime || ''; return m.startsWith('image/') ? 'picture' : m.startsWith('audio/') ? 'sound' : m.startsWith('video/') ? 'video' : m.startsWith('text/') ? 'document' : 'other';
}
export function kindName(n: Like): string {
  if (n.kind === 'folder') return 'Folder';
  const e = ending(n.name); const known = NAMES[e]; if (known) return known[1];
  const k = kindOf(n); const E = e.slice(1).toUpperCase(); return k === 'picture' ? `${E} picture` : k === 'sound' ? `${E} sound` : k === 'video' ? `${E} video` : k === 'document' ? 'Text' : E ? `${E} file` : 'File';
}
export const isPicture = (n: Like) => /^image\//.test(n.mime || '') && n.kind === 'file';

const by = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export function sortNodes(items: FileNode[], s: SortBy): FileNode[] {
  const d = s.dir === 'asc' ? 1 : -1; const v = (n: FileNode) => (s.key === 'size' ? (n.kind === 'folder' ? n.count || 0 : n.size) : s.key === 'kind' ? kindName(n) : (n as any)[s.key]);
  return [...items].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
    const x = v(a); const y = v(b); const c = typeof x === 'string' ? by.compare(x, String(y)) : (x || 0) - (y || 0); return c * d || by.compare(a.name, b.name);
  });
}
/** 'Report.md', 'Report 2.md' ... the first name that is free. */
export function freeName(name: string, taken: Iterable<string>) {
  const used = new Set([...taken].map((t) => t.toLowerCase())); if (!used.has(name.toLowerCase())) return name;
  const e = ending(name); const s = e ? name.slice(0, -e.length) : name; let i = 2; while (used.has(`${s} ${i}${e}`.toLowerCase())) i++; return `${s} ${i}${e}`;
}

// ---- all folders, live, shared by the tree, the breadcrumb and the menus
type Tree = { byId: Map<string, FileNode>; kids: Map<string, FileNode[]>; root: FileNode | null; ready: boolean };
let tree: Tree = { byId: new Map(), kids: new Map(), root: null, ready: false }; const subs = new Set<() => void>(); let asked = false; let timer: any = 0; let run = 0;
export async function loadTree() {
  asked = true; const my = ++run;
  try {
    const list = await files.tree(); if (my !== run) return; const byId = new Map(list.map((n) => [n.id, n])); const kids = new Map<string, FileNode[]>();
    for (const n of list) if (n.parentId) { const k = kids.get(n.parentId); if (k) k.push(n); else kids.set(n.parentId, [n]); } for (const k of kids.values()) k.sort((a, b) => by.compare(a.name, b.name));
    tree = { byId, kids, root: list.find((n) => !n.parentId) || null, ready: true }; subs.forEach((f) => f());
  } catch (e) { if (!(e instanceof ApiError) || e.status) console.warn('tree', e); }
}
const soon = () => { if (!asked) return; clearTimeout(timer); timer = setTimeout(loadTree, 80); };
live.on('files', (m) => { if (m.node.kind === 'folder') soon(); }); live.on('resync', soon);
export const useTree = () => useSyncExternalStore((f) => { subs.add(f); if (!asked) loadTree(); return () => { subs.delete(f); }; }, () => tree);
export const getTree = () => tree;
/** The folders from the cabinet down to this one. */
export function trail(t: Tree, id: At): FileNode[] {
  const out: FileNode[] = []; let n = id === 'root' ? t.root : t.byId.get(id) || null; while (n && out.length < 200) { out.unshift(n); n = n.parentId ? t.byId.get(n.parentId) || null : null; } return out;
}
export const isInside = (t: Tree, id: string, folder: string) => trail(t, folder).some((n) => n.id === id);

export const listTagged = async (tag: string) => (await api.get(`files/tagged?tag=${encodeURIComponent(tag)}`)).items as FileNode[];
let tags: { tag: string; count: number }[] = []; const tagSubs = new Set<() => void>(); let tagsAsked = false; let tagTimer: any = 0;
const loadTags = () => { tagsAsked = true; api.get('files/tags').then((r) => { tags = r.tags; tagSubs.forEach((f) => f()); }).catch(() => {}); };
live.on('files', (m) => { if (tagsAsked && (m.verb !== 'changed')) { clearTimeout(tagTimer); tagTimer = setTimeout(loadTags, 150); } }); live.on('resync', () => { if (tagsAsked) loadTags(); });
export const useTags = () => useSyncExternalStore((f) => { tagSubs.add(f); if (!tagsAsked) loadTags(); return () => { tagSubs.delete(f); }; }, () => tags);

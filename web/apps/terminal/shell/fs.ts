// What the shell needs from a file system. The desk's cabinet and a plain one in memory (for tests) both offer it.
export interface Stat { path: string; name: string; kind: 'file' | 'folder'; size: number; mtime: number; ctime: number; mime?: string | null; id?: string; starred?: boolean; tags?: string[]; rev?: number; count?: number }
export class FsError extends Error { constructor(public code: 'ENOENT' | 'EEXIST' | 'EISDIR' | 'ENOTDIR' | 'EINVAL' | 'EIO' | 'EACCES', message: string) { super(message); } }
export interface FS {
  stat(path: string): Promise<Stat | null>;
  /** Sorted by name. */
  list(path: string): Promise<Stat[]>;
  read(path: string): Promise<Uint8Array>;
  write(path: string, data: Uint8Array | string): Promise<Stat>;
  mkdir(path: string): Promise<Stat>;
  /** `to` is the whole new path; its folder must be there and the name must be free. */
  move(from: string, to: string): Promise<Stat>;
  copy(from: string, to: string): Promise<Stat>;
  /** Into the Trash. */
  trash(path: string): Promise<void>;
  /** For good. */
  destroy(path: string): Promise<void>;
}
export const norm = (p: string) => { const out: string[] = []; for (const s of p.split('/')) { if (!s || s === '.') continue; if (s === '..') out.pop(); else out.push(s); } return `/${out.join('/')}`; };
export const resolvePath = (cwd: string, p: string) => norm(p.startsWith('/') ? p : `${cwd}/${p}`);
export const dirOf = (p: string) => { const i = p.lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); };
export const baseOf = (p: string) => p.slice(p.lastIndexOf('/') + 1);
export const joinPath = (a: string, b: string) => (a === '/' ? `/${b}` : `${a}/${b}`);
export const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }) || (a < b ? -1 : a > b ? 1 : 0);

interface Node { name: string; kind: 'file' | 'folder'; data: Uint8Array; kids: Map<string, Node>; mtime: number; ctime: number }
/** A small file system in memory. Names keep their case but are found in any case, as in the cabinet. */
export class MemoryFS implements FS {
  root: Node = this.make('', 'folder'); trashed: string[] = []; now = () => Date.now();
  constructor(files: Record<string, string | Uint8Array> = {}) { for (const [p, v] of Object.entries(files)) { const path = norm(p); let n = this.root; const parts = path.split('/').filter(Boolean); const last = p.endsWith('/') ? undefined : parts.pop(); for (const s of parts) { let k = n.kids.get(s.toLowerCase()); if (!k) n.kids.set(s.toLowerCase(), (k = this.make(s, 'folder'))); n = k; } if (last) { const f = this.make(last, 'file'); f.data = typeof v === 'string' ? new TextEncoder().encode(v) : v; n.kids.set(last.toLowerCase(), f); } } }
  private make(name: string, kind: 'file' | 'folder'): Node { const t = Date.now(); return { name, kind, data: new Uint8Array(0), kids: new Map(), mtime: t, ctime: t }; }
  private find(path: string): Node | null { let n: Node | undefined = this.root; for (const s of path.split('/').filter(Boolean)) { n = n!.kids.get(s.toLowerCase()); if (!n) return null; } return n!; }
  private view(n: Node, path: string): Stat { return { path, name: n.name || '/', kind: n.kind, size: n.data.length, mtime: n.mtime, ctime: n.ctime, count: n.kind === 'folder' ? n.kids.size : undefined }; }
  private real(path: string): string { let n: Node | undefined = this.root; let out = ''; for (const s of path.split('/').filter(Boolean)) { n = n?.kids.get(s.toLowerCase()); out += `/${n ? n.name : s}`; } return out || '/'; }
  private folder(path: string): Node { const n = this.find(path); if (!n) throw new FsError('ENOENT', 'no such folder'); if (n.kind !== 'folder') throw new FsError('ENOTDIR', 'not a folder'); return n; }
  async stat(p: string) { const n = this.find(p); return n ? this.view(n, this.real(p)) : null; }
  async list(p: string) { const n = this.folder(p); const at = this.real(p); return [...n.kids.values()].map((k) => this.view(k, joinPath(at, k.name))).sort((a, b) => byName(a.name, b.name)); }
  async read(p: string) { const n = this.find(p); if (!n) throw new FsError('ENOENT', 'no such file or folder'); if (n.kind === 'folder') throw new FsError('EISDIR', 'is a folder'); return n.data; }
  async write(p: string, data: Uint8Array | string) { const d = typeof data === 'string' ? new TextEncoder().encode(data) : data; let n = this.find(p); if (n?.kind === 'folder') throw new FsError('EISDIR', 'is a folder'); if (!n) { const dir = this.folder(dirOf(p)); n = this.make(baseOf(p), 'file'); dir.kids.set(baseOf(p).toLowerCase(), n); } n.data = d; n.mtime = this.now(); return this.view(n, p); }
  async mkdir(p: string) { if (this.find(p)) throw new FsError('EEXIST', 'is already there'); const dir = this.folder(dirOf(p)); const n = this.make(baseOf(p), 'folder'); dir.kids.set(baseOf(p).toLowerCase(), n); return this.view(n, p); }
  async move(a: string, b: string) { const n = this.find(a); if (!n) throw new FsError('ENOENT', 'no such file or folder'); if (`${b}/`.toLowerCase().startsWith(`${a}/`.toLowerCase()) && a.toLowerCase() !== b.toLowerCase()) throw new FsError('EINVAL', 'cannot move a folder into itself'); const dir = this.folder(dirOf(b)); const there = this.find(b); if (there && there !== n) throw new FsError('EEXIST', 'is already there'); this.folder(dirOf(a)).kids.delete(baseOf(a).toLowerCase()); n.name = baseOf(b); dir.kids.set(n.name.toLowerCase(), n); return this.view(n, b); }
  async copy(a: string, b: string) { const n = this.find(a); if (!n) throw new FsError('ENOENT', 'no such file or folder'); const dir = this.folder(dirOf(b)); const dup = (x: Node): Node => ({ ...x, kids: new Map([...x.kids].map(([k, v]) => [k, dup(v)])) }); const c = dup(n); c.name = baseOf(b); c.mtime = this.now(); dir.kids.set(c.name.toLowerCase(), c); return this.view(c, b); }
  async trash(p: string) { await this.destroy(p); this.trashed.push(p); }
  async destroy(p: string) { if (!this.find(p)) throw new FsError('ENOENT', 'no such file or folder'); this.folder(dirOf(p)).kids.delete(baseOf(p).toLowerCase()); }
}

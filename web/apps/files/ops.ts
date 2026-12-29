import { useSyncExternalStore } from 'react';
import { api, ending, files, os, plural, stem, type FileNode } from '@rt/sdk';
import { freeName, getTree, isInside } from './lib';

/** What was done in the cabinet from this tab, newest last, so that it can be taken back with Ctrl+Z. */
type Step = { label: string; back: () => Promise<any> };
const steps: Step[] = [];
export const canUndo = () => steps.length > 0;
export async function undo() { const s = steps.pop(); if (!s) { os.toast('Nothing to undo here'); return; } try { await s.back(); os.toast(`Undone: ${s.label}`); } catch (e) { os.fail(e, 'That could not be undone.'); } }
function did(label: string, back?: () => Promise<any>, quiet = false) {
  if (!back) { os.toast(label); return; }
  const s: Step = { label: label[0].toLowerCase() + label.slice(1), back }; steps.push(s); if (steps.length > 60) steps.shift();
  if (!quiet) os.toast(label, { action: { label: 'Undo', run: () => { const i = steps.indexOf(s); if (i < 0) return; steps.splice(i, 1); s.back().catch((e) => os.fail(e, 'That could not be undone.')); } } });
}
export const say = (nodes: Pick<FileNode, 'name'>[]) => (nodes.length === 1 ? `“${nodes[0].name}”` : plural(nodes.length, 'item'));
/** Runs one after the other; the first problem is shown, the rest still goes on. */
async function each<T, R>(list: T[], fn: (x: T) => Promise<R>): Promise<R[]> { const out: R[] = []; let bad: any = null; for (const x of list) { try { out.push(await fn(x)); } catch (e) { bad ??= e; } } if (bad) os.fail(bad); return out; }

export async function rename(node: FileNode, name: string): Promise<boolean> {
  name = name.trim(); if (!name || name === node.name) return true;
  try { await files.update(node.id, { name }); did(`Renamed to “${name}”`, () => files.update(node.id, { name: node.name }), true); return true; } catch (e) { os.fail(e, 'That name did not work.'); return false; }
}
export async function trash(nodes: FileNode[]) {
  const gone = await each(nodes, (n) => files.trash(n.id)); if (gone.length) did(`${say(gone)} moved to the Trash`, () => each(gone, (n) => files.restore(n.id)));
}
export async function restore(nodes: FileNode[]) { const back = await each(nodes, (n) => files.restore(n.id)); if (back.length) did(`${say(back)} put back${back.length === 1 ? ` in ${folderName(back[0].path)}` : ''}`, () => each(back, (n) => files.trash(n.id))); return back; }
export const folderName = (path: string) => path.split('/').slice(1, -1).pop() || 'Cabinet';
export async function destroy(nodes: FileNode[]) {
  if (!(await os.confirm({ title: `Delete ${say(nodes)} for good?`, body: 'This cannot be undone. Earlier copies go too.', action: 'Delete for good', danger: true }))) return;
  const n = (await each(nodes, async (x) => { await files.destroy(x.id); return 1; })).length; if (n) os.toast(`${n === 1 && nodes.length === 1 ? say(nodes) : plural(n, 'item')} deleted for good`);
}
export async function emptyTrash(count: number) {
  if (!(await os.confirm({ title: 'Empty the Trash?', body: `${plural(count, 'item')} will be deleted for good. This cannot be undone.`, action: 'Empty the Trash', danger: true }))) return;
  try { const n = await files.emptyTrash(); os.toast(`${plural(n, 'item')} deleted for good`); } catch (e) { os.fail(e); }
}
export async function newFolder(parentId: string, taken: string[]): Promise<FileNode | null> {
  try { const n = await files.mkdir(parentId, freeName('New folder', taken)); did(`Folder “${n.name}” made`, () => files.trash(n.id), true); return n; } catch (e) { os.fail(e, 'The folder could not be made.'); return null; }
}
export async function newFile(parentId: string, name: string, data = ''): Promise<FileNode | null> {
  try { const n = await files.create(parentId, name, data); did(`“${n.name}” made`, () => files.trash(n.id), true); return n; } catch (e) { os.fail(e, 'The file could not be made.'); return null; }
}

type Answer = 'both' | 'replace' | 'skip';
/** Asks once what to do with everything whose name is already taken in the folder. */
async function settle(target: string, names: { name: string; id?: string }[]): Promise<{ answer: Answer; there: Map<string, FileNode> } | null> {
  const list = await files.list(target); const there = new Map(list.items.map((n) => [n.name.toLowerCase(), n]));
  const hit = names.filter((n) => { const t = there.get(n.name.toLowerCase()); return t && t.id !== n.id; }); if (!hit.length) return { answer: 'both', there: new Map() };
  const one = hit.length === 1; const where = list.folder.parentId ? `“${list.folder.name}”` : 'the cabinet';
  const answer = await os.choose<Answer>({ title: one ? `“${hit[0].name}” is already in ${where}` : `${hit.length} of these are already in ${where}`, options: [
    { value: 'both', label: 'Keep both', hint: 'The new one gets a number', icon: 'copy' }, { value: 'replace', label: one ? 'Replace the old one' : 'Replace the old ones', hint: 'What is there now goes to the Trash', icon: 'replace' }, { value: 'skip', label: one ? 'Leave this one out' : 'Leave these out', hint: 'Everything else goes on', icon: 'close' }] });
  return answer ? { answer, there } : null;
}
export async function move(nodes: FileNode[], target: string): Promise<FileNode[]> {
  const t = getTree(); const to = target === 'root' ? t.root?.id || 'root' : target; nodes = nodes.filter((n) => n.parentId !== to && n.id !== to);
  if (!nodes.length) return []; const loop = nodes.find((n) => n.kind === 'folder' && isInside(t, n.id, to)); if (loop) { os.toast(`“${loop.name}” cannot go inside itself`, { tone: 'bad' }); return []; }
  try {
    const s = await settle(to, nodes); if (!s) return []; const replaced: FileNode[] = [];
    const list = nodes.filter((n) => !(s.answer === 'skip' && s.there.has(n.name.toLowerCase())));
    const moved = await each(list, async (n) => { const old = s.there.get(n.name.toLowerCase()); if (old && s.answer === 'replace') { await files.trash(old.id); replaced.push(old); } return { was: n, now: await files.update(n.id, { parentId: to, onConflict: 'rename' }) }; });
    if (moved.length) did(`${say(moved.map((m) => m.now))} moved to ${t.byId.get(to)?.parentId ? `“${t.byId.get(to)!.name}”` : 'the cabinet'}`, async () => { await each(moved, (m) => files.update(m.was.id, { parentId: m.was.parentId!, name: m.was.name, onConflict: 'rename' })); await each(replaced, (r) => files.restore(r.id)); });
    return moved.map((m) => m.now);
  } catch (e) { os.fail(e, 'That could not be moved.'); return []; }
}
export async function copyTo(nodes: FileNode[], target: string): Promise<FileNode[]> {
  const t = getTree(); const to = target === 'root' ? t.root?.id || 'root' : target;
  try {
    const away = nodes.filter((n) => n.parentId !== to); const s = await settle(to, away); if (!s) return []; const replaced: FileNode[] = [];
    const made = await each(nodes.filter((n) => !(s.answer === 'skip' && n.parentId !== to && s.there.has(n.name.toLowerCase()))), async (n) => { const old = n.parentId !== to ? s.there.get(n.name.toLowerCase()) : null; if (old && s.answer === 'replace') { await files.trash(old.id); replaced.push(old); } return files.copy(n.id, to); });
    if (made.length) did(`${say(made)} copied${nodes[0].parentId === to ? '' : ` to ${t.byId.get(to)?.parentId ? `“${t.byId.get(to)!.name}”` : 'the cabinet'}`}`, async () => { await each(made, (n) => files.trash(n.id)); await each(replaced, (r) => files.restore(r.id)); });
    return made;
  } catch (e) { os.fail(e, 'That could not be copied.'); return []; }
}
export async function star(nodes: FileNode[], on: boolean) { await each(nodes, (n) => files.update(n.id, { starred: on })); }
export async function setTags(nodes: FileNode[], next: (tags: string[]) => string[]) { const old = nodes.map((n) => ({ id: n.id, tags: n.tags })); await each(nodes, (n) => files.update(n.id, { tags: next(n.tags) })); did(`Tags changed on ${say(nodes)}`, () => each(old, (o) => files.update(o.id, { tags: o.tags })), true); }

// ---- taking things out of the desk
function fetchTo(url: string) { const a = document.createElement('a'); a.href = url; a.download = ''; a.rel = 'noopener'; document.body.append(a); a.click(); a.remove(); }
export function download(nodes: FileNode[]) {
  if (!nodes.length) return; if (nodes.length === 1 && nodes[0].kind === 'file') { fetchTo(files.url(nodes[0].id, { download: true })); return; }
  if (nodes.length > 600) { os.toast('Choose the folder instead: that is too many single items for one zip', { tone: 'bad' }); return; }
  fetchTo(`/api/files/zip?ids=${nodes.map((n) => encodeURIComponent(n.id)).join(',')}`); os.toast(`Packing ${say(nodes)} into a zip file`);
}
export async function unzip(node: FileNode): Promise<FileNode | null> {
  try { const r = await api.post(`files/item/${encodeURIComponent(node.id)}/unzip`); did(`${plural(r.files, 'file')} unpacked into “${r.node.name}”${r.skipped ? `, ${r.skipped} left out` : ''}`, () => files.trash(r.node.id)); return r.node; } catch (e) { os.fail(e, 'That zip file could not be unpacked.'); return null; }
}

// ---- cut, copy and paste, shared by all Files windows
export interface Clip { nodes: FileNode[]; cut: boolean }
let clip: Clip | null = null; const clipSubs = new Set<() => void>(); const setClip = (c: Clip | null) => { clip = c; clipSubs.forEach((f) => f()); };
export const useClip = () => useSyncExternalStore((f) => { clipSubs.add(f); return () => { clipSubs.delete(f); }; }, () => clip);
export function toClip(nodes: FileNode[], cut: boolean) {
  if (!nodes.length) return; setClip({ nodes, cut }); os.toast(`${say(nodes)} ready to paste`, { ms: 2200 });
  // The names go to the clipboard of the computer, so that an older picture there is not pasted by mistake.
  navigator.clipboard?.writeText(nodes.map((n) => n.name).join('\n')).catch(() => {});
}
export async function paste(target: string): Promise<FileNode[]> { if (!clip) { os.toast('There is nothing to paste. Copy or cut something first.'); return []; } const c = clip; if (c.cut) { const r = await move(c.nodes, target); setClip(null); return r; } return copyTo(c.nodes, target); }
export const dropClip = () => { if (clip?.cut) setClip(null); };

// ---- bringing things in from the computer
export interface Upload { id: number; name: string; size: number; part: number; state: 'waiting' | 'going' | 'done' | 'failed' | 'stopped'; error?: string; file: File; parent: string; conflict: 'rename' | 'replace'; abort?: AbortController; node?: FileNode }
let ups: Upload[] = []; const upSubs = new Set<() => void>(); let nextUp = 1; const tellUps = () => { ups = [...ups]; upSubs.forEach((f) => f()); };
export const useUploads = () => useSyncExternalStore((f) => { upSubs.add(f); return () => { upSubs.delete(f); }; }, () => ups);
export const clearUploads = () => { ups = ups.filter((u) => u.state === 'going' || u.state === 'waiting'); tellUps(); };
export const stopUpload = (u: Upload) => { if (u.state === 'waiting') u.state = 'stopped'; else u.abort?.abort(); tellUps(); };
export const retryUpload = (u: Upload) => { u.state = 'waiting'; u.part = 0; u.error = undefined; tellUps(); pump(); };
function pump() {
  while (ups.filter((u) => u.state === 'going').length < 3) {
    const u = ups.find((x) => x.state === 'waiting'); if (!u) break; u.state = 'going'; u.abort = new AbortController(); let last = 0;
    files.upload(u.parent, u.file, { name: u.name, onConflict: u.conflict, signal: u.abort.signal, onProgress: (p) => { u.part = p; if (performance.now() - last > 80) { last = performance.now(); tellUps(); } } })
      .then((n) => { u.state = 'done'; u.part = 1; u.node = n; }, (e) => { u.state = u.abort?.signal.aborted ? 'stopped' : 'failed'; u.error = e?.message || 'The upload failed.'; })
      .finally(() => { tellUps(); pump(); if (!ups.some((x) => x.state === 'going' || x.state === 'waiting')) { const good = ups.filter((x) => x.state === 'done').length; const all = ups; if (good && !ups.some((x) => x.state === 'failed')) setTimeout(() => { if (ups === all || ups.every((x) => x.state === 'done' || x.state === 'stopped')) clearUploads(); }, 6000); } });
    tellUps();
  }
}
export interface Incoming { path: string[]; file: File | null }
/** Reads what was dropped, folders with everything inside them too. Has to be called right in the drop event. */
export function readDrop(dt: DataTransfer): Promise<Incoming[]> {
  const entries = [...dt.items].filter((i) => i.kind === 'file').map((i) => (i as any).webkitGetAsEntry?.() as any).filter(Boolean); if (!entries.length) return Promise.resolve([...dt.files].map((file) => ({ path: [file.name], file })));
  const walk = async (e: any, at: string[]): Promise<Incoming[]> => {
    if (e.isFile) return new Promise((ok, no) => e.file((file: File) => ok([{ path: [...at, e.name], file }]), no));
    const r = e.createReader(); const kids: any[] = []; for (;;) { const part: any[] = await new Promise((ok, no) => r.readEntries(ok, no)); if (!part.length) break; kids.push(...part); }
    return [{ path: [...at, e.name], file: null }, ...(await Promise.all(kids.map((k) => walk(k, [...at, e.name])))).flat()];
  };
  return Promise.all(entries.map((e) => walk(e, []))).then((x) => x.flat());
}
export async function upload(target: string, list: Incoming[]) {
  if (!list.length) return;
  try {
    const top = [...new Set(list.map((l) => l.path[0]))]; const s = await settle(target, top.map((name) => ({ name }))); if (!s) return;
    const dirs = new Map<string, string>([['', target]]); const skip = new Set(s.answer === 'skip' ? top.filter((n) => s.there.has(n.toLowerCase())) : []); const taken = new Set((await files.list(target)).items.map((n) => n.name)); const renamed = new Map<string, string>();
    const dir = async (path: string[]): Promise<string> => {
      const key = path.join('/'); const have = dirs.get(key); if (have) return have; const parent = await dir(path.slice(0, -1)); let name = path[path.length - 1];
      if (path.length === 1) { const old = s.there.get(name.toLowerCase()); if (old && s.answer === 'replace') await files.trash(old.id); else if (old) name = freeName(name, taken); taken.add(name); renamed.set(path[0], name); }
      const n = await files.mkdir(parent, name); dirs.set(key, n.id); return n.id;
    };
    for (const l of list) {
      if (skip.has(l.path[0])) continue; if (!l.file) { await dir(l.path); continue; }
      const parent = await dir(l.path.slice(0, -1)); const old = l.path.length === 1 ? s.there.get(l.path[0].toLowerCase()) : null; if (old?.kind === 'folder' && s.answer === 'replace') await files.trash(old.id);
      ups.push({ id: nextUp++, name: l.path[l.path.length - 1], size: l.file.size, part: 0, state: 'waiting', file: l.file, parent, conflict: old && old.kind === 'file' && s.answer === 'replace' ? 'replace' : 'rename' });
    }
    tellUps(); pump();
  } catch (e) { os.fail(e, 'That could not be brought in.'); }
}
export function askFiles(target: string, folder = false) {
  const i = document.createElement('input'); i.type = 'file'; i.multiple = true; if (folder) (i as any).webkitdirectory = true; i.style.display = 'none'; i.className = 'files-upload'; document.body.append(i);
  i.onchange = () => { upload(target, [...(i.files || [])].map((file) => ({ path: (file.webkitRelativePath || file.name).split('/'), file }))); i.remove(); }; i.oncancel = () => i.remove(); i.click();
}

// ---- dragging inside the desk
export const DRAG = 'application/x-rolltop-files';
let dragged: FileNode[] = []; export const dragging = () => dragged;
export function startDrag(e: React.DragEvent, nodes: FileNode[]) {
  dragged = nodes; const dt = e.dataTransfer; dt.effectAllowed = 'copyMove'; dt.setData(DRAG, JSON.stringify(nodes.map((n) => ({ id: n.id, name: n.name, kind: n.kind, mime: n.mime })))); dt.setData('text/plain', nodes.map((n) => n.name).join('\n'));
  // Chrome can drop one file right onto the computer's desktop.
  if (nodes.length === 1 && nodes[0].kind === 'file') dt.setData('DownloadURL', `${nodes[0].mime || 'application/octet-stream'}:${nodes[0].name.replace(/:/g, '-')}:${location.origin}${files.url(nodes[0].id, { download: true })}`);
  const g = document.createElement('div'); g.className = 'app-files fi-ghost'; g.textContent = nodes.length === 1 ? nodes[0].name : plural(nodes.length, 'item'); document.body.append(g); dt.setDragImage(g, -10, 8); setTimeout(() => g.remove());
}
export const endDrag = () => { dragged = []; };
const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes('Files'); const ours = (e: React.DragEvent) => e.dataTransfer.types.includes(DRAG);
/** May this be dropped into the folder? Sets the pointer too. */
export function overFolder(e: React.DragEvent, folderId: string): boolean {
  if (ours(e)) { const copy = e.ctrlKey || e.altKey; const t = getTree(); if (dragged.some((n) => n.id === folderId || (n.kind === 'folder' && isInside(t, n.id, folderId))) || (!copy && dragged.length && dragged.every((n) => n.parentId === folderId))) return false; e.preventDefault(); e.dataTransfer.dropEffect = copy ? 'copy' : 'move'; return true; }
  if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; return true; } return false;
}
export async function dropOn(e: React.DragEvent, folderId: string): Promise<FileNode[]> {
  e.preventDefault(); e.stopPropagation();
  if (ours(e)) { const copy = e.ctrlKey || e.altKey; const nodes = dragged.length ? dragged : (JSON.parse(e.dataTransfer.getData(DRAG) || '[]') as FileNode[]); dragged = []; const full = await Promise.all(nodes.map((n) => (n.parentId ? n : files.get(n.id)))); return copy ? copyTo(full, folderId) : move(full, folderId); }
  if (hasFiles(e)) upload(folderId, await readDrop(e.dataTransfer)); return [];
}
export { stem, ending };

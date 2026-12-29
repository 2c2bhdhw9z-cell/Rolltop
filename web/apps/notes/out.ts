// Bringing notes in and taking them out: files from the computer, print, a web page that stands alone.
import { files, os, plural, stem, type FileNode } from '@rt/sdk';
import { HOME, type Note, type Snap } from './book';
import { esc, render, type RenderHost } from './render';
import { isWeb } from './markdown';

/** The part under a heading, or the whole text. */
export function partOf(n: Note, heading: string, at: number | null) { if (!heading || at === null) return heading ? '' : n.text; const h = n.heads.find((x) => x.at === at)!; const next = n.heads.find((x) => x.at > at && x.level <= h.level); return n.text.slice(at, next?.at ?? n.text.length); }
const PRINT = 'body{font:12pt/1.5 Georgia,serif;color:#111;max-width:44rem;margin:2rem auto;padding:0 1.2rem}h1,h2,h3,h4{font-family:"Zilla Slab",Rockwell,Georgia,serif;line-height:1.25;break-after:avoid}h1.title{font-size:1.9em;margin:0 0 .8em}pre,code{font-family:ui-monospace,Consolas,monospace;font-size:.88em}pre{background:#f3f4f2;border:1px solid #d3d9d6;padding:.8em;white-space:pre-wrap;overflow-wrap:anywhere}blockquote{margin:1em 0;padding-left:1em;border-left:3px solid #b9811a}img{max-width:100%;height:auto}table{border-collapse:collapse;margin:1em 0}th,td{border:1px solid #bbb;padding:.3em .6em;text-align:left;vertical-align:top}mark{background:#f3dfa2}ul.md-tasks{list-style:none;padding-left:.2em}.md-tick{display:inline-block;width:.8em;height:.8em;border:1.5px solid #555;border-radius:2px;margin-right:.5em;vertical-align:-.08em}.md-tick.is-on{background:#24418e;border-color:#24418e}li.is-done{color:#666}hr{border:0;border-top:1px solid #bbb}.md-link{color:inherit}@media print{body{margin:0;max-width:none;padding:0}}';
export const page = (title: string, body: string) => `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${PRINT}</style></head><body>\n<h1 class="title">${esc(title)}</h1>\n${body}</body></html>\n`;
const dataUrl = (b: Blob) => new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = bad; r.readAsDataURL(b); });
async function standAlone(text: string, host: RenderHost) { const urls = new Map<string, string>(); render(text, { ...host, plain: true, picture: (s) => { const u = host.picture?.(s); if (u) urls.set(u, ''); return u || null; } }); for (const u of urls.keys()) { try { urls.set(u, await dataUrl(await (await fetch(u)).blob())); } catch { /* the picture is left out */ } } return render(text, { ...host, plain: true, picture: (s) => urls.get(host.picture?.(s) || '') || null }); }
export function download(name: string, data: Blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }
export async function saveHtml(title: string, text: string, host: RenderHost) { download(`${title}.html`, new Blob([page(title, await standAlone(text, host))], { type: 'text/html' })); }
export async function printNote(title: string, text: string, host: RenderHost) {
  const f = document.createElement('iframe'); f.setAttribute('aria-hidden', 'true'); f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0'; f.className = 'nt-print'; f.srcdoc = page(title, await standAlone(text, host)); document.querySelectorAll('.nt-print').forEach((x) => x.remove());
  f.onload = async () => { const w = f.contentWindow!; await Promise.all([...w.document.images].map((i) => i.decode().catch(() => {}))); w.addEventListener('afterprint', () => setTimeout(() => f.remove(), 500)); w.focus(); w.print(); }; document.body.append(f);
}
const TAKES = /\.(md|markdown|txt|png|jpe?g|gif|webp|avif|svg)$/i;
/** Markdown and text become notes, pictures come along; folders are kept. */
export async function bringIn(list: { file: File; path: string }[], folder: string): Promise<FileNode[]> {
  const take = list.filter((x) => TAKES.test(x.path) && !/(^|\/)\./.test(x.path)); const out: FileNode[] = []; if (!take.length) { os.toast('Only Markdown, text and picture files can be brought in here'); return out; } const dirs = new Map<string, string>(); let pictures = 0;
  for (const { file, path } of take) { const cut = path.lastIndexOf('/'); const dir = [HOME, folder, cut < 0 ? '' : path.slice(0, cut)].filter(Boolean).join('/'); const picture = !/\.(md|markdown|txt)$/i.test(path); try { if (!dirs.has(dir)) dirs.set(dir, (await files.ensure(dir)).id); const n = await files.upload(dirs.get(dir)!, file, { name: picture ? file.name : `${stem(file.name)}.md` }); if (picture) pictures++; else out.push(n); } catch (e) { os.fail(e, `${file.name} could not be brought in.`); } }
  if (out.length || pictures) os.toast(`Brought in ${[out.length && plural(out.length, 'note'), pictures && plural(pictures, 'picture')].filter(Boolean).join(' and ')}`, { tone: 'good', action: { label: 'Undo', run: () => { out.forEach((n) => files.trash(n.id).catch(() => {})); } } });
  return out;
}
export function chooseFiles(o: { folder?: boolean; accept?: string }): Promise<{ file: File; path: string }[]> { return new Promise((ok) => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; if (o.accept) i.accept = o.accept; if (o.folder) i.webkitdirectory = true; i.style.display = 'none'; document.body.append(i); i.onchange = () => { ok([...(i.files || [])].map((f) => ({ file: f, path: f.webkitRelativePath || f.name }))); i.remove(); }; i.oncancel = () => { ok([]); i.remove(); }; i.click(); }); }

const outside = new Map<string, string | null>(); const asking = new Set<string>();
/** Address of a picture in a note: next to it, in /Notes, or anywhere in the cabinet when it starts with a slash. */
export function pictureUrl(s: Snap, folder: string, src: string, again: () => void): string | null {
  if (isWeb(src) || src.startsWith('data:')) return null; const f = s.picture(src, folder); if (f) return files.thumb(f); if (!src.startsWith('/')) return null; if (outside.has(src)) return outside.get(src)!;
  if (!asking.has(src)) { asking.add(src); files.byPath(src).then((n) => { outside.set(src, n ? files.thumb(n) : null); again(); }, () => {}).finally(() => asking.delete(src)); } return null;
}
export { render };
export type { RenderHost };

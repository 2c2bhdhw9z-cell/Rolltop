// Other formats in and out: web page, Markdown, plain text. Word files are in docx.ts.
import type { Node as PMNode } from 'prosemirror-model';
import MarkdownIt from 'markdown-it';
import { ending, files, stem, type FileNode } from '@rt/sdk';
import { fromHtml, outward } from './engine';
import { fill, footnotes, lookVars } from './pages';
import { M, N, emptyDoc, fontCss, schema, toText } from './schema';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export const mapDoc = (n: PMNode, f: (n: PMNode) => PMNode): PMNode => { if (n.isText || !n.childCount) return f(n); const kids: PMNode[] = []; n.forEach((c) => kids.push(mapDoc(c, f))); return f(n.type.create(n.attrs, kids, n.marks)); };
const asData = (b: Blob) => new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => bad(r.error); r.readAsDataURL(b); });
/** The same document with its pictures inside, for sending and exporting. */
export async function selfContained(doc: PMNode): Promise<PMNode> { const ids = new Set<string>(); doc.descendants((n) => { if (n.type === N.figure && n.attrs.file) ids.add(n.attrs.file); }); const data = new Map<string, string>(); for (const id of ids) try { data.set(id, await asData(await files.readBlob(id))); } catch { /* the picture is gone */ } return ids.size ? mapDoc(doc, (n) => (n.type === N.figure && data.has(n.attrs.file) ? n.type.create({ ...n.attrs, file: null, src: data.get(n.attrs.file) }, n.content, n.marks) : n)) : doc; }

export function toHtml(doc: PMNode, title: string) {
  const clean = mapDoc(doc, (n) => (n.isText ? n.mark(n.marks.filter((m) => m.type !== M.comment && m.type !== M.slot)) : n)); const box = document.createElement('div'); box.append(outward.serializeFragment(clean.content)); const notes = footnotes(clean); let heads = 0;
  box.querySelectorAll('sup.fn').forEach((s, i) => { s.innerHTML = `<a href="#note-${i + 1}" id="ref-${i + 1}">${i + 1}</a>`; s.removeAttribute('data-note'); }); const hs = [...box.querySelectorAll('h1,h2,h3')]; hs.forEach((h) => { h.id = `part-${++heads}`; });
  box.querySelectorAll('nav').forEach((n) => { n.innerHTML = `<strong>Contents</strong>${hs.map((h) => `<a class="${h.tagName.toLowerCase()}" href="#${h.id}">${esc(h.textContent || '')}</a>`).join('')}`; }); box.querySelectorAll('li[data-done]').forEach((l) => { l.prepend(Object.assign(document.createElement('span'), { className: 'box', textContent: (l as HTMLElement).dataset.done === 'true' ? '☑' : '☐' })); }); box.querySelectorAll('[data-file]').forEach((i) => i.removeAttribute('data-file')); box.querySelectorAll('figcaption:empty').forEach((f) => f.remove());
  const v = Object.entries(lookVars(doc)).map(([k, x]) => `${k}:${x}`).join(';');
  return `<!doctype html>\n<html lang="${esc(navigator.language)}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width">\n<title>${esc(title)}</title>\n<style>\n:root{${v}}body{max-width:42em;margin:3em auto;padding:0 1.2em;font:var(--wd-size)/var(--wd-line) var(--wd-body);color:#1a2338;background:#fff}p{margin:0 0 var(--wd-gap);text-align:var(--wd-align);white-space:pre-wrap;tab-size:3em}h1,h2,h3,.title{font-family:var(--wd-head);line-height:1.2;margin:1.2em 0 .4em}.title{font-size:2.3em;font-weight:700;margin-top:0}.subtitle{font-size:1.2em;color:#525c70}.small{font-size:.85em;color:#525c70}blockquote{margin:1em 0;padding-left:1em;border-left:3px solid #b9811a}pre{padding:.8em 1em;background:#f1f3f1;white-space:pre-wrap}table{border-collapse:collapse;width:100%;margin:1em 0}td,th{border:1px solid #9aa5a2;padding:.35em .6em;text-align:left;vertical-align:top}td p,th p{margin:0}figure{margin:1.2em 0}img{max-width:100%}figcaption{font-size:.9em;color:#525c70}ul[data-tasks]{list-style:none;padding-left:0}li[data-done]{display:flex;gap:.5em}nav{display:grid;gap:.2em;margin:1em 0}nav .h2{padding-left:1.2em}nav .h3{padding-left:2.4em}.notes{font-size:.9em;border-top:1px solid #9aa5a2;margin-top:2em}@media print{[data-page-break]{break-after:page}}\n</style>\n</head>\n<body>\n${box.innerHTML}${notes.length ? `\n<ol class="notes">${notes.map((n, i) => `<li id="note-${i + 1}">${esc(n.text)} <a href="#ref-${i + 1}">Back</a></li>`).join('')}</ol>` : ''}\n</body>\n</html>\n`;
}

/* ---- Markdown ---- */
export function toMarkdown(doc: PMNode): string {
  const notes: string[] = []; const safe = (t: string) => t.replace(/([\\`*_[\]])/g, '\\$1');
  const inline = (n: PMNode, cell = false) => { let out = ''; n.forEach((c) => {
    if (c.type === N.hard_break) { out += cell ? '<br>' : '  \n'; return; } if (c.type === N.footnote) { notes.push(c.attrs.text); out += `[^${notes.length}]`; return; } if (!c.isText) return; const has = (m: any) => m.isInSet(c.marks); const [, a, mid, b] = /^(\s*)([\s\S]*?)(\s*)$/.exec(c.text!)!; if (!mid) { out += c.text; return; }
    let t = has(M.code) ? `\`${mid}\`` : safe(mid); if (cell) t = t.replace(/\|/g, '\\|'); if (has(M.strike)) t = `~~${t}~~`; if (has(M.em)) t = `*${t}*`; if (has(M.strong)) t = `**${t}**`; const l = has(M.link); if (l) t = `[${t}](${l.attrs.href})`; out += a + t + b; }); return out.replace(/\*\*\*\*|~~~~/g, ''); };
  const pad = (s: string, by: string, first = by) => s.split('\n').map((l, i) => (i ? (l ? by + l : l) : first + l)).join('\n');
  const block = (n: PMNode): string => {
    if (n.type === N.heading) return `${'#'.repeat(n.attrs.level)} ${inline(n)}`; if (n.type === N.paragraph) return n.attrs.style === 'title' ? `# ${inline(n)}` : inline(n).replace(/^(\s*)([-+>#]|\d+[.)])(\s)/, '$1\\$2$3'); if (n.type === N.code_block) return `\`\`\`\n${n.textContent}\n\`\`\``; if (n.type === N.divider) return '---'; if (n.type === N.blockquote) return blocks(n).split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n');
    if (n.type === N.figure) { const src = n.attrs.src || ''; return `![${safe(n.attrs.alt)}](${n.attrs.file ? 'picture' : src.startsWith('data:') ? 'picture' : src})${n.content.size ? `\n\n*${inline(n)}*` : ''}`; } if (n.type === N.contents || n.type === N.page_break) return '';
    if (n.type === N.bullet_list || n.type === N.ordered_list || n.type === N.task_list) { const out: string[] = []; n.forEach((li, _o, i) => { const lead = n.type === N.ordered_list ? `${n.attrs.order + i}. ` : n.type === N.task_list ? `- [${li.attrs.done ? 'x' : ' '}] ` : '- '; const inner: string[] = []; li.forEach((c, _p, k) => inner.push((k && c.type === N.paragraph ? '\n' : '') + block(c))); out.push(pad(inner.join('\n'), ' '.repeat(n.type === N.ordered_list ? lead.length : 2), lead)); }); return out.join('\n'); }
    if (n.type === N.table) { const rows: string[][] = []; n.forEach((r) => { const cells: string[] = []; r.forEach((c) => { const parts: string[] = []; c.forEach((x) => parts.push(x.isTextblock ? inline(x, true) : block(x).replace(/\n/g, '<br>'))); cells.push(parts.join('<br>')); for (let k = 1; k < c.attrs.colspan; k++) cells.push(''); }); rows.push(cells); }); const w = Math.max(...rows.map((r) => r.length)); const row = (r: string[]) => `| ${Array.from({ length: w }, (_, i) => r[i] || '').join(' | ')} |`; return [row(rows[0]), `|${' --- |'.repeat(w)}`, ...rows.slice(1).map(row)].join('\n'); }
    return n.textContent;
  };
  const blocks = (n: PMNode) => { const out: string[] = []; n.forEach((c) => { const t = block(c); if (t || c.type === N.paragraph) out.push(t); }); return out.join('\n\n').replace(/\n{3,}/g, '\n\n'); };
  const body = blocks(doc).trim(); return `${body}\n${notes.length ? `\n${notes.map((t, i) => `[^${i + 1}]: ${t}`).join('\n')}\n` : ''}`;
}
export function toPlain(doc: PMNode): string {
  const out: string[] = []; const notes = footnotes(doc); let k = 0; const line = (n: PMNode) => { let t = ''; n.forEach((c) => { t += c.isText ? c.text : c.type === N.hard_break ? '\n' : c.type === N.footnote ? `[${++k}]` : ''; }); return t; };
  const walk = (n: PMNode, lead: string) => n.forEach((c, _o, i) => { if (c.isTextblock) out.push(lead + line(c)); else if (c.type === N.table) { c.forEach((r) => { const cells: string[] = []; r.forEach((x) => { const p: string[] = []; x.descendants((y) => { if (y.isTextblock) p.push(line(y)); return !y.isTextblock; }); cells.push(p.join(' ')); }); out.push(cells.join('\t')); }); out.push(''); } else if (c.type === N.list_item || c.type === N.task_item) { const mark = c.type === N.task_item ? `[${c.attrs.done ? 'x' : ' '}] ` : n.type === N.ordered_list ? `${n.attrs.order + i}. ` : '- '; c.forEach((x, _p, j) => (x.isTextblock ? out.push((j ? lead + ' '.repeat(mark.length) : lead + mark) + line(x)) : walk(N.doc.create(null, x), `${lead}  `))); } else if (c.type === N.divider) out.push('----------'); else if (c.childCount) walk(c, lead); });
  walk(doc, ''); return `${out.join('\n').trimEnd()}\n${notes.length ? `\n${notes.map((n, i) => `[${i + 1}] ${n.text}`).join('\n')}\n` : ''}`;
}

/* ---- bringing in ---- */
const md = new MarkdownIt({ html: false, linkify: true });
export function fromMarkdown(text: string): PMNode {
  const notes = new Map<string, string>(); const body = text.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/^\[\^([^\]]+)\]:\s*(.+)$/gm, (_, k, t) => { notes.set(k, t); return ''; }); const d = new DOMParser().parseFromString(md.render(body), 'text/html');
  d.querySelectorAll('li').forEach((li) => { const p = li.firstElementChild?.tagName === 'P' ? li.firstElementChild : li; const t = p.firstChild; const m = t?.nodeType === 3 && /^\[([ xX])\]\s+/.exec(t.textContent || ''); if (m) { t!.textContent = t!.textContent!.slice(m[0].length); li.dataset.done = String(m[1] !== ' '); li.parentElement!.dataset.tasks = ''; } });
  d.querySelectorAll('ul[data-tasks] > li:not([data-done])').forEach((li) => { (li as HTMLElement).dataset.done = 'false'; });
  return fromHtml(d.body.innerHTML.replace(/\n<\/code><\/pre>/g, '</code></pre>').replace(/\[\^([^\]]+)\]/g, (all, k) => (notes.has(k) ? `<sup data-note="${esc(notes.get(k)!)}"></sup>` : all)));
}
export function fromPlain(text: string): PMNode {
  const blocks = text.replace(/\r\n?/g, '\n').trimEnd().split(/\n/); if (!text.trim()) return emptyDoc(); return N.doc.create(null, blocks.map((l) => N.paragraph.create(null, l ? schema.text(l) : null)));
}
export async function importBlob(name: string, blob: Blob, folderId: string, meta: Record<string, any> = {}): Promise<FileNode> {
  const e = ending(name); if (blob.size > 40e6) throw new Error('That file is larger than 40 MB.'); let doc: PMNode;
  if (e === '.docx') doc = await (await import('./docx')).fromDocx(blob); else if (e === '.md') doc = fromMarkdown(await blob.text()); else if (e === '.html' || e === '.htm') doc = fromHtml(await blob.text()); else if (e === '.txt') doc = fromPlain(await blob.text()); else throw new Error('Write reads .docx, .md, .html and .txt.');
  if (!doc.childCount) doc = emptyDoc(); doc.check(); const node = await files.create(folderId, `${stem(name)}.doc`, toText(doc)); return Object.keys(meta).length ? files.update(node.id, { meta: { ...node.meta, ...meta } }) : node;
}
/** Opens another kind of text as a new document next to it. The same text opened again gives the same document. */
export async function importNode(node: FileNode): Promise<FileNode> { const old = (await files.byEnding(['.doc'])).find((n) => n.meta.from === node.id && n.meta.fromRev === node.rev); return old ?? importBlob(node.name, await files.readBlob(node.id), node.parentId!, { from: node.id, fromRev: node.rev }); }
void fill; void fontCss;

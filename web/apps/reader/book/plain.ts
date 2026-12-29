// Markdown and plain text as books: split into chapters, with contents.
import { files, stem, type FileNode } from '@rt/sdk';
import { clean } from './clean';
import { textOf } from './anchors';
import type { FlowBook, PartText, Section, TocItem } from './types';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Words inside a line. Code first, so that nothing in it is touched. */
function inline(src: string): string {
  const keep: string[] = []; const hold = (h: string) => { keep.push(h); return `\u0001${keep.length - 1}\u0002`; };
  let s = src.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_, _t, c) => hold(`<code>${esc(c.replace(/^ (.*) $/, '$1'))}</code>`)).replace(/\\([\\`*_{}[\]()#+\-.!~|>])/g, (_, c) => hold(esc(c)));
  s = s.replace(/!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, (_, p) => hold(`<img src="${esc(p)}" alt="${esc(p.split('/').pop()!)}">`)).replace(/!\[([^\]]*)\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g, (_, a, u) => hold(`<img src="${esc(u)}" alt="${esc(a)}">`));
  s = s.replace(/\[\[([^\]|#]+)(#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_, t, _h, l) => hold(`<a href="note:${encodeURIComponent(t.trim())}">${esc(l || t)}</a>`)).replace(/\[([^\]]+)\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g, (_, l, u) => `${hold(`<a href="${esc(u)}">`)}${l}${hold('</a>')}`).replace(/<(https?:\/\/[^>\s]+)>/g, (_, u) => hold(`<a href="${esc(u)}">${esc(u)}</a>`)).replace(/(^|[\s(])(https?:\/\/[^\s<>)]+[^\s<>).,;:!?])/g, (_, b, u) => `${b}${hold(`<a href="${esc(u)}">${esc(u)}</a>`)}`);
  s = esc(s).replace(/\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g, '<strong><em>$1</em></strong>').replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>').replace(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?!\w)/g, '$1<strong>$2</strong>').replace(/\*(?=\S)([^*]*?\S)\*/g, '<em>$1</em>').replace(/(^|[^\w])_(?=\S)([^_]*?\S)_(?!\w)/g, '$1<em>$2</em>').replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<s>$1</s>').replace(/==(?=\S)([\s\S]*?\S)==/g, '<mark>$1</mark>').replace(/(  +|\\)\n/g, '<br>');
  for (let i = 0; i < 3; i++) s = s.replace(/\u0001(\d+)\u0002/g, (_, n) => keep[+n]); return s;
}
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])(\s+)(.*)$/; const HR = /^ {0,3}([-*_])(\s*\1){2,}\s*$/;
export function markdown(src: string): string {
  const lines = src.replace(/\r\n?/g, '\n').split('\n'); const out: string[] = []; let i = 0;
  while (i < lines.length) {
    const l = lines[i]; if (!l.trim()) { i++; continue; }
    const fence = /^ {0,3}(`{3,}|~{3,})\s*([\w+-]*)/.exec(l); if (fence) { const body: string[] = []; i++; while (i < lines.length && !lines[i].trim().startsWith(fence[1])) body.push(lines[i++]); i++; out.push(`<pre><code>${esc(body.join('\n'))}</code></pre>`); continue; }
    const h = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l); if (h) { out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); i++; continue; }
    if (HR.test(l)) { out.push('<hr>'); i++; continue; }
    if (/^ {0,3}>/.test(l)) { const body: string[] = []; while (i < lines.length && lines[i].trim() && (/^ {0,3}>/.test(lines[i]) || body.length)) body.push(lines[i++].replace(/^ {0,3}> ?/, '')); out.push(`<blockquote>${markdown(body.join('\n'))}</blockquote>`); continue; }
    const it = ITEM.exec(l);
    if (it) {
      const tag = /\d/.test(it[2]) ? 'ol' : 'ul'; const pad = it[1].length; const list: string[][] = []; let loose = false;
      while (i < lines.length) { const m = ITEM.exec(lines[i]); if (m && m[1].length <= pad + 1 && !HR.test(lines[i])) { if ((/\d/.test(m[2]) ? 'ol' : 'ul') !== tag || m[1].length < pad) break; list.push([m[4]]); i++; } else if (!lines[i].trim()) { const next = lines[i + 1] || ''; if (/^\s{2,}\S/.test(next) || (ITEM.test(next) && ITEM.exec(next)![1].length >= pad)) { if (ITEM.test(next) === false) loose = true; list[list.length - 1].push(''); i++; } else break; } else if (/^\s{2,}/.test(lines[i]) || list[list.length - 1].slice(-1)[0]) { list[list.length - 1].push(lines[i].replace(new RegExp(`^\\s{0,${pad + it[2].length + 1}}`), '')); i++; } else break; }
      const start = tag === 'ol' && parseInt(it[2], 10) !== 1 ? ` start="${parseInt(it[2], 10)}"` : '';
      out.push(`<${tag}${start}>${list.map((x) => { const box = /^\[([ xX])\]\s+/.exec(x[0]); if (box) x[0] = x[0].slice(box[0].length); let k = 1; while (k < x.length && x[k] && !ITEM.test(x[k])) k++; const head = inline(x.slice(0, k).join('\n')); const rest = x.slice(k).join('\n').trim() ? markdown(x.slice(k).join('\n')) : ''; return `<li${box ? ` data-done="${box[1] === ' ' ? 'no' : 'yes'}"` : ''}>${loose ? `<p>${head}</p>` : head}${rest}</li>`; }).join('')}</${tag}>`); continue;
    }
    if (l.includes('|') && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] || '') && (lines[i + 1] || '').includes('-')) {
      const cells = (r: string) => r.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|')); const al = cells(lines[i + 1]).map((c) => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : '')); const cell = (t: string, c: string, k: number) => `<${t}${al[k] ? ` style="text-align:${al[k]}"` : ''}>${inline(c)}</${t}>`;
      let html = `<table><thead><tr>${cells(l).map((c, k) => cell('th', c, k)).join('')}</tr></thead><tbody>`; i += 2; while (i < lines.length && lines[i].includes('|') && lines[i].trim()) html += `<tr>${cells(lines[i++]).map((c, k) => cell('td', c, k)).join('')}</tr>`; out.push(`${html}</tbody></table>`); continue;
    }
    const para: string[] = [l]; i++; while (i < lines.length && lines[i].trim() && !/^ {0,3}(#{1,6}\s|>|```|~~~)/.test(lines[i]) && !HR.test(lines[i]) && !(ITEM.test(lines[i]) && !/^\s*\d{2,}/.test(lines[i]))) { if (/^=+\s*$/.test(lines[i])) { out.push(`<h1>${inline(para.join('\n'))}</h1>`); para.length = 0; i++; break; } if (/^-+\s*$/.test(lines[i])) { out.push(`<h2>${inline(para.join('\n'))}</h2>`); para.length = 0; i++; break; } para.push(lines[i++]); }
    if (para.length) out.push(`<p>${inline(para.map((x) => x.replace(/^\s+/, '')).join('\n'))}</p>`);
  }
  return out.join('\n');
}
const CHAPTER = /^\s*((chapter|part|book|act|scene|letter|canto|section|kapitel|teil|chapitre|partie|cap[ií]tulo|parte|capitolo)\s+([ivxlcdm]+|\d+|[a-z]+)\b.{0,70}|(prologue|epilogue|preface|introduction|foreword|afterword|prolog|epilog|vorwort|einleitung|contents)\.?)\s*$/i;
function plain(src: string): string {
  const paras = src.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split(/\n\s*\n+/).filter((p) => p.trim()); const lines = src.split('\n').filter((l) => l.trim()); const full = lines.filter((l) => l.length > 50 && l.length < 90).length;
  const wrapped = lines.length > 20 && full / lines.length > 0.45; // broken by hand at a fixed width, as old text files are
  return paras.map((p) => { const t = p.replace(/^\n+|\s+$/g, ''); if (!t.includes('\n') && CHAPTER.test(t)) return `<h2>${esc(t.trim())}</h2>`; const art = /^ {2,}\S/m.test(t) && t.split('\n').length > 1; return `<p>${wrapped && !art ? esc(t.replace(/\s*\n\s*/g, ' ')) : esc(t).replace(/^ +/gm, (s) => '\u00a0'.repeat(s.length)).replace(/\n/g, '<br>')}</p>`; }).join('\n');
}
/** Reads a text file whatever its age: UTF-8, UTF-16 or old Windows text. */
async function decode(b: Blob) { const u = new Uint8Array(await b.arrayBuffer()); if (u[0] === 0xff && u[1] === 0xfe) return new TextDecoder('utf-16le').decode(u); if (u[0] === 0xfe && u[1] === 0xff) return new TextDecoder('utf-16be').decode(u); try { return new TextDecoder('utf-8', { fatal: true }).decode(u); } catch { return new TextDecoder('windows-1252').decode(u); } }

export async function openPlain(blob: Blob, node: FileNode): Promise<FlowBook> {
  if (blob.size > 25e6) throw new Error('This text is too long to open (more than 25 MB).');
  const kind = /\.txt$/i.test(node.name) ? 'txt' : 'md'; let src = await decode(blob); const front: Record<string, string> = {};
  if (kind === 'md') { const m = /^---\n([\s\S]*?)\n---\n?/.exec(src.replace(/\r\n?/g, '\n')); if (m) { src = src.replace(/\r\n?/g, '\n').slice(m[0].length); for (const l of m[1].split('\n')) { const p = /^(\w+):\s*"?(.*?)"?\s*$/.exec(l); if (p) front[p[1].toLowerCase()] = p[2]; } } }
  const doc = new DOMParser().parseFromString(kind === 'md' ? markdown(src) : plain(src), 'text/html'); const dir = node.path.slice(0, node.path.lastIndexOf('/'));
  const heads = [...doc.body.children].filter((e) => /^H[1-3]$/.test(e.tagName)); const total = doc.body.textContent!.length; const level = total < 60000 ? 0 : heads.filter((h) => h.tagName === 'H1').length > 1 ? 1 : 2;
  const chunks: Element[] = []; let cur = doc.createElement('div'); let size = 0; const flush = () => { if (cur.childNodes.length) chunks.push(cur); cur = doc.createElement('div'); size = 0; };
  for (const n of [...doc.body.childNodes]) { const h = n.nodeType === 1 && /^H[12]$/.test((n as Element).tagName) ? +(n as Element).tagName[1] : 9; if (level && h <= level && size > 400) flush(); else if (size > 60000) flush(); cur.append(n); size += n.textContent?.length || 0; } flush(); if (!chunks.length) chunks.push(cur);
  const toc: TocItem[] = []; let k = 0; chunks.forEach((c, part) => c.querySelectorAll('h1,h2,h3').forEach((h) => { const id = `h${k++}`; h.setAttribute('id', id); toc.push({ label: h.textContent!.trim(), part, anchor: id, depth: +h.tagName[1] - 1 }); })); const min = Math.min(...toc.map((t) => t.depth)); toc.forEach((t) => { t.depth -= min; });
  const urls: Promise<string | null>[] = []; const image = (s: string) => { const p = (async () => { if (/^data:image\//.test(s)) return s; if (/^[a-z]+:/i.test(s)) return null; let d = s; try { d = decodeURIComponent(s); } catch { /* as it is */ } const parts = d.startsWith('/') ? [] : dir.split('/').filter(Boolean); for (const x of d.split('/')) { if (x === '..') parts.pop(); else if (x && x !== '.') parts.push(x); } const n = (await files.byPath(`/${parts.join('/')}`)) || (await files.byPath(`/Notes/Pictures/${d.split('/').pop()}`)); return n ? files.url(n.id, { rev: n.rev }) : null; })(); urls.push(p); return p; };
  const slug = (s: string) => s.toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-');
  const made = new Map<number, Promise<Section>>(); const texts = new Map<number, Promise<PartText>>(); const first = toc[0]?.part === 0 && toc[0].depth === 0 ? toc[0].label : '';
  const section = (p: number) => { let s = made.get(p); if (!s) made.set(p, (s = clean(chunks[p], { image, link: (h) => { if (/^(https?|mailto):/i.test(h)) return { out: h }; if (h.startsWith('#')) { let a = h.slice(1); try { a = decodeURIComponent(a); } catch { /* as it is */ } const t = toc.find((x) => slug(x.label) === a); return t ? { to: `${t.part}#${t.anchor}` } : null; } return /^note:/.test(h) ? { to: h } : /^[a-z]+:/i.test(h) ? null : { to: `file:${h}` }; } }).then((root) => ({ root })))); return s; };
  const title = front.title || (kind === 'md' ? first : '') || stem(node.name); let last = title; const names = chunks.map((_, i) => (last = toc.find((t) => t.part === i)?.label || last));
  return { kind, info: { title, author: front.author || '' }, toc, parts: chunks.length, weights: chunks.map((c) => Math.max(1, c.textContent!.length)), section, titleOf: (p) => names[p], text: (p) => { let t = texts.get(p); if (!t) texts.set(p, (t = section(p).then((s) => textOf(s.root)))); return t; }, coverImage: async () => null, close: () => {} };
}

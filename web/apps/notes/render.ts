// A note as HTML: for reading, print, export, embedded notes and previews. Raw HTML in a note is shown as text, never run.
import type { SyntaxNode } from '@lezer/common';
import { headingKey, isPicture, isWeb, parseNote, wikiParts } from './markdown';

export interface RenderHost {
  /** Address of a picture, or null when it is not there. */
  picture?: (src: string) => string | null;
  /** Is there a note with this name? */
  exists?: (target: string) => boolean;
  /** HTML of another note for ![[Note]], or null. */
  embed?: (target: string, heading: string) => string | null;
  /** For files that leave the desk: links to notes become plain text. */
  plain?: boolean;
}
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const unescape = (s: string) => s.replace(/\\([!-/:-@[-`{-~])/g, '$1');
const HIDE = new Set(['HeaderMark', 'EmphasisMark', 'CodeMark', 'LinkMark', 'QuoteMark', 'ListMark', 'StrikethroughMark', 'MarkedMark', 'WikiMark', 'TaskMarker', 'CodeInfo', 'LinkTitle', 'TableDelimiter', 'LinkLabel']);
const front = /^---\n[\s\S]*?\n---(?:\n|$)/;
export const withoutFront = (text: string) => text.replace(front, '');

export function render(text: string, host: RenderHost = {}): string {
  text = withoutFront(text.replace(/\r\n?/g, '\n')); const tree = parseNote(text); const at = (n: { from: number; to: number }) => text.slice(n.from, n.to);
  const refs = new Map<string, string>(); tree.iterate({ enter(n) { if (n.name === 'LinkReference') { const m = /^\[([^\]]+)\]:\s*<?([^\s>]+)>?/.exec(at(n)); if (m) refs.set(m[1].toLowerCase(), m[2]); return false; } } });
  const used = new Map<string, number>(); const slug = (s: string) => { const k = headingKey(s).replace(/ /g, '-') || 'part'; const n = used.get(k) || 0; used.set(k, n + 1); return n ? `${k}-${n + 1}` : k; };
  const plain = (s: string) => esc(s);
  function kids(n: SyntaxNode, from = n.from, to = n.to): string { let out = ''; let p = from; for (let c = n.firstChild; c; c = c.nextSibling) { if (c.to <= from || c.from >= to) continue; if (c.from > p) out += plain(text.slice(p, c.from)); out += one(c); p = Math.max(p, c.to); } if (p < to) out += plain(text.slice(p, to)); return out; }
  const inline = (n: SyntaxNode) => kids(n).replace(/\n[ \t]*(?:&gt;[ \t]?)*/g, '\n').trim();
  const link = (url: string, body: string) => (isWeb(url) ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${body}</a>` : /^#/.test(url) ? `<a href="${esc(url)}">${body}</a>` : /\.md(#.*)?$/i.test(url) && !host.plain ? `<a class="md-link" data-note="${esc(decode(url.replace(/#.*$/, '')))}">${body}</a>` : `<span class="md-link">${body}</span>`);
  const image = (src: string, alt: string) => { const m = /^(.*?)\|(\d{2,4})$/.exec(alt); const w = m ? ` style="width:${m[2]}px"` : ''; const say = m ? m[1] : alt; const url = host.picture ? host.picture(src) : null; return url ? `<img src="${esc(url)}" alt="${esc(say)}"${w}>` : `<span class="md-lost">Picture: ${esc(say || src)}</span>`; };
  function one(n: SyntaxNode): string {
    const name = n.name; if (HIDE.has(name)) return '';
    const h = /^(?:ATX|Setext)Heading(\d)$/.exec(name); if (h) { const body = inline(n); return `<h${h[1]} id="${esc(slug(body.replace(/<[^>]+>/g, '')))}">${body}</h${h[1]}>\n`; }
    switch (name) {
      case 'Document': { let out = ''; for (let c = n.firstChild; c; c = c.nextSibling) out += one(c); return out; }
      case 'Paragraph': return `<p>${inline(n).replace(/\n/g, '<br>\n')}</p>\n`;
      case 'Emphasis': return `<em>${kids(n)}</em>`; case 'StrongEmphasis': return `<strong>${kids(n)}</strong>`; case 'Strikethrough': return `<del>${kids(n)}</del>`; case 'Marked': return `<mark>${kids(n)}</mark>`;
      case 'InlineCode': { const a = n.firstChild, b = n.lastChild; return `<code>${esc(text.slice(a ? a.to : n.from, b ? b.from : n.to).trim())}</code>`; }
      case 'Escape': return esc(at(n).slice(1)); case 'HardBreak': return '<br>\n'; case 'Entity': return at(n).replace(/[<>"]/g, ''); case 'HorizontalRule': return '<hr>\n';
      case 'Blockquote': { let out = ''; for (let c = n.firstChild; c; c = c.nextSibling) out += one(c); return `<blockquote>\n${out}</blockquote>\n`; }
      case 'BulletList': case 'OrderedList': { const tag = name === 'BulletList' ? 'ul' : 'ol'; const m = tag === 'ol' ? /^\d+/.exec(at(n)) : null; let out = ''; let task = false; for (let c = n.firstChild; c; c = c.nextSibling) if (c.name === 'ListItem') { task ||= !!c.getChild('Task'); out += one(c); } return `<${tag}${task ? ' class="md-tasks"' : ''}${m && m[0] !== '1' ? ` start="${Number(m[0])}"` : ''}>\n${out}</${tag}>\n`; }
      case 'ListItem': { let out = ''; let open = ''; for (let c = n.firstChild; c; c = c.nextSibling) { if (c.name === 'Paragraph') out += c.nextSibling && c.nextSibling.name === 'Paragraph' ? one(c) : inline(c).replace(/\n/g, '<br>\n'); else if (c.name === 'Task') { const done = /^\[[xX]\]/.test(at(c)); open = done ? ' class="is-done"' : ''; out += `<span class="md-tick${done ? ' is-on' : ''}" role="img" aria-label="${done ? 'Done' : 'To do'}"></span>${inline(c)}`; } else out += one(c); } return `<li${open}>${out}</li>\n`; }
      case 'FencedCode': case 'CodeBlock': { const parts: string[] = []; for (let c = n.firstChild; c; c = c.nextSibling) if (c.name === 'CodeText') parts.push(at(c)); const info = n.getChild('CodeInfo'); return `<pre${info ? ` data-lang="${esc(at(info))}"` : ''}><code>${esc(parts.join(name === 'CodeBlock' ? '\n' : ''))}</code></pre>\n`; }
      case 'Link': { const u = n.getChild('URL'); const marks = n.getChildren('LinkMark'); const body = kids(n, marks[0]?.to ?? n.from, marks[1]?.from ?? n.to); const url = u ? at(u).replace(/^<|>$/g, '') : refs.get((n.getChild('LinkLabel') ? at(n.getChild('LinkLabel')!) : `[${text.slice(marks[0]?.to ?? n.from, marks[1]?.from ?? n.to)}]`).slice(1, -1).toLowerCase()); return url ? link(url, body) : esc(at(n)); }
      case 'Image': { const u = n.getChild('URL'); const marks = n.getChildren('LinkMark'); return image(decode(u ? at(u).replace(/^<|>$/g, '') : ''), unescape(text.slice(marks[0]?.to ?? n.from, marks[1]?.from ?? n.to))); }
      case 'Autolink': { const u = n.getChild('URL'); const s = u ? at(u) : ''; return link(/@/.test(s) && !/:/.test(s) ? `mailto:${s}` : s, esc(s)); }
      case 'Wikilink': { const embed = text[n.from] === '!'; const p = wikiParts(text.slice(n.from + (embed ? 3 : 2), n.to - 2)); if (embed) { if (isPicture(p.target)) return image(p.target, /^\d+$/.test(p.alias) ? `|${p.alias}` : p.alias); const e = host.embed?.(p.target, p.heading); if (e != null) return e; } const say = esc(p.alias || (p.target ? p.target.split('/').pop() + (p.heading ? `, ${p.heading}` : '') : p.heading)); return host.plain ? `<span class="md-link">${say}</span>` : `<a class="md-link${!p.target || host.exists?.(p.target) !== false ? '' : ' is-new'}" data-note="${esc(p.target)}" data-heading="${esc(p.heading)}">${say}</a>`; }
      case 'Hashtag': return `<span class="md-tag" data-tag="${esc(at(n).slice(1))}">${esc(at(n))}</span>`;
      case 'Table': { let out = ''; const align = (n.getChild('TableDelimiter') ? at(n.getChild('TableDelimiter')!) : '').replace(/^\s*\||\|\s*$/g, '').split('|').map((c) => (/^\s*:-+:\s*$/.test(c) ? 'center' : /-:\s*$/.test(c) ? 'right' : '')); const row = (r: SyntaxNode, tag: string) => { const c = cellsOf(text, r); return `<tr>${align.map((a, i) => `<${tag}${a ? ` style="text-align:${a}"` : ''}>${c[i]?.node ? kids(c[i].node!) : ''}</${tag}>`).join('')}</tr>\n`; }; for (let c = n.firstChild; c; c = c.nextSibling) if (c.name === 'TableHeader') out += `<thead>${row(c, 'th')}</thead>\n<tbody>\n`; else if (c.name === 'TableRow') out += row(c, 'td'); return `<table>\n${out}</tbody></table>\n`; }
      case 'LinkReference': case 'Comment': case 'CommentBlock': return '';
      case 'HTMLBlock': return `<p>${esc(at(n))}</p>\n`; case 'HTMLTag': return /^<br\s*\/?>$/i.test(at(n)) ? '<br>' : esc(at(n));
      // A bare web address; the address inside a link is part of that link.
      case 'URL': return ['Link', 'Image', 'Autolink', 'LinkReference'].includes(n.parent?.name || '') ? '' : link(/^www\./i.test(at(n)) ? `https://${at(n)}` : /@/.test(at(n)) && !/:/.test(at(n)) ? `mailto:${at(n)}` : at(n), esc(at(n)));
      default: return n.firstChild ? kids(n) : plain(at(n));
    }
  }
  return one(tree.topNode);
}
const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
/** The cells of a table row, also the empty ones, which have no node of their own. */
export function cellsOf(text: string, row: SyntaxNode): { from: number; to: number; node: SyntaxNode | null }[] {
  const out: { from: number; to: number; node: SyntaxNode | null }[] = []; let start = row.from; let cell: SyntaxNode | null = null; let any = false;
  const push = (end: number) => { out.push({ from: start, to: end, node: cell }); cell = null; };
  for (let c = row.firstChild; c; c = c.nextSibling) { if (c.name === 'TableCell') { cell = c; any = true; } else if (c.name === 'TableDelimiter') { if (any || cell || text.slice(row.from, c.from).trim()) push(c.from); start = c.to; any = true; } }
  if (text.slice(start, row.to).trim()) push(row.to);
  return out;
}

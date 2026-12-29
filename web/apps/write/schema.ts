// What a document is made of, and how it is stored.
import { Schema, type DOMOutputSpec, type MarkSpec, type Node as PMNode, type NodeSpec } from 'prosemirror-model';
import { tableNodes } from 'prosemirror-tables';
import { files } from '@rt/sdk';

/* ---- colours: kept by name, so they stay readable by day and by lamplight ---- */
export const INKS = [
  { id: 'grey', label: 'Grey', hex: '#525C70' }, { id: 'red', label: 'Red', hex: '#B3261E' }, { id: 'rust', label: 'Rust', hex: '#A04526' }, { id: 'brass', label: 'Brass', hex: '#855B0B' },
  { id: 'green', label: 'Green', hex: '#1E7A4C' }, { id: 'teal', label: 'Teal', hex: '#17696A' }, { id: 'blue', label: 'Blue', hex: '#24418E' }, { id: 'plum', label: 'Plum', hex: '#6E3B72' }, { id: 'rose', label: 'Rose', hex: '#A8385C' },
];
export const MARKERS = [
  { id: 'yellow', label: 'Yellow', hex: '#F8E48A' }, { id: 'green', label: 'Green', hex: '#CBE6B9' }, { id: 'blue', label: 'Blue', hex: '#BFDDF2' },
  { id: 'pink', label: 'Pink', hex: '#F6C6D3' }, { id: 'orange', label: 'Orange', hex: '#F9D2A8' }, { id: 'grey', label: 'Grey', hex: '#DDE1E0' },
];
const rgb = (c: string): [number, number, number] | null => {
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim()); if (h) { const s = h[1].length === 3 ? h[1].replace(/./g, '$&$&') : h[1]; return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)) as any; }
  const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+%?))?/.exec(c); return m && !(m[4] && parseFloat(m[4]) === 0) ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};
/** The nearest of our colours, or null for plain black, white and near greys. */
function nearest(c: string, list: { id: string; hex: string }[], marker: boolean): string | null {
  const v = rgb(c); if (!v) return null; const max = Math.max(...v), min = Math.min(...v);
  if (marker ? max - min < 24 : max - min < 40) return !marker && min > 70 && max < 170 ? 'grey' : null;
  if (marker && max < 120) return null;
  const hue = ([r, g, b]: number[]) => { const l = Math.max(r, g, b) || 1; return [r / l, g / l, b / l]; }; const a = hue(v);
  let best = '', d = 9e9; for (const x of list) { if (x.id === 'grey') continue; const p = hue(rgb(x.hex)!); const e = a.reduce((s, n, i) => s + (n - p[i]) ** 2, 0); if (e < d) { d = e; best = x.id; } } return best;
}

/* ---- typefaces ---- */
export const FONTS = [
  { id: 'serif', label: 'Source Serif', css: "'Rt Source Serif', Georgia, serif", word: 'Source Serif 4' },
  { id: 'garamond', label: 'Garamond', css: "'Rt Garamond', Garamond, Georgia, serif", word: 'EB Garamond' },
  { id: 'slab', label: 'Zilla Slab', css: "'Rt Zilla', 'Zilla Slab', Rockwell, serif", word: 'Zilla Slab' },
  { id: 'sans', label: 'Atkinson', css: "'Atkinson Hyperlegible Next Variable', system-ui, sans-serif", word: 'Atkinson Hyperlegible Next' },
  { id: 'mono', label: 'Atkinson Mono', css: "'Atkinson Hyperlegible Mono Variable', ui-monospace, monospace", word: 'Atkinson Hyperlegible Mono' },
  { id: 'typed', label: 'Courier', css: "'Rt Courier', 'Courier New', monospace", word: 'Courier Prime' },
  { id: 'hand', label: 'Caveat', css: "'Rt Caveat', cursive", word: 'Caveat' },
];
export const fontCss = (id?: string | null) => FONTS.find((f) => f.id === id)?.css ?? FONTS[0].css;
export const SIZES = [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 40, 48, 60, 72];
/** The look of the whole document: body and heading type, spacing. */
export const LOOKS = [
  { id: 'letterpress', label: 'Letterpress', hint: 'Source Serif with slab headings', body: 'serif', head: 'slab', size: 11, line: 1.45, gap: 8, weight: 600 },
  { id: 'plain', label: 'Plain', hint: 'Atkinson throughout, very easy to read', body: 'sans', head: 'sans', size: 11, line: 1.45, gap: 8, weight: 700 },
  { id: 'book', label: 'Book', hint: 'Garamond, justified, indented paragraphs', body: 'garamond', head: 'garamond', size: 12.5, line: 1.4, gap: 0, weight: 600, justify: true, indent: true },
  { id: 'typed', label: 'Typescript', hint: 'Courier with wide lines', body: 'typed', head: 'typed', size: 12, line: 1.7, gap: 8, weight: 700 },
  { id: 'hand', label: 'By hand', hint: 'Caveat, for personal letters', body: 'hand', head: 'hand', size: 17, line: 1.3, gap: 10, weight: 700 },
] as { id: string; label: string; hint: string; body: string; head: string; size: number; line: number; gap: number; weight: number; justify?: boolean; indent?: boolean }[];
export interface Type { look: string; size?: number | null; line?: number | null }
export const lookOf = (doc: PMNode) => { const t = doc.attrs.type as Type; const l = LOOKS.find((x) => x.id === t?.look) ?? LOOKS[0]; return { ...l, size: t?.size || l.size, line: t?.line || l.line }; };

/* ---- the sheet of paper ---- */
export const PAPERS = { A4: { label: 'A4', w: 210, h: 297 }, A5: { label: 'A5', w: 148, h: 210 }, Letter: { label: 'US Letter', w: 215.9, h: 279.4 }, Legal: { label: 'US Legal', w: 215.9, h: 355.6 } } as Record<string, { label: string; w: number; h: number }>;
export const MARGINS = { narrow: { label: 'Narrow', x: 13, y: 14 }, normal: { label: 'Normal', x: 25, y: 24 }, wide: { label: 'Wide', x: 40, y: 32 } } as Record<string, { label: string; x: number; y: number }>;
export interface Page { size: string; landscape?: boolean; margin: string }
export interface Strip { left?: string; centre?: string; right?: string }
export interface Note { id: string; text: string; by: string; at: number; done?: boolean; replies?: { text: string; by: string; at: number }[] }
export const mm = (v: number) => (v * 96) / 25.4;
export function sheetOf(doc: PMNode) {
  const p = (doc.attrs.page || {}) as Page; const s = PAPERS[p.size] || PAPERS.A4; const m = MARGINS[p.margin] || MARGINS.normal;
  const [w, h] = p.landscape ? [s.h, s.w] : [s.w, s.h]; const small = Math.min(1, s.w / 200);
  return { w: Math.round(mm(w)), h: Math.round(mm(h)), mx: Math.round(mm(m.x * small)), my: Math.round(mm(m.y * small)), wmm: w, hmm: h, mxmm: m.x * small, mymm: m.y * small };
}

/* ---- nodes ---- */
const ALIGN = ['left', 'center', 'right', 'justify'];
const blockAttrs = { align: { default: null }, indent: { default: 0 }, line: { default: null } };
const readBlock = (el: HTMLElement) => {
  const a = el.style.textAlign || el.getAttribute('align') || ''; const line = parseFloat(el.dataset.line || '');
  const indent = el.dataset.indent !== undefined ? Number(el.dataset.indent) : Math.round((parseFloat(el.style.marginLeft) || 0) / (/pt$/.test(el.style.marginLeft) ? 36 : 48));
  return { align: ALIGN.includes(a) && a !== 'left' ? a : null, indent: Math.min(8, Math.max(0, indent || 0)), line: line || null };
};
const blockDom = (n: PMNode, more: Record<string, any> = {}) => {
  const st = [n.attrs.align && `text-align:${n.attrs.align}`, n.attrs.line && `line-height:${n.attrs.line}`, n.attrs.indent && `margin-left:${n.attrs.indent * 48}px`].filter(Boolean).join(';');
  return { ...more, ...(st ? { style: st } : {}), ...(n.attrs.indent ? { 'data-indent': n.attrs.indent } : {}), ...(n.attrs.line ? { 'data-line': n.attrs.line } : {}) };
};
const cell = tableNodes({ tableGroup: 'block', cellContent: 'block+', cellAttributes: { fill: { default: null, getFromDOM: (d) => d.dataset.fill || nearest(d.style.backgroundColor || '', MARKERS, true), setDOMAttr: (v, a) => { if (v) a['data-fill'] = v; } } } });
export const pictureUrl = (a: { file?: string | null; src?: string | null }) => (a.file ? files.url(a.file) : a.src || '');

const nodes: Record<string, NodeSpec> = {
  doc: { content: 'block+', attrs: { page: { default: { size: 'A4', margin: 'normal' } }, type: { default: { look: 'letterpress' } }, head: { default: null }, foot: { default: null }, plainFirst: { default: false }, goal: { default: 0 }, notes: { default: {} } } },
  paragraph: {
    content: 'inline*', group: 'block', attrs: { style: { default: 'body' }, ...blockAttrs },
    parseDOM: [
      { tag: 'p', getAttrs: (d) => { const el = d as HTMLElement; const c = `${el.dataset.style || ''} ${el.className}`; return { style: /subtitle/i.test(c) ? 'subtitle' : /\btitle\b|MsoTitle/i.test(c) ? 'title' : /\bsmall\b/.test(c) ? 'small' : 'body', ...readBlock(el) }; } },
    ],
    toDOM: (n) => ['p', blockDom(n, n.attrs.style === 'body' ? {} : { 'data-style': n.attrs.style, class: n.attrs.style }), 0],
  },
  heading: {
    content: 'inline*', group: 'block', defining: true, attrs: { level: { default: 1 }, ...blockAttrs },
    parseDOM: [1, 2, 3, 4, 5, 6].map((l) => ({ tag: `h${l}`, getAttrs: (d: any) => ({ level: Math.min(3, l), ...readBlock(d) }) })),
    toDOM: (n) => [`h${n.attrs.level}`, blockDom(n), 0],
  },
  blockquote: { content: 'block+', group: 'block', defining: true, parseDOM: [{ tag: 'blockquote' }], toDOM: () => ['blockquote', 0] },
  code_block: { content: 'text*', marks: '', group: 'block', code: true, defining: true, parseDOM: [{ tag: 'pre', preserveWhitespace: 'full' }], toDOM: () => ['pre', ['code', 0]] },
  divider: { group: 'block', parseDOM: [{ tag: 'hr' }], toDOM: () => ['hr'] },
  page_break: { group: 'block', selectable: true, parseDOM: [{ tag: 'div[data-page-break]' }, { tag: 'br[style*="page-break-before"]' }], toDOM: () => ['div', { 'data-page-break': '', style: 'break-after:page' }] },
  contents: { group: 'block', selectable: true, attrs: { depth: { default: 3 } }, parseDOM: [{ tag: 'nav[data-contents]', getAttrs: (d) => ({ depth: Number((d as HTMLElement).dataset.contents) || 3 }), ignore: false, getContent: () => null as any }], toDOM: (n) => ['nav', { 'data-contents': n.attrs.depth }] },
  figure: {
    content: 'inline*', group: 'block', draggable: true, selectable: true, isolating: true, attrs: { file: { default: null }, src: { default: null }, alt: { default: '' }, width: { default: 100 }, align: { default: 'center' }, ratio: { default: null } },
    parseDOM: [
      { tag: 'figure', contentElement: (d) => ((d as HTMLElement).querySelector('figcaption') ?? document.createElement('figcaption')) as HTMLElement, getAttrs: (d) => { const i = (d as HTMLElement).querySelector('img'); return i ? readPicture(i, d as HTMLElement) : false; } },
      { tag: 'img[src]', getAttrs: (d) => readPicture(d as HTMLElement) },
    ],
    toDOM: (n) => ['figure', { 'data-width': n.attrs.width, 'data-align': n.attrs.align, style: `text-align:${n.attrs.align}` }, ['img', { src: pictureUrl(n.attrs as any), alt: n.attrs.alt, 'data-file': n.attrs.file, 'data-ratio': n.attrs.ratio, style: `width:${n.attrs.width}%` }], ['figcaption', 0]] as DOMOutputSpec,
  },
  bullet_list: { content: 'list_item+', group: 'block', parseDOM: [{ tag: 'ul' }], toDOM: () => ['ul', 0] },
  ordered_list: {
    content: 'list_item+', group: 'block', attrs: { order: { default: 1 }, kind: { default: '1' } },
    parseDOM: [{ tag: 'ol', getAttrs: (d) => ({ order: Number((d as HTMLElement).getAttribute('start')) || 1, kind: /^[1aAiI]$/.test((d as HTMLElement).getAttribute('type') || '') ? (d as HTMLElement).getAttribute('type') : '1' }) }],
    toDOM: (n) => ['ol', { ...(n.attrs.order !== 1 ? { start: n.attrs.order } : {}), ...(n.attrs.kind !== '1' ? { type: n.attrs.kind } : {}) }, 0],
  },
  list_item: { content: 'paragraph block*', defining: true, parseDOM: [{ tag: 'li' }], toDOM: () => ['li', 0] },
  task_list: { content: 'task_item+', group: 'block', parseDOM: [{ tag: 'ul[data-tasks]', priority: 60 }], toDOM: () => ['ul', { 'data-tasks': '' }, 0] },
  task_item: { content: 'paragraph block*', defining: true, attrs: { done: { default: false } }, parseDOM: [{ tag: 'li[data-done]', priority: 60, getAttrs: (d) => ({ done: (d as HTMLElement).dataset.done === 'true' }) }], toDOM: (n) => ['li', { 'data-done': String(n.attrs.done) }, 0] },
  ...cell,
  footnote: { inline: true, group: 'inline', atom: true, attrs: { text: { default: '' } }, parseDOM: [{ tag: 'sup[data-note]', getAttrs: (d) => ({ text: (d as HTMLElement).dataset.note }), priority: 70 }], toDOM: (n) => ['sup', { 'data-note': n.attrs.text, class: 'fn' }], leafText: () => '' },
  hard_break: { inline: true, group: 'inline', selectable: false, parseDOM: [{ tag: 'br' }], toDOM: () => ['br'], leafText: () => '\n' },
  text: { group: 'inline' },
};
function readPicture(i: HTMLElement, fig?: HTMLElement) {
  const w = fig?.dataset.width || (/%$/.test(i.style.width) ? i.style.width : ''); const src = i.getAttribute('src') || ''; const own = i.dataset.file || /\/api\/files\/item\/([^/]+)\/content/.exec(src)?.[1] || null;
  if (!own && !/^(data:image\/|https?:|blob:)/.test(src)) return false as const;
  return { file: own, src: own ? null : src, alt: i.getAttribute('alt') || '', width: Math.min(100, Math.max(10, parseFloat(w) || 100)), align: ALIGN.includes(fig?.dataset.align || '') ? fig!.dataset.align : 'center', ratio: Number(i.dataset.ratio) || null };
}

/* ---- marks ---- */
const toggled = (tag: string, others: string[] = [], more: any[] = []): MarkSpec => ({ parseDOM: [{ tag }, ...others.map((t) => ({ tag: t })), ...more], toDOM: () => [tag, 0] });
const marks: Record<string, MarkSpec> = {
  comment: { attrs: { id: {} }, excludes: '', inclusive: false, parseDOM: [{ tag: 'span[data-comment]', getAttrs: (d) => ({ id: (d as HTMLElement).dataset.comment }) }], toDOM: (m) => ['span', { 'data-comment': m.attrs.id }, 0] },
  slot: { inclusive: false, parseDOM: [{ tag: 'span[data-slot]' }], toDOM: () => ['span', { 'data-slot': '' }, 0] },
  link: { attrs: { href: {} }, inclusive: false, parseDOM: [{ tag: 'a[href]', getAttrs: (d) => { const h = safeHref((d as HTMLElement).getAttribute('href') || ''); return h ? { href: h } : false; } }], toDOM: (m) => ['a', { href: m.attrs.href, title: m.attrs.href, rel: 'noopener noreferrer' }, 0] },
  strong: toggled('strong', [], [{ tag: 'b', getAttrs: (d: any) => (/^(normal|400)$/.test(d.style.fontWeight) ? false : null) }, { style: 'font-weight', getAttrs: (v: any) => (/^(bold(er)?|[6-9]\d\d)$/.test(v) ? null : false) }]),
  em: toggled('em', ['i'], [{ style: 'font-style=italic' }]),
  underline: toggled('u', [], [{ style: 'text-decoration', getAttrs: (v: any) => (/underline/.test(v) ? null : false), consuming: false }, { style: 'text-decoration-line', getAttrs: (v: any) => (/underline/.test(v) ? null : false), consuming: false }]),
  strike: toggled('s', ['del', 'strike'], [{ style: 'text-decoration', getAttrs: (v: any) => (/line-through/.test(v) ? null : false), consuming: false }]),
  sup: { ...toggled('sup', [], [{ style: 'vertical-align=super' }]), excludes: 'sub sup' }, sub: { ...toggled('sub', [], [{ style: 'vertical-align=sub' }]), excludes: 'sub sup' },
  colour: { attrs: { c: {} }, parseDOM: [{ tag: 'span[data-ink]', getAttrs: (d) => ({ c: (d as HTMLElement).dataset.ink }), consuming: false }, { style: 'color', getAttrs: (v) => { const c = nearest(v as string, INKS, false); return c ? { c } : false; } }], toDOM: (m) => ['span', { 'data-ink': m.attrs.c }, 0] },
  marker: { attrs: { c: {} }, parseDOM: [{ tag: 'mark', getAttrs: (d) => ({ c: (d as HTMLElement).dataset.marker || 'yellow' }) }, ...['background-color', 'background'].map((style) => ({ style, getAttrs: (v: any) => { const c = nearest(v, MARKERS, true); return c ? { c } : false; } }))], toDOM: (m) => ['mark', { 'data-marker': m.attrs.c }, 0] },
  font: { attrs: { f: {} }, parseDOM: [{ tag: 'span[data-font]', getAttrs: (d) => ({ f: (d as HTMLElement).dataset.font }), consuming: false }], toDOM: (m) => ['span', { 'data-font': m.attrs.f, style: `font-family:${fontCss(m.attrs.f)}` }, 0] },
  size: { attrs: { s: {} }, parseDOM: [{ tag: 'span[data-size]', getAttrs: (d) => ({ s: Number((d as HTMLElement).dataset.size) }), consuming: false }], toDOM: (m) => ['span', { 'data-size': m.attrs.s, style: `font-size:${m.attrs.s}pt` }, 0] },
  code: toggled('code', ['tt', 'kbd', 'samp']),
};
export function safeHref(h: string): string | null {
  const s = h.trim(); if (/^(https?:|mailto:|tel:|#)/i.test(s)) return s; if (/^[a-z][a-z0-9+.-]*:/i.test(s) || !s) return null;
  if (/^[^\s@/]+@[^\s@/]+\.[a-z]{2,}$/i.test(s)) return `mailto:${s}`; if (/^[^\s/]+\.[a-z]{2,}([/?#]\S*)?$/i.test(s)) return `https://${s}`; return null;
}
export const schema = new Schema({ nodes, marks });
export const N = schema.nodes; export const M = schema.marks;

/* ---- file format: ProseMirror's JSON, without everything that is only a default ---- */
const same = (a: any, b: any) => a === b || JSON.stringify(a) === JSON.stringify(b);
function lean(spec: Record<string, any> | undefined, attrs: Record<string, any>) {
  let out: any; for (const k in attrs) if (!(spec?.[k] && 'default' in spec[k] && same(spec[k].default, attrs[k]))) (out ||= {})[k] = attrs[k]; return out;
}
function pack(n: PMNode): any {
  const o: any = { type: n.type.name }; const a = lean(n.type.spec.attrs as any, n.attrs); if (a) o.attrs = a; if (n.isText) o.text = n.text;
  if (n.marks.length) o.marks = n.marks.map((m) => (Object.keys(m.attrs).length ? { type: m.type.name, attrs: m.attrs } : { type: m.type.name }));
  if (n.childCount) { o.content = []; n.forEach((c) => o.content.push(pack(c))); } return o;
}
export const toText = (doc: PMNode) => JSON.stringify({ format: 'rolltop-write', v: 1, doc: pack(doc) });
export const emptyDoc = () => N.doc.create(null, N.paragraph.create());
export function fromText(text: string): PMNode {
  if (!text.trim()) return emptyDoc();
  let j: any; try { j = JSON.parse(text); } catch { throw new Error('This file is not a Write document, or it is damaged. An earlier copy may still be good.'); }
  if (!j?.doc) throw new Error('This file is not a Write document.');
  const d = schema.nodeFromJSON(tidy(j.doc)); d.check(); return d;
}
/** Leaves out nodes and marks that this version does not know, so that a file never fails to open for that. */
function tidy(n: any): any {
  const o = { ...n }; if (o.marks) o.marks = o.marks.filter((m: any) => m && M[m.type]); if (o.content) o.content = o.content.filter((c: any) => c && N[c.type] && !(c.type === 'text' && !c.text)).map(tidy); return o;
}
export const isBlank = (doc: PMNode) => doc.childCount === 1 && doc.firstChild!.type === N.paragraph && !doc.firstChild!.childCount;
export function countWords(doc: PMNode) {
  let words = 0, chars = 0, solid = 0, paragraphs = 0;
  doc.descendants((n) => { if (n.isTextblock) { const t = n.textBetween(0, n.content.size, ' ', ' '); if (t.trim()) paragraphs++; words += (t.match(/[\p{L}\p{N}]+(?:['’.\-][\p{L}\p{N}]+)*/gu) || []).length; const c = [...t].length; chars += c; solid += t.replace(/\s/g, '').length; return false; } return true; });
  return { words, chars, solid, paragraphs };
}
export interface Head { pos: number; level: number; text: string; title?: boolean }
export function outlineOf(doc: PMNode): Head[] {
  const out: Head[] = []; doc.descendants((n, pos) => { if (n.type === N.heading && n.textContent.trim()) out.push({ pos, level: n.attrs.level, text: n.textContent.trim() }); else if (n.type === N.paragraph && n.attrs.style === 'title' && n.textContent.trim()) out.push({ pos, level: 0, text: n.textContent.trim(), title: true }); return !n.isTextblock; }); return out;
}

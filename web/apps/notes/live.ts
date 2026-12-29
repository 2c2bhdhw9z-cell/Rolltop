// Markdown that looks like the finished note while it is typed. Marks such as ** and [[ ]] show only where the cursor is.
import { syntaxTree } from '@codemirror/language';
import { Facet, StateEffect, type EditorState, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, hoverTooltip, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';
import { isPicture, isWeb, wikiParts } from './markdown';

export interface NoteHost {
  picture(src: string): string | null;
  exists(target: string): boolean;
  /** Opens a note; it is made when it is not there yet. */
  open(target: string, heading: string, aside: boolean): void;
  openTag(tag: string): void;
  /** HTML for a card about a note, or null. */
  preview(target: string, heading: string): string | null;
  embed(target: string, heading: string): string | null;
  menu(event: MouseEvent, what: { kind: 'picture'; from: number; to: number; src: string }): void;
}
export const noteHost = Facet.define<NoteHost, NoteHost>({ combine: (l) => l[0] });
/** Draw the links again: notes were made, renamed or removed. */
export const redraw = StateEffect.define<null>();
const hostOf = (s: EditorState) => s.facet(noteHost);

const el = (tag: string, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };

class Bullet extends WidgetType { eq() { return true; } toDOM() { const s = el('span', 'md-bullet'); s.setAttribute('aria-hidden', 'true'); return s; } ignoreEvent() { return false; } }
class Tick extends WidgetType {
  constructor(readonly on: boolean) { super(); } eq(o: Tick) { return o.on === this.on; }
  toDOM(view: EditorView) {
    const b = el('span', `md-tick${this.on ? ' is-on' : ''}`); b.setAttribute('role', 'checkbox'); b.setAttribute('aria-checked', String(this.on)); b.setAttribute('aria-label', this.on ? 'Done' : 'To do'); b.title = this.on ? 'Mark as not done' : 'Mark as done';
    b.onmousedown = (e) => { e.preventDefault(); }; b.onclick = (e) => { e.preventDefault(); toggleTick(view, view.posAtDOM(b)); }; return b;
  }
  ignoreEvent() { return true; }
}
/** Ticks or unticks the box at `pos`. */
export function toggleTick(view: EditorView, pos: number) { const line = view.state.doc.lineAt(pos); const m = /\[([ xX])\]/.exec(line.text); if (!m) return false; const at = line.from + m.index + 1; view.dispatch({ changes: { from: at, to: at + 1, insert: m[1] === ' ' ? 'x' : ' ' }, userEvent: 'input.tick' }); return true; }
class Rule extends WidgetType { eq() { return true; } toDOM() { return el('span', 'md-rule'); } ignoreEvent() { return false; } }
class CodeHead extends WidgetType {
  constructor(readonly name: string, readonly code: string) { super(); } eq(o: CodeHead) { return o.name === this.name && o.code === this.code; }
  toDOM() { const s = el('span', 'md-codehead'); s.append(el('span', '', this.name)); const b = el('button', '', 'Copy') as HTMLButtonElement; b.type = 'button'; b.onmousedown = (e) => e.preventDefault(); b.onclick = async () => { const { os } = await import('@rt/sdk'); await os.copy(this.code); b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1500); }; s.append(b); return s; }
  ignoreEvent(e: Event) { return (e.target as HTMLElement).tagName === 'BUTTON'; }
}
class Picture extends WidgetType {
  constructor(readonly src: string, readonly url: string | null, readonly alt: string, readonly width: number) { super(); }
  eq(o: Picture) { return o.src === this.src && o.url === this.url && o.alt === this.alt && o.width === this.width; }
  get estimatedHeight() { return this.width ? this.width * 0.7 : 240; }
  toDOM(view: EditorView) {
    const f = el('span', 'md-figure');
    if (!this.url) { f.classList.add('is-lost'); f.textContent = isWeb(this.src) ? `Picture on the web: ${this.src}` : `This picture was not found: ${this.src}`; return f; }
    const i = document.createElement('img'); i.src = this.url; i.alt = this.alt; i.draggable = false; if (this.width) i.style.width = `${this.width}px`; i.onload = () => view.requestMeasure(); i.onerror = () => { f.classList.add('is-lost'); f.textContent = `This picture could not be shown: ${this.src}`; };
    const grip = el('span', 'md-grip'); grip.title = 'Drag to resize'; f.append(i, grip); if (this.alt && !isPicture(this.alt)) f.append(el('span', 'md-caption', this.alt));
    const range = () => { let found: { from: number; to: number; text: string } | null = null; const p = view.posAtDOM(f); syntaxTree(view.state).iterate({ from: Math.max(0, p - 1), to: Math.min(view.state.doc.length, p + 1), enter: (n) => { if ((n.name === 'Image' || n.name === 'Wikilink') && n.from <= p && n.to >= p) found = { from: n.from, to: n.to, text: view.state.sliceDoc(n.from, n.to) }; } }); return found as { from: number; to: number; text: string } | null; };
    grip.onpointerdown = (e) => {
      e.preventDefault(); e.stopPropagation(); grip.setPointerCapture(e.pointerId); const x = e.clientX; const w = i.clientWidth; const max = f.parentElement!.clientWidth; let now = w;
      grip.onpointermove = (m) => { now = Math.round(Math.min(max, Math.max(40, w + m.clientX - x))); i.style.width = `${now}px`; };
      grip.onpointerup = () => { grip.onpointermove = grip.onpointerup = null; const r = range(); if (!r || now === w) return; const wiki = r.text.startsWith('![['); const next = wiki ? r.text.replace(/(\|[^\]]*)?\]\]$/, `|${now}]]`) : r.text.replace(/^!\[(.*?)(\|\d+)?\]\(/, (_, a) => `![${a}|${now}](`); view.dispatch({ changes: { from: r.from, to: r.to, insert: next }, userEvent: 'input.resize' }); };
    };
    f.oncontextmenu = (e) => { const r = range(); if (r) { e.preventDefault(); e.stopPropagation(); hostOf(view.state).menu(e, { kind: 'picture', from: r.from, to: r.to, src: this.src }); } };
    return f;
  }
  ignoreEvent(e: Event) { return (e.target as HTMLElement).className === 'md-grip' || e.type === 'contextmenu'; }
}
class Embed extends WidgetType {
  constructor(readonly target: string, readonly heading: string, readonly html: string) { super(); } eq(o: Embed) { return o.target === this.target && o.heading === this.heading && o.html === this.html; }
  toDOM(view: EditorView) { const d = el('span', 'md-embed'); const h = el('button', 'md-embed-title', this.target.split('/').pop() + (this.heading ? `, ${this.heading}` : '')) as HTMLButtonElement; h.type = 'button'; h.onclick = () => hostOf(view.state).open(this.target, this.heading, false); const b = el('span', 'md-body'); b.innerHTML = this.html; d.append(h, b); return d; }
  ignoreEvent(e: Event) { return !!(e.target as HTMLElement).closest('button'); }
}
const bullet = Decoration.replace({ widget: new Bullet() }); const rule = Decoration.replace({ widget: new Rule() }); const hide = Decoration.replace({}); const faint = Decoration.mark({ class: 'md-mark' });
const cls = new Map<string, Decoration>(); const mark = (c: string) => { let d = cls.get(c); if (!d) cls.set(c, (d = Decoration.mark({ class: c }))); return d; };
const lineCls = new Map<string, Decoration>(); const lineOf = (c: string, style = '') => { const k = `${c}|${style}`; let d = lineCls.get(k); if (!d) lineCls.set(k, (d = Decoration.line({ class: c, ...(style ? { attributes: { style } } : {}) }))); return d; };
const leadOf = (px: number, task = false) => { const k = `lead${px}${task}`; let d = cls.get(k); if (!d) cls.set(k, (d = Decoration.mark({ inclusiveStart: true, class: `md-lead${task ? ' is-task' : ''}`, attributes: { style: `min-width:${px}px` } }))); return d; };
export const STEP = 26;
const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

function build(view: EditorView): DecorationSet {
  const { state } = view; const doc = state.doc; const host = hostOf(state); const out: Range<Decoration>[] = []; const focus = view.hasFocus; const ranges = state.selection.ranges;
  const touched = (from: number, to: number) => focus && ranges.some((r) => r.from <= to && r.to >= from);
  const lineTouched = (pos: number) => { const l = doc.lineAt(pos); return touched(l.from, l.to); };
  const cut = (from: number, to: number, open: boolean) => { if (to > from) out.push((open ? faint : hide).range(from, to)); };
  const add = (d: Decoration, from: number, to = from) => out.push(d.range(from, to));
  const lines = (from: number, to: number, f: (l: { from: number; to: number; text: string; number: number }, i: number, last: boolean) => void) => { let l = doc.lineAt(from); const end = doc.lineAt(Math.max(from, to)).number; for (let i = 0; ; i++) { f(l, i, l.number === end); if (l.number >= end) break; l = doc.line(l.number + 1); } };
  const seen = new Set<number>();
  for (const { from, to } of view.visibleRanges) syntaxTree(state).iterate({ from, to, enter(ref) {
    const n = ref.node; const name = ref.name; const h = /^(ATX|Setext)Heading(\d)$/.exec(name);
    if (h) {
      const first = doc.lineAt(ref.from); add(lineOf(`md-h md-h${h[2]}${lineTouched(ref.from) ? ' is-here' : ''}`), first.from);
      if (h[1] === 'ATX') { const m = n.firstChild; if (m?.name === 'HeaderMark') { const end = Math.min(m.to + (/^[ \t]*/.exec(doc.sliceString(m.to, ref.to))?.[0].length || 0), ref.to); add(mark(`md-hash md-hash${h[2]}`), m.from, end); const tail = n.lastChild; if (tail && tail !== m && tail.name === 'HeaderMark' && tail.from > m.to) cut(tail.from, tail.to, lineTouched(ref.from)); } }
      else { const m = n.getChild('HeaderMark'); if (m) { const l = doc.lineAt(m.from); if (l.from !== first.from) add(lineOf('md-under'), l.from); } }
      return;
    }
    switch (name) {
      case 'Emphasis': add(mark('md-em'), ref.from, ref.to); break; case 'StrongEmphasis': add(mark('md-strong'), ref.from, ref.to); break; case 'Strikethrough': add(mark('md-del'), ref.from, ref.to); break; case 'Marked': add(mark('md-marked'), ref.from, ref.to); break;
      case 'EmphasisMark': case 'StrikethroughMark': case 'MarkedMark': { const p = n.parent!; cut(ref.from, ref.to, touched(p.from, p.to)); break; }
      case 'InlineCode': { const open = touched(ref.from, ref.to); add(mark('md-code'), ref.from, ref.to); for (const m of n.getChildren('CodeMark')) cut(m.from, m.to, open); return false; }
      case 'Escape': if (!touched(ref.from, ref.to)) cut(ref.from, ref.from + 1, false); return false;
      case 'HTMLTag': case 'HTMLBlock': case 'Comment': case 'CommentBlock': case 'LinkReference': if (name === 'HTMLBlock' || name === 'CommentBlock') lines(ref.from, ref.to, (l) => { if (l.to > l.from) add(mark('md-raw'), l.from, l.to); }); else add(mark('md-raw'), ref.from, ref.to); return false;
      case 'HorizontalRule': if (!lineTouched(ref.from)) add(rule, ref.from, ref.to); else add(faint, ref.from, ref.to); return false;
      case 'Blockquote': { let depth = 0; for (let p = n.parent; p; p = p.parent) if (p.name === 'Blockquote') depth++; if (!depth) lines(ref.from, ref.to, (l, i, last) => add(lineOf(`md-quote${i ? '' : ' is-first'}${last ? ' is-last' : ''}`), l.from)); break; }
      case 'QuoteMark': { const l = doc.lineAt(ref.from); const end = Math.min(l.to, ref.to + (doc.sliceString(ref.to, ref.to + 1) === ' ' ? 1 : 0)); cut(ref.from, end, touched(l.from, l.to)); break; }
      case 'ListItem': {
        let depth = 0; for (let p = n.parent; p; p = p.parent) if (p.name === 'ListItem') depth++;
        const m = n.getChild('ListMark'); if (!m) break; const l = doc.lineAt(m.from); const task = n.getChild('Task'); const marker = task?.getChild('TaskMarker'); let end = m.to; while (end < l.to && /[ \t]/.test(doc.sliceString(end, end + 1))) end++;
        const inQuote = doc.sliceString(l.from, m.from).includes('>'); const start = inQuote ? m.from : l.from; const px = STEP * (depth + 1); const done = !!marker && /[xX]/.test(doc.sliceString(marker.from, marker.to));
        if (!seen.has(l.from)) { seen.add(l.from); add(lineOf(`md-item${done ? ' is-done' : ''}`, `padding-left:calc(var(--edge-l) + ${px}px);text-indent:-${px}px`), l.from); }
        lines(l.from, ref.to, (k, i) => { if (!i || seen.has(k.from) || !k.text.trim()) return; const inner = syntaxTree(state).resolveInner(k.from + (/^[\s>]*/.exec(k.text)?.[0].length || 0), 1); let li: SyntaxNode | null = inner; while (li && li.name !== 'ListItem') { if (li.name === 'FencedCode' || li.name === 'Table') return; li = li.parent; } if (li && li.from === ref.from) { seen.add(k.from); const ws = /^[ \t]*/.exec(k.text)![0].length; if (ws) add(hide, k.from, k.from + ws); add(lineOf('md-item is-more', `padding-left:calc(var(--edge-l) + ${px}px)`), k.from); } });
        if (marker) { const at = touched(m.from, marker.to); let te = marker.to; if (doc.sliceString(te, te + 1) === ' ') te++; add(leadOf(px, true), start, te); if (at) add(faint, m.from, marker.to); else add(Decoration.replace({ widget: new Tick(done) }), m.from, marker.to); }
        else { add(leadOf(px), start, end); if (n.parent?.name === 'BulletList' && !touched(m.from, m.to)) add(bullet, m.from, m.to); else add(mark('md-number'), m.from, m.to); }
        break;
      }
      case 'FencedCode': {
        const open = touched(ref.from, ref.to); const info = n.getChild('CodeInfo'); const code = n.getChildren('CodeText').map((c) => doc.sliceString(c.from, c.to)).join('');
        const marks = n.getChildren('CodeMark'); const closed = marks.length > 1; const firstLine = doc.lineAt(ref.from);
        lines(ref.from, ref.to, (l, i, last) => { add(lineOf(`md-block${i ? '' : ' is-first'}${last ? ' is-last' : ''}`), l.from); if (!i && !open) { if (l.to > ref.from) add(Decoration.replace({ widget: new CodeHead(info ? doc.sliceString(info.from, info.to) : '', code.replace(/\n$/, '')) }), Math.max(l.from, ref.from), l.to); } else if (((!i) || (last && closed)) && l.to > l.from) { if (open) add(faint, l.from, l.to); else if (l.number !== firstLine.number) add(hide, l.from, l.to); } });
        break;
      }
      case 'CodeBlock': lines(ref.from, ref.to, (l, i, last) => add(lineOf(`md-block${i ? '' : ' is-first'}${last ? ' is-last' : ''}`), l.from)); return false;
      case 'Table': lines(ref.from, ref.to, (l) => add(lineOf('md-tablesource'), l.from)); break;
      case 'TableDelimiter': add(faint, ref.from, ref.to); break;
      case 'Link': {
        const marks = n.getChildren('LinkMark'); const url = n.getChild('URL'); const label = n.getChild('LinkLabel'); if (!url && !label) return; const open = touched(ref.from, ref.to); if (marks.length < 2) break;
        const a = marks[0].to; const b = marks[1].from; if (b > a) add(Decoration.mark({ class: 'md-link', attributes: { 'data-url': url ? doc.sliceString(url.from, url.to).replace(/^<|>$/g, '') : '', title: open ? 'Ctrl+click to open' : '' } }), a, b); cut(marks[0].from, a, open || b === a); cut(b, ref.to, open || b === a); break;
      }
      case 'URL': { const p = n.parent?.name; if (p === 'Link' || p === 'Image' || p === 'LinkReference') return false; const u = doc.sliceString(ref.from, ref.to); add(Decoration.mark({ class: 'md-link', attributes: { 'data-url': /^www\./i.test(u) ? `https://${u}` : /@/.test(u) && !u.includes(':') ? `mailto:${u}` : u } }), ref.from, ref.to); return false; }
      case 'Autolink': { const open = touched(ref.from, ref.to); for (const m of n.getChildren('LinkMark')) cut(m.from, m.to, open); break; }
      case 'Image': { const url = n.getChild('URL'); const marks = n.getChildren('LinkMark'); if (!url || marks.length < 2) return false; const src = decode(doc.sliceString(url.from, url.to).replace(/^<|>$/g, '')); const alt = doc.sliceString(marks[0].to, marks[1].from); const w = /^(.*?)\|(\d{2,4})$/.exec(alt); picture(ref.from, ref.to, src, w ? w[1] : alt, w ? Number(w[2]) : 0); return false; }
      case 'Wikilink': {
        const text = doc.sliceString(ref.from, ref.to); const embed = text[0] === '!'; const p = wikiParts(text.slice(embed ? 3 : 2, -2)); const open = touched(ref.from, ref.to);
        if (embed) { if (isPicture(p.target)) { picture(ref.from, ref.to, p.target, /^\d+$/.test(p.alias) ? '' : p.alias, /^\d+$/.test(p.alias) ? Number(p.alias) : 0); return false; } const html = host.embed(p.target, p.heading); if (html != null) { const w = new Embed(p.target, p.heading, html); if (open) { add(faint, ref.from, ref.to); add(Decoration.widget({ widget: w, side: 1 }), ref.to); } else add(Decoration.replace({ widget: w }), ref.from, ref.to); return false; } }
        const attributes = { 'data-note': p.target, 'data-heading': p.heading, title: open ? 'Ctrl+click to open' : '' }; const known = !p.target || host.exists(p.target); const target = n.getChild('WikiTarget')!; const alias = n.getChild('WikiAlias'); const show = alias || target; let a = show.from; if (!alias && !open) { const s = doc.sliceString(target.from, target.to); const h = s.indexOf('#'); const cutAt = (h < 0 ? s : s.slice(0, h)).lastIndexOf('/'); if (cutAt >= 0) a += cutAt + 1; else if (h === 0) a += 1; }
        add(Decoration.mark({ class: `md-link is-note${known ? '' : ' is-new'}`, attributes }), a, show.to); cut(ref.from, a, open); cut(show.to, ref.to, open); return false;
      }
      case 'Hashtag': add(Decoration.mark({ class: 'md-tag', attributes: { 'data-tag': doc.sliceString(ref.from + 1, ref.to) } }), ref.from, ref.to); return false;
    }
  } });
  function picture(from: number, to: number, src: string, alt: string, width: number) { const w = new Picture(src, host.picture(src), alt, width); if (touched(from, to)) { add(faint, from, to); add(Decoration.widget({ widget: w, side: 1 }), to); } else add(Decoration.replace({ widget: w }), from, to); }
  return Decoration.set(out, true);
}

const follow = (view: EditorView, e: MouseEvent): boolean => {
  const t = (e.target as HTMLElement).closest?.<HTMLElement>('.md-link, .md-tag'); if (!t || !view.contentDOM.contains(t) || t.closest('.cm-table')) return false; const aside = e.ctrlKey || e.metaKey || e.button === 1; const h = hostOf(view.state);
  const pos = view.posAtDOM(t); const s = view.state.selection.main; const line = view.state.doc.lineAt(pos); const open = view.hasFocus && s.from <= line.to && s.to >= line.from && !!t.title; if (open && !(e.ctrlKey || e.metaKey)) return false;
  if (t.dataset.tag !== undefined) { h.openTag(t.dataset.tag); return true; }
  if (t.dataset.note !== undefined) { h.open(t.dataset.note, t.dataset.heading || '', aside && !open); return true; }
  const url = t.dataset.url || ''; if (isWeb(url)) { window.open(url, '_blank', 'noopener,noreferrer'); return true; }
  if (url.startsWith('#')) { h.open('', decode(url.slice(1)), false); return true; } if (/\.md(#.*)?$/i.test(url)) { h.open(decode(url.replace(/#.*$/, '')).replace(/\.md$/i, ''), decode(url.split('#')[1] || ''), aside); return true; }
  return false;
};
const plugin = ViewPlugin.fromClass(class {
  decorations: DecorationSet; down = false; late = false; view: EditorView;
  constructor(view: EditorView) { this.view = view; this.decorations = build(view); window.addEventListener('mouseup', this.up, true); }
  up = () => { if (!this.down) return; this.down = false; if (this.late) { this.late = false; setTimeout(() => { if (this.view.dom.isConnected) this.view.dispatch({ effects: redraw.of(null) }); }, 0); } };
  destroy() { window.removeEventListener('mouseup', this.up, true); }
  update(u: ViewUpdate) {
    const must = u.docChanged || hostOf(u.startState) !== hostOf(u.state) || u.viewportChanged || syntaxTree(u.startState) !== syntaxTree(u.state) || u.transactions.some((t) => t.effects.some((e) => e.is(redraw)));
    if (must) this.decorations = build(u.view); else if (u.selectionSet || u.focusChanged) { if (this.down) this.late = true; else this.decorations = build(u.view); }
  }
}, { decorations: (v) => v.decorations, eventHandlers: {
  mousedown(e, view) { if (e.button === 0) { this.down = true; const t = (e.target as HTMLElement).closest?.('.md-link, .md-tag') as HTMLElement | null; if (t && follow(view, e)) { this.down = false; e.preventDefault(); return true; } } return false; },
  auxclick(e, view) { if (e.button === 1 && follow(view, e)) { e.preventDefault(); return true; } return false; },
} });

const card = hoverTooltip((view, pos) => {
  let hit: { from: number; to: number } | null = null; syntaxTree(view.state).iterate({ from: pos, to: pos, enter: (n) => { if (n.name === 'Wikilink') hit = { from: n.from, to: n.to }; } }); if (!hit) return null; const { from, to } = hit as { from: number; to: number };
  const text = view.state.sliceDoc(from, to); if (text[0] === '!') return null; const p = wikiParts(text.slice(2, -2)); if (!p.target) return null; const html = hostOf(view.state).preview(p.target, p.heading);
  return { pos: from, end: to, above: false, create: () => { const dom = el('div', 'nt-card'); if (html === null) dom.textContent = `There is no note called ${p.target} yet. Click to make it.`; else { dom.append(el('strong', '', p.target.split('/').pop())); const b = el('div', 'md-body'); b.innerHTML = html || '<p>This note is empty.</p>'; dom.append(b); } return { dom }; } };
}, { hoverTime: 420, hideOnChange: true });

export const liveMarkdown = (host: NoteHost): Extension => [noteHost.of(host), plugin, card];

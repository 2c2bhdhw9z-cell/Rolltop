// Real pages while typing. The text stays one flowing piece; empty floats push its lines over the gap between two sheets,
// so the browser itself breaks paragraphs between lines and nothing is ever inserted into the text.
import { EditorView } from 'prosemirror-view';
import { EditorState } from 'prosemirror-state';
import type { Node as PMNode, ResolvedPos } from 'prosemirror-model';
import { formatDate } from '@rt/sdk';
import { eachContents, nodeViews, outward } from './engine';
import { N, fontCss, lookOf, sheetOf, type Strip } from './schema';

export const GAP = 26;
const el = (tag: string, cls?: string, text?: string) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
export const fill = (t: string, page: number, pages: number, title: string) => t.replace(/\{(page|pages|title|date)\}/g, (_, k) => (k === 'page' ? String(page) : k === 'pages' ? String(pages) : k === 'title' ? title : formatDate(new Date())));
/** The look of the document as custom properties, used by the editor, print and export alike. */
export function lookVars(doc: PMNode): Record<string, string> { const l = lookOf(doc); return { '--wd-body': fontCss(l.body), '--wd-head': fontCss(l.head), '--wd-size': `${l.size}pt`, '--wd-line': String(l.line), '--wd-gap': `${l.gap}pt`, '--wd-weight': String(l.weight), '--wd-align': l.justify ? 'justify' : 'left', '--wd-first': l.indent ? '1.4em' : '0' }; }
export function footnotes(doc: PMNode) { const out: { pos: number; text: string }[] = []; doc.descendants((n, pos) => { if (n.type === N.footnote) out.push({ pos, text: n.attrs.text }); }); return out; }

export class Pager {
  on = false; scale = 1; count = 1; title = '';
  private flow: HTMLElement; private floats = el('div', 'wr-floats'); private strips = el('div', 'wr-strips'); private gauge = el('div', 'wr-notes wr-gauge');
  private base = 0; private sheet = { w: 0, h: 0, mx: 0, my: 0 }; private notes: number[] = []; private more: number[] = []; private T: number[] = [0]; private pushed = new Map<HTMLElement, number>(); private measured = new Map<string, number>();
  constructor(flow: HTMLElement, public view: EditorView, private opts: { onCount?: (n: number) => void; onNote?: (pos: number) => void; onStrip?: (which: 'head' | 'foot') => void } = {}) { this.flow = flow; this.floats.contentEditable = 'false'; flow.prepend(this.floats); flow.append(this.strips); this.strips.append(this.gauge); }
  private H(p: number) { return this.base - (this.notes[p] || 0) + (this.more[p] || 0); }
  private tops() { this.T = [0]; for (let p = 0; p <= this.count + 1; p++) this.T.push(this.T[p] + this.sheet.my * 2 + this.base + (this.more[p] || 0) + GAP); }
  private top(p: number) { return (this.T[p] ?? this.T[this.T.length - 1] + (p - this.T.length + 1) * (this.sheet.h + GAP)) + this.sheet.my; }
  private end(p: number) { return this.top(p) + this.H(p); }
  /** The sheet on which something at this height starts. Heights between two sheets belong to the next one. */
  private at(y: number) { let p = 0; while (this.top(p + 1) <= y + 0.5) p++; return y >= this.end(p) - 0.5 ? p + 1 : p; }
  private y(e: Element) { return (e.getBoundingClientRect().top - this.flow.getBoundingClientRect().top) / this.scale; }
  private hOf(e: Element) { return e.getBoundingClientRect().height / this.scale; }
  private setFloats() {
    this.tops(); const f = this.floats; while (f.childElementCount > this.count * 2) f.lastElementChild!.remove(); while (f.childElementCount < this.count * 2) f.append(el('i', f.childElementCount % 2 ? 'gap' : 'strut'));
    for (let p = 0; p < this.count; p++) { const a = `${this.H(p)}px`, b = p === this.count - 1 ? '0px' : `${(this.notes[p] || 0) + this.sheet.my * 2 + GAP}px`; const s = f.children[p * 2] as HTMLElement, g = f.children[p * 2 + 1] as HTMLElement; if (s.style.height !== a) s.style.height = a; if (g.style.height !== b) g.style.height = b; }
  }
  private bottom() { const last = this.view.dom.lastElementChild; return last ? this.y(last) + this.hOf(last) : 0; }
  private grow() { for (let i = 0; i < 40; i++) { const want = Math.max(1, this.at(this.bottom() - 1) + 1); if (want === this.count) return i > 0; const up = want > this.count; this.count = want; this.setFloats(); if (!up) return true; } return true; }
  private push(e: HTMLElement, px: number) { const old = this.pushed.get(e) || 0; if (Math.abs(old - px) < 0.5) return; if (px) { this.pushed.set(e, px); e.style.paddingTop = `${px}px`; } else { this.pushed.delete(e); e.style.paddingTop = ''; } }

  run() {
    const v = this.view as any; if (this.view.isDestroyed) return; v.domObserver.stop();
    try { if (this.on) this.pages(); else this.plain(); } finally { v.domObserver.start(); }
  }
  private plain() {
    if (this.floats.childElementCount) this.floats.replaceChildren(); for (const e of this.pushed.keys()) e.style.paddingTop = ''; this.pushed.clear(); this.notes = []; this.more = []; if (this.count !== 1) { this.count = 1; this.opts.onCount?.(1); }
    this.view.dom.querySelectorAll<HTMLElement>('.wr-rowgap').forEach((r) => r.remove()); this.view.dom.querySelectorAll<HTMLElement>('.tableWrapper').forEach((t) => { t.style.height = ''; }); this.view.dom.querySelectorAll<HTMLElement>('.wr-break').forEach((t) => { t.style.height = ''; }); this.view.dom.querySelectorAll<HTMLElement>('.wr-check').forEach((t) => { t.style.top = ''; });
    eachContents(this.view, (c) => { c.draw(); c.pages(() => null); }); const notes = footnotes(this.view.state.doc); this.strips.querySelectorAll('.wr-strip,.wr-band').forEach((e) => e.remove()); let end = this.strips.querySelector<HTMLElement>('.wr-endnotes'); if (!notes.length) end?.remove(); else { if (!end) this.strips.append((end = el('div', 'wr-notes wr-endnotes'))); this.noteList(end, notes.map((n, i) => ({ ...n, no: i + 1 }))); }
  }
  private noteList(host: HTMLElement, list: { pos: number; text: string; no: number }[]) {
    const key = JSON.stringify(list.map((n) => [n.no, n.text])); if (host.dataset.key !== key) { host.dataset.key = key; host.replaceChildren(...list.map((n) => { const b = el('button') as HTMLButtonElement; b.type = 'button'; b.append(el('sup', undefined, String(n.no)), el('span', n.text ? undefined : 'wr-dim', n.text || 'Empty footnote')); return b; })); }
    [...host.children].forEach((b, i) => { (b as HTMLElement).onclick = () => this.opts.onNote?.(list[i].pos); });
  }
  private noteHeight(list: { pos: number; text: string; no: number }[]) { if (!list.length) return 0; const key = `${this.sheet.w - this.sheet.mx * 2}|${JSON.stringify(list.map((n) => [n.no, n.text]))}|${this.flow.style.getPropertyValue('--wd-size')}${this.flow.style.getPropertyValue('--wd-body')}`; let h = this.measured.get(key); if (h === undefined) { this.noteList(this.gauge, list); h = Math.ceil(this.hOf(this.gauge)); this.gauge.replaceChildren(); delete this.gauge.dataset.key; if (this.measured.size > 400) this.measured.clear(); this.measured.set(key, h); } return Math.min(h, this.base * 0.6); }

  private pages() {
    const doc = this.view.state.doc; const s = sheetOf(doc); this.sheet = s; this.base = s.h - s.my * 2; this.flow.style.setProperty('--wr-room', `${Math.floor(this.base)}px`); this.flow.style.setProperty('--mx', `${s.mx}px`); for (const e of [...this.pushed.keys()]) if (!e.isConnected || !this.view.dom.contains(e)) this.pushed.delete(e);
    eachContents(this.view, (c) => c.draw()); const notes = footnotes(doc).map((n, i) => ({ ...n, no: i + 1 })); const raised = new Set<number>(); let onPage: (typeof notes)[] = []; this.setFloats();
    for (let round = 0; round < 24; round++) {
      this.grow(); const wantMore: number[] = []; onPage = []; let nth = 0;
      for (const e of this.view.dom.querySelectorAll<HTMLElement>(':scope > h1, :scope > h2, :scope > h3, :scope > p.title, .wr-break, .tableWrapper, .wr-task, sup.fn')) {
        if (e.matches('sup.fn')) { const n = notes[nth++]; if (n) (onPage[this.at(this.y(e))] ||= []).push(n); }
        else if (e.matches('.wr-break')) { const y = this.y(e); let p = 0; while (this.top(p + 1) <= y + 0.5) p++; const h = `${Math.max(20, this.top(p + 1) - y)}px`; if (e.style.height !== h) { e.style.height = h; if (p + 1 >= this.count) this.grow(); } }
        else if (e.matches('.tableWrapper')) this.table(e, wantMore);
        else if (e.matches('.wr-task')) { const y = this.y(e); const p = this.at(y); const box = e.firstElementChild as HTMLElement; const top = this.top(p) > y ? this.top(p) - y : y + 18 > this.end(p) ? this.top(p + 1) - y : 0; const t = top > 1 ? `${top}px` : ''; if (box.style.top !== t) box.style.top = t; }
        else { // a heading stays with what follows
          const y = this.y(e); const p = this.at(y); const old = this.pushed.get(e) || 0; let h = this.hOf(e) - old; let nx = e.nextElementSibling; while (nx && /^H\d$/.test(nx.tagName)) { h += this.hOf(nx) - (this.pushed.get(nx as HTMLElement) || 0) + 10; nx = nx.nextElementSibling; }
          this.push(e, nx && y > this.top(p) + 1 && y + h + 34 > this.end(p) && h < this.base * 0.6 ? this.top(p + 1) - y : 0); if (p + 1 >= this.count) this.grow();
        }
      }
      let changed = this.grow();
      for (let p = 0; p < Math.max(this.notes.length, onPage.length); p++) { const need = this.noteHeight(onPage[p] || []); const have = this.notes[p] || 0; if (need > have + 0.5) { this.notes[p] = need; raised.add(p); changed = true; break; } if (need < have - 0.5 && !raised.has(p)) { this.notes[p] = need; changed = true; break; } }
      for (let p = 0; p < Math.max(this.more.length, wantMore.length); p++) if (Math.abs((wantMore[p] || 0) - (this.more[p] || 0)) > 0.5) { this.more[p] = wantMore[p] || 0; changed = true; }
      if (!changed) break; this.setFloats();
    }
    this.draw(doc, onPage); eachContents(this.view, (c) => c.pages((pos) => this.pageOf(pos))); this.opts.onCount?.(this.count);
  }
  /** Tables stand outside the flow of lines, so their rows are moved here. */
  private table(w: HTMLElement, more: number[]) {
    const t = w.querySelector('table')!; const y = this.y(w); const rows = [...t.rows].filter((r) => !r.classList.contains('wr-rowgap')); const gaps = new Map<HTMLElement, number>(); let cur = y; const cols = [...(rows[0]?.cells ?? [])].reduce((a, c) => a + c.colSpan, 0) || 1;
    for (let i = 0; i < rows.length; ) {
      let n = 1; for (let k = 0; k < n && i + k < rows.length; k++) for (const c of rows[i + k].cells) n = Math.max(n, k + c.rowSpan); if (i === 0 && rows[0].cells[0]?.tagName === 'TH' && rows.length > n) n++;
      n = Math.min(n, rows.length - i); let h = 0; for (let k = 0; k < n; k++) h += this.hOf(rows[i + k]); if (h > this.base) { n = 1; h = this.hOf(rows[i]); }
      const p = this.at(cur); if (cur < this.top(p) - 0.5) { gaps.set(rows[i], this.top(p) - cur); cur = this.top(p); }
      let q = p; if (cur + h > this.end(p) + 1 && cur > this.top(p) + 1) { gaps.set(rows[i], (gaps.get(rows[i]) || 0) + this.top(p + 1) - cur); cur = this.top(p + 1); q = p + 1; }
      const over = cur + h - (this.end(q) - (this.more[q] || 0)); if (over > 1) more[q] = Math.max(more[q] || 0, over); cur += h; i += n;
    }
    for (const g of w.querySelectorAll<HTMLElement>('.wr-rowgap')) if (!gaps.has(g.nextElementSibling as HTMLElement)) g.remove();
    gaps.forEach((px, r) => { let g = r.previousElementSibling as HTMLElement | null; if (!g?.classList.contains('wr-rowgap')) { g = el('tr', 'wr-rowgap'); g.contentEditable = 'false'; const c = el('td') as HTMLTableCellElement; g.append(c); r.before(g); } const c = g.firstElementChild as HTMLTableCellElement; if (c.colSpan !== cols) c.colSpan = cols; if (c.style.height !== `${px}px`) c.style.height = `${px}px`; });
    const h = `${Math.ceil(cur - y) + 1}px`; if (w.style.height !== h) w.style.height = h;
  }
  private draw(doc: PMNode, onPage: { pos: number; text: string; no: number }[][]) {
    const { w, mx, my } = this.sheet; const head = doc.attrs.head as Strip | null, foot = doc.attrs.foot as Strip | null; this.flow.style.minHeight = `${this.T[this.count] - GAP}px`; const old = [...this.strips.querySelectorAll<HTMLElement>(':scope > .wr-strip, :scope > .wr-band')]; let k = 0; this.strips.querySelector('.wr-endnotes')?.remove();
    const need = (cls: string, top: number, height: number) => { let e = old[k++]; if (!e || e.className !== cls) { const n = el('div', cls); if (e) e.replaceWith(n); else this.strips.append(n); e = n; } const css = `top:${top}px;height:${height}px;width:${w}px`; if (e.style.cssText !== css && e.dataset.css !== css) { e.style.cssText = css; e.dataset.css = css; } return e; };
    const words = (e: HTMLElement, s: Strip | null, p: number, which: 'head' | 'foot') => { let r = e.querySelector<HTMLElement>('.wr-running'); if (!r) { r = el('div', 'wr-running'); r.append(el('span'), el('span'), el('span')); r.title = which === 'head' ? 'Header: click to change' : 'Footer: click to change'; r.onclick = () => this.opts.onStrip?.(which); e.append(r); } r.style.cssText = `left:${mx}px;right:${mx}px;height:${my}px`; const show = !(p === 0 && doc.attrs.plainFirst); [s?.left, s?.centre, s?.right].forEach((t, i) => { const x = show && t ? fill(t, p + 1, this.count, this.title) : ''; if (r!.children[i].textContent !== x) r!.children[i].textContent = x; }); };
    for (let p = 0; p < this.count; p++) {
      words(need('wr-strip is-head', this.T[p], my), head, p, 'head'); const f = need('wr-strip is-foot', this.end(p), (this.notes[p] || 0) + my); let list = f.querySelector<HTMLElement>('.wr-notes'); if (!list) f.append((list = el('div', 'wr-notes'))); list.style.cssText = `left:${mx}px;right:${mx}px`; this.noteList(list, onPage[p] || []); words(f, foot, p, 'foot');
      if (p < this.count - 1) need('wr-band', this.T[p + 1] - GAP, GAP);
    }
    for (; k < old.length; k++) old[k].remove();
  }
  pageOf(pos: number): number | null { if (!this.on) return null; try { const d = this.view.nodeDOM(pos); const y = d instanceof HTMLElement ? this.y(d) + (this.pushed.get(d) || 0) : (this.view.coordsAtPos(pos).top - this.flow.getBoundingClientRect().top) / this.scale; return Math.min(this.count, this.at(y) + 1); } catch { return null; } }

  /** Where each sheet begins in the document. */
  starts(): number[] {
    const out: number[] = [0]; const doc = this.view.state.doc; const f0 = this.flow.getBoundingClientRect().top; const pageAt = (pos: number) => this.at((this.view.coordsAtPos(pos, 1).top - f0) / this.scale + 2);
    const before = ($p: ResolvedPos) => { let d = $p.depth; while (d > 1 && $p.index(d - 1) === 0) d--; return $p.before(d); };
    const mark = (p: number, pos: number) => { while (out.length <= p) out.push(pos); };
    doc.descendants((n, pos) => {
      if (n.type === N.table) { const t = (this.view.nodeDOM(pos) as HTMLElement).querySelector('table')!; const rows = [...t.rows].filter((r) => !r.classList.contains('wr-rowgap')); let at = pos + 1; n.forEach((r, _o, i) => { const p = this.at(this.y(rows[i]) + 1); if (p >= out.length) mark(p, i ? at : before(doc.resolve(pos + 1))); at += r.nodeSize; }); return false; }
      if (n.isAtom && n.isBlock) { const p = this.at(this.y(this.view.nodeDOM(pos) as HTMLElement) + 1); if (p >= out.length && n.type !== N.page_break) mark(p, before(doc.resolve(pos + 1))); return false; }
      if (!n.isTextblock) return true; if (n.type === N.figure) { const p = this.at(this.y(this.view.nodeDOM(pos) as HTMLElement) + 1); if (p >= out.length) mark(p, before(doc.resolve(pos + 1))); return false; }
      const a = pos + 1, b = pos + 1 + n.content.size; const first = pageAt(a), last = pageAt(b); if (first >= out.length) mark(first, before(doc.resolve(a)));
      for (let p = first + 1; p <= last; p++) { let lo = a, hi = b; while (lo < hi) { const mid = (lo + hi) >> 1; if (pageAt(mid) >= p) hi = mid; else lo = mid + 1; } mark(p, lo); } return false;
    });
    while (out.length < this.count) out.push(doc.content.size); return out;
  }
}

/** The finished sheets as plain HTML, the same breaks as on the desk. Used for printing. */
export async function sheets(doc: PMNode, title: string): Promise<HTMLElement[]> {
  const s = sheetOf(doc); const host = el('div', 'app-write wr-hidden'); const flow = el('div', 'wr-flow wr-doc is-pages'); flow.style.cssText = `width:${s.w}px;padding:${s.my}px ${s.mx}px`; for (const [k, v] of Object.entries(lookVars(doc))) flow.style.setProperty(k, v); host.append(flow); document.body.append(host);
  const place = el('div'); flow.append(place); const view = new EditorView(place, { state: EditorState.create({ doc }), nodeViews: nodeViews as any, editable: () => false });
  try {
    await Promise.all([...flow.querySelectorAll('img')].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 6000); })))); await document.fonts.ready;
    const tables = [...view.dom.querySelectorAll('table')]; for (const t of tables) if (!t.parentElement!.classList.contains('tableWrapper')) { const w = el('div', 'tableWrapper'); t.replaceWith(w); w.append(t); }
    const pager = new Pager(flow, view); pager.on = true; pager.title = title; pager.run(); const starts = pager.starts(); const ends = [...starts.slice(1), doc.content.size]; const heads = flow.querySelectorAll('.wr-strip.is-head'), feet = flow.querySelectorAll('.wr-strip.is-foot'); let noteNo = 0;
    const nav = view.dom.querySelectorAll('.wr-contents'); let navNo = 0;
    return starts.map((from, p) => {
      const sheet = el('section', 'wr-sheet wr-doc'); sheet.style.cssText = `width:${s.w}px;height:${s.h}px`; const body = el('div', 'wr-body-print ProseMirror'); body.style.cssText = `left:${s.mx}px;top:${s.my}px;width:${s.w - s.mx * 2}px;counter-reset:fn ${noteNo}`; const part = doc.cut(from, ends[p]); outward.serializeFragment(part.content, {}, body); part.descendants((n) => { if (n.type === N.footnote) noteNo++; });
      const $b = doc.resolve(from); let e: Element | null = body.firstElementChild, d = 1; if (from) while (e) { if (d < $b.depth || (d === $b.depth && $b.parent.isTextblock)) e.classList.add('is-rest'); if (e.tagName === 'OL' && d <= $b.depth) (e as HTMLOListElement).start = ($b.node(d).attrs.order || 1) + $b.index(d); e = e.firstElementChild; d++; }
      const $e = doc.resolve(ends[p]); if ($e.parent.isTextblock && $e.parentOffset < $e.parent.content.size) { let l: Element | null = body.lastElementChild; while (l && !/^(P|H\d)$/.test(l.tagName)) l = l.lastElementChild; l?.classList.add('is-broken'); }
      body.querySelectorAll('[data-page-break]').forEach((x) => x.remove()); body.querySelectorAll('nav[data-contents]').forEach((x) => { const n = nav[navNo++]; if (n) x.replaceWith(n.cloneNode(true)); });
      const head = heads[p]?.cloneNode(true) as HTMLElement, foot = feet[p]?.cloneNode(true) as HTMLElement; if (foot) { const h = parseFloat(foot.style.height); foot.style.top = `${s.h - h}px`; } if (head) head.style.top = '0'; sheet.append(body, ...[head, foot].filter(Boolean)); return sheet;
    });
  } finally { view.destroy(); host.remove(); }
}
export async function print(doc: PMNode, title: string) {
  const list = await sheets(doc, title); const s = sheetOf(doc); const frame = document.createElement('iframe'); frame.className = 'wr-printer'; frame.setAttribute('aria-hidden', 'true'); frame.style.cssText = 'position:fixed;left:-9999px;top:0;width:10px;height:10px;border:0'; document.body.append(frame); const d = frame.contentDocument!;
  d.documentElement.dataset.light = 'day'; d.title = title; d.body.className = 'app-write wr-print'; const waits: Promise<any>[] = [];
  document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]').forEach((l) => { const c = d.createElement('link'); c.rel = 'stylesheet'; c.href = l.href; waits.push(new Promise((r) => { c.onload = c.onerror = r; })); d.head.append(c); });
  const st = d.createElement('style'); st.textContent = `@page{size:${s.wmm}mm ${s.hmm}mm;margin:0}html,body{margin:0;height:auto;background:#fff}`; d.head.append(st); for (const [k, v] of Object.entries(lookVars(doc))) d.body.style.setProperty(k, v); d.body.append(...list.map((x) => d.importNode(x, true)));
  await Promise.all(waits); await Promise.all([...d.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; })))); await d.fonts.ready; await new Promise((r) => setTimeout(r, 60));
  const w = frame.contentWindow!; w.addEventListener('afterprint', () => setTimeout(() => frame.remove(), 500)); setTimeout(() => frame.remove(), 600000); w.focus(); w.print();
}

// Letters of a rendered text, counted from its start, to ranges and rectangles and back.
import type { PartText } from './types';
export interface Box { x: number; y: number; w: number; h: number }
const BLOCK = /^(P|DIV|H[1-6]|LI|UL|OL|DL|DT|DD|BLOCKQUOTE|PRE|TABLE|TR|TD|TH|CAPTION|FIGURE|FIGCAPTION|SECTION|ARTICLE|ASIDE|HEADER|FOOTER|NAV|MAIN|HR|BR)$/;

export class TextIndex {
  nodes: Text[] = []; starts: number[] = []; length = 0;
  constructor(public root: HTMLElement) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) if (n.data) { this.nodes.push(n); this.starts.push(this.length); this.length += n.data.length; }
  }
  private nodeAt(o: number) { let a = 0; let b = this.starts.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (this.starts[m] <= o) a = m; else b = m - 1; } return a; }
  range(start: number, end: number): Range | null {
    if (!this.nodes.length) return null; const r = document.createRange(); start = Math.max(0, Math.min(start, this.length)); end = Math.max(start, Math.min(end, this.length));
    const a = this.nodeAt(start); const b = this.nodeAt(Math.max(start, end - 1)); r.setStart(this.nodes[a], Math.min(this.nodes[a].data.length, start - this.starts[a])); r.setEnd(this.nodes[b], Math.min(this.nodes[b].data.length, end - this.starts[b])); return r;
  }
  offsetOf(node: Node, offset: number) { if (!this.root.contains(node)) return this.root.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_PRECEDING ? 0 : this.length; const r = document.createRange(); r.setStart(this.root, 0); r.setEnd(node, offset); return r.toString().length; }
  /** Where a letter is on the screen. Steps over letters that take no room. */
  rectAt(o: number): DOMRect | null {
    if (!this.nodes.length) return null; o = Math.max(0, Math.min(o, this.length - 1)); const r = document.createRange();
    for (let i = this.nodeAt(o), k = o - this.starts[i], tries = 0; i < this.nodes.length && tries < 400; tries++) { const n = this.nodes[i]; if (k >= n.data.length) { i++; k = 0; continue; } r.setStart(n, k); r.setEnd(n, k + 1); const q = r.getClientRects()[0]; if (q && (q.width || q.height)) return q; k++; }
    for (let i = this.nodes.length - 1; i >= 0; i--) { r.selectNodeContents(this.nodes[i]); const q = r.getClientRects(); if (q.length) return q[q.length - 1]; }
    return null;
  }
  /** The first letter for which `past` is true, when it is false before and true after. */
  first(past: (r: DOMRect) => boolean) { let a = 0; let b = this.length; while (a < b) { const m = (a + b) >> 1; const r = this.rectAt(m); if (r && past(r)) b = m; else a = m + 1; } return Math.min(a, Math.max(0, this.length - 1)); }
  /** One box per line, relative to `origin`. */
  boxes(start: number, end: number, origin: DOMRect, k = 1): Box[] {
    const out: Box[] = []; if (!this.nodes.length || end <= start) return out; const r = document.createRange();
    for (let i = this.nodeAt(Math.max(0, start)); i < this.nodes.length && this.starts[i] < end; i++) {
      const n = this.nodes[i]; const a = Math.max(0, start - this.starts[i]); const b = Math.min(n.data.length, end - this.starts[i]); if (b <= a) continue; r.setStart(n, a); r.setEnd(n, b);
      for (const q of r.getClientRects()) {
        if (q.width < 0.5 || q.height < 1) continue; const box = { x: (q.left - origin.left) / k, y: (q.top - origin.top) / k, w: q.width / k, h: q.height / k }; const p = out[out.length - 1];
        if (p && Math.abs(p.y + p.h / 2 - box.y - box.h / 2) < Math.min(p.h, box.h) * 0.5 && box.x - (p.x + p.w) < Math.max(p.h, box.h) && box.x >= p.x - 1) { const y = Math.min(p.y, box.y); p.h = Math.max(p.y + p.h, box.y + box.h) - y; p.y = y; p.w = Math.max(p.x + p.w, box.x + box.w) - p.x; } else out.push(box);
      }
    }
    return out;
  }
}
/** The text of rendered (or detached) content with a line break between blocks. */
export function textOf(root: HTMLElement): PartText {
  const map: [number, number][] = []; let raw = ''; let s = ''; let gap = false;
  const walk = (el: Node) => { for (let n = el.firstChild; n; n = n.nextSibling) { if (n.nodeType === 3) { const d = (n as Text).data; if (!d) continue; if (gap && s && !/\s$/.test(s)) s += '\n'; gap = false; map.push([s.length, raw.length]); s += d; raw += d; } else if (n.nodeType === 1) { const b = BLOCK.test((n as Element).tagName); if (b) gap = true; walk(n); if (b) gap = true; } } };
  walk(root); return { raw, s, map };
}
export function toRaw(t: PartText, i: number) { let a = 0; let b = t.map.length - 1; if (b < 0) return i; while (a < b) { const m = (a + b + 1) >> 1; if (t.map[m][0] <= i) a = m; else b = m - 1; } const next = t.map[a + 1]?.[1] ?? t.raw.length; return Math.min(next, t.map[a][1] + i - t.map[a][0]); }
export function toS(t: PartText, r: number) { let a = 0; let b = t.map.length - 1; if (b < 0) return r; while (a < b) { const m = (a + b + 1) >> 1; if (t.map[m][1] <= r) a = m; else b = m - 1; } return t.map[a][0] + r - t.map[a][1]; }

/** Lower case and without accents, letter for letter, so that places stay the same. */
export const foldKeep = (s: string) => (/^[\x00-\x7f]*$/.test(s) ? s.toLowerCase() : Array.from({ length: s.length }, (_, i) => { const c = s[i]; if (c < '\u0080') return c.toLowerCase(); if (c === '’' || c === '‘') return "'"; if (c === '“' || c === '”') return '"'; if (c === '\u00a0') return ' '; if (c === '\u00ad') return '\u00ad'; return c.normalize('NFD')[0].toLowerCase()[0] || c; }).join(''));
export interface Hit { part: number; start: number; end: number; before: string; text: string; after: string }
export const queryRe = (q: string, words = false) => { const f = foldKeep(q.trim()); if (!f) return null; const body = f.split(/\s+/).map((w) => [...w].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\u00ad?')).join('\\s+'); return new RegExp(words ? `(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])` : body, 'gu'); };
export function findIn(t: PartText, part: number, re: RegExp, limit = 500): Hit[] {
  const f = foldKeep(t.s); const out: Hit[] = []; re.lastIndex = 0; const flat = (x: string) => x.replace(/\s+/g, ' ');
  for (let m = re.exec(f); m && out.length < limit; m = re.exec(f)) { if (!m[0]) { re.lastIndex++; continue; } const a = m.index; const b = a + m[0].length; const from = Math.max(0, a - 44); out.push({ part, start: toRaw(t, a), end: toRaw(t, b - 1) + 1, before: (from ? '…' : '') + flat(t.s.slice(from, a)).replace(from ? /^\S*\s/ : /^$/, ''), text: flat(t.s.slice(a, b)), after: flat(t.s.slice(b, b + 70)) }); }
  return out;
}

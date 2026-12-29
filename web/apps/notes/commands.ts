// What the toolbar and the keys do to the Markdown.
import { indentLess, indentMore } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import { EditorSelection, type ChangeSpec, type EditorState } from '@codemirror/state';
import type { EditorView, KeyBinding } from '@codemirror/view';

const around: Record<string, string> = { bold: '**', italic: '*', strike: '~~', mark: '==', code: '`' }; const nodeOf: Record<string, string> = { bold: 'StrongEmphasis', italic: 'Emphasis', strike: 'Strikethrough', mark: 'Marked', code: 'InlineCode' };
export type Inline = 'bold' | 'italic' | 'strike' | 'mark' | 'code';
const wrapping = (s: EditorState, from: number, to: number, name: string) => { let hit: { from: number; to: number } | null = null; syntaxTree(s).iterate({ from, to, enter: (n) => { if (n.name === name && n.from <= from && n.to >= to) hit = { from: n.from, to: n.to }; } }); return hit as { from: number; to: number } | null; };
export function toggleInline(view: EditorView, kind: Inline) {
  const m = around[kind]; const s = view.state; if (s.readOnly) return true;
  view.dispatch(s.changeByRange((r) => {
    const w = wrapping(s, r.from, r.to, nodeOf[kind]);
    if (w) { const len = kind === 'code' ? /^`+/.exec(s.sliceDoc(w.from, w.to))![0].length : m.length; return { changes: [{ from: w.from, to: w.from + len }, { from: w.to - len, to: w.to }], range: EditorSelection.range(Math.max(w.from, r.anchor - len), Math.max(w.from, r.head - len)) }; }
    let { from, to } = r; if (from === to) { const word = s.wordAt(from); if (word && word.from < from && word.to > from) { from = word.from; to = word.to; } else if (s.sliceDoc(from, from + m.length) === m && s.sliceDoc(from - m.length, from) === m) return { changes: { from: from - m.length, to: from + m.length }, range: EditorSelection.cursor(from - m.length) }; else return { changes: { from, insert: m + m }, range: EditorSelection.cursor(from + m.length) }; }
    const t = s.sliceDoc(from, to); const a = from + (t.length - t.trimStart().length); const b = to - (t.length - t.trimEnd().length); if (b <= a) return { range: r };
    if (r.empty) return { changes: [{ from: a, insert: m }, { from: b, insert: m }], range: EditorSelection.cursor(r.head + m.length) };
    return { changes: [{ from: a, insert: m }, { from: b, insert: m }], range: EditorSelection.range(a + m.length, b + m.length) };
  }), { userEvent: 'input.format', scrollIntoView: true }); view.focus(); return true;
}
const LEAD = /^(\s*)(?:(#{1,6})\s+|([-*+])\s+\[([ xX])\]\s+|([-*+])\s+|(\d+)[.)]\s+|(>)\s?)?/;
export type Block = 'text' | 'h1' | 'h2' | 'h3' | 'bullets' | 'numbers' | 'checks' | 'quote';
export function blockAt(s: EditorState, pos = s.selection.main.head): Block { const m = LEAD.exec(s.doc.lineAt(pos).text)!; return m[2] ? (`h${Math.min(3, m[2].length)}` as Block) : m[4] !== undefined ? 'checks' : m[5] ? 'bullets' : m[6] ? 'numbers' : m[7] ? 'quote' : 'text'; }
export function setBlock(view: EditorView, kind: Block) {
  const s = view.state; if (s.readOnly) return true; const changes: ChangeSpec[] = []; const lines: { from: number; text: string }[] = []; const seen = new Set<number>();
  for (const r of s.selection.ranges) for (let p = r.from; p <= r.to;) { const l = s.doc.lineAt(p); if (!seen.has(l.from) && (l.text.trim() || r.empty)) { seen.add(l.from); lines.push(l); } p = l.to + 1; }
  if (!lines.length) lines.push(s.doc.lineAt(s.selection.main.from)); const same = lines.every((l) => blockAt(s, l.from) === kind); let n = 1;
  for (const l of lines) { const m = LEAD.exec(l.text)!; const pre = { text: '', h1: '# ', h2: '## ', h3: '### ', bullets: '- ', numbers: `${n++}. `, checks: '- [ ] ', quote: '> ' }[same ? 'text' : kind]; const keep = kind.startsWith('h') || kind === 'text' || kind === 'quote' ? '' : m[1]; changes.push({ from: l.from, to: l.from + m[0].length, insert: keep + pre }); }
  view.dispatch({ changes, selection: undefined, userEvent: 'input.format', scrollIntoView: true });
  if (s.selection.main.empty) { const l = view.state.doc.lineAt(view.state.selection.main.head); const m = LEAD.exec(l.text)!; if (view.state.selection.main.head < l.from + m[0].length) view.dispatch({ selection: { anchor: l.from + m[0].length } }); }
  view.focus(); return true;
}
/** Puts a block of its own at the cursor. `|` in the text is where the cursor goes. */
export function insertBlock(view: EditorView, text: string, from = view.state.selection.main.from, to = view.state.selection.main.to) {
  const s = view.state; const l = s.doc.lineAt(from); const before = s.sliceDoc(l.from, from).trim() ? '\n\n' : l.number > 1 && s.doc.line(l.number - 1).text.trim() && !/^\s*[-*+\d>#]/.test(text) ? '\n' : ''; const rest = s.sliceDoc(to, s.doc.lineAt(to).to).trim(); const after = rest ? '\n\n' : '\n';
  const at = text.indexOf('\u0001'); const body = text.replace('\u0001', ''); view.dispatch({ changes: { from, to, insert: before + body + (s.sliceDoc(to, to + 1) === '\n' && !rest ? '' : after) }, selection: { anchor: from + before.length + (at < 0 ? body.length : at) }, userEvent: 'input.insert', scrollIntoView: true }); view.focus();
}
export function insertText(view: EditorView, text: string) { const at = text.indexOf('\u0001'); const body = text.replace('\u0001', ''); const { from, to } = view.state.selection.main; view.dispatch({ changes: { from, to, insert: body }, selection: { anchor: from + (at < 0 ? body.length : at) }, userEvent: 'input.insert', scrollIntoView: true }); view.focus(); }
export const makeTable = (rows: number, cols: number) => `| ${Array.from({ length: cols }, (_, i) => (i ? `Column ${i + 1}` : '\u0001Column 1')).join(' | ')} |\n|${' --- |'.repeat(cols)}\n${Array.from({ length: rows }, () => `|${'  |'.repeat(cols)}`).join('\n')}`;
export function addWebLink(view: EditorView, url: string, text: string) { const { from, to } = view.state.selection.main; const t = text || view.state.sliceDoc(from, to) || url.replace(/^https?:\/\//, ''); const u = /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`; insertText(view, `[${t.replace(/[[\]]/g, '')}](${u.replace(/[()\s]/g, encodeURIComponent)})`); void to; }
const inList = (s: EditorState) => s.selection.ranges.every((r) => /^\s*([-*+]|\d+[.)])\s/.test(s.doc.lineAt(r.from).text));
/** Moves the lines of the selection up or down is part of the default keys (Alt+Up, Alt+Down). */
export const noteKeys: KeyBinding[] = [
  { key: 'Mod-b', run: (v) => toggleInline(v, 'bold') }, { key: 'Mod-i', run: (v) => toggleInline(v, 'italic') }, { key: 'Mod-Shift-x', run: (v) => toggleInline(v, 'strike') }, { key: 'Mod-Shift-h', run: (v) => toggleInline(v, 'mark') }, { key: 'Mod-Shift-c', run: (v) => toggleInline(v, 'code') },
  { key: 'Mod-Alt-0', run: (v) => setBlock(v, 'text') }, { key: 'Mod-Alt-1', run: (v) => setBlock(v, 'h1') }, { key: 'Mod-Alt-2', run: (v) => setBlock(v, 'h2') }, { key: 'Mod-Alt-3', run: (v) => setBlock(v, 'h3') }, { key: 'Mod-Shift-8', run: (v) => setBlock(v, 'bullets') }, { key: 'Mod-Shift-7', run: (v) => setBlock(v, 'numbers') }, { key: 'Mod-Shift-9', run: (v) => setBlock(v, 'checks') },
  { key: 'Tab', run: (v) => (inList(v.state) ? indentMore(v) : false), shift: (v) => (inList(v.state) ? indentLess(v) : false) },
];

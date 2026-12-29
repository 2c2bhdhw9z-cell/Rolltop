// Completion: [[ for notes and headings, # for tags, / at the start of a line for blocks.
import { autocompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import type { EditorView } from '@codemirror/view';
import { formatDate, formatTime, dayKey } from '@rt/sdk';
import { book, nameOf, type Note } from './book';
import { shortest } from '../../../server/notes-text.js';
import { enterTable } from './tables';
import { insertBlock, makeTable, setBlock } from './commands';

const fits = (text: string, q: string) => { const t = text.toLowerCase(); return !q ? 1 : t === q ? 5 : t.startsWith(q) ? 4 : new RegExp(`[^\\p{L}\\p{N}]${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(t) ? 3 : t.includes(q) ? 2 : q.split(/\s+/).every((w) => t.includes(w)) ? 1 : 0; };
export interface CompleteHost { here(): Note | null; recent(): string[]; template(insertAt: { from: number; to: number }): void; picture(): void }
const take = (text: string) => (view: EditorView, _: Completion, from: number, to: number) => { const after = view.state.sliceDoc(to, to + 2); const end = to + (after === ']]' ? 2 : after[0] === ']' ? 1 : 0); view.dispatch({ changes: { from, to: end, insert: `${text}]]` }, selection: { anchor: from + text.length + 2 }, userEvent: 'input.complete' }); };
export function noteCompletion(host: CompleteHost) {
  const wiki = (cx: CompletionContext): CompletionResult | null => {
    const m = cx.matchBefore(/\[\[[^[\]\n|]*$/); if (!m) return null; const typed = m.text.slice(2); const from = m.from + 2; const s = book(); const here = host.here(); const h = typed.indexOf('#');
    if (h >= 0) { const n = h === 0 ? here : s.resolve(typed.slice(0, h), here?.path); if (!n) return null; const q = typed.slice(h + 1).trim().toLowerCase(); return { from: from + h + 1, filter: false, options: n.heads.filter((x) => fits(x.text, q)).map((x) => ({ label: x.text, detail: `Heading ${x.level}`, apply: take(x.text.replace(/[[\]|#]/g, '')) })) }; }
    const q = typed.trim().toLowerCase(); const rec = host.recent(); const rank = (n: Note) => { const i = rec.indexOf(n.id); return i < 0 ? 0 : 1 - i / 100; };
    const list = s.notes.filter((n) => n.id !== here?.id).map((n) => ({ n, f: Math.max(fits(n.title, q), fits(nameOf(n), q) && 1) })).filter((x) => x.f).sort((a, b) => b.f - a.f || rank(b.n) - rank(a.n) || b.n.node.modifiedAt - a.n.node.modifiedAt).slice(0, 40);
    const options: Completion[] = list.map(({ n }) => ({ label: n.title, detail: n.folder || undefined, apply: take(shortest(n, s.resolve, here?.path || '')) }));
    for (const l of s.lost) if (fits(l.name, q) && options.length < 50) options.push({ label: l.name, detail: 'not made yet', apply: take(l.name) });
    if (q && !options.some((o) => o.label.toLowerCase() === q)) options.push({ label: typed.trim(), detail: 'new note', apply: take(typed.trim()) });
    return { from, filter: false, options };
  };
  const tag = (cx: CompletionContext): CompletionResult | null => { const m = cx.matchBefore(/(?:^|[\s(,;:>])#[\p{L}\p{N}_/-]+$/u); if (!m) return null; const at = m.text.indexOf('#'); const q = m.text.slice(at + 1).toLowerCase(); const options = book().tags.filter((t) => t.tag.toLowerCase() !== q && fits(t.tag, q)).map((t) => ({ label: t.tag, detail: String(t.count), apply: `${t.tag} ` })); return options.length ? { from: m.from + at + 1, filter: false, options } : null; };
  const block = (label: string, detail: string, run: (v: EditorView) => void): Completion => ({ label, detail, apply: (v, _c, from, to) => { v.dispatch({ changes: { from, to } }); run(v); } });
  const blocks: Completion[] = [
    block('Heading 1', '# ', (v) => setBlock(v, 'h1')), block('Heading 2', '## ', (v) => setBlock(v, 'h2')), block('Heading 3', '### ', (v) => setBlock(v, 'h3')), block('List', '- ', (v) => setBlock(v, 'bullets')), block('Numbered list', '1. ', (v) => setBlock(v, 'numbers')), block('Checklist', '- [ ] ', (v) => setBlock(v, 'checks')), block('Quote', '> ', (v) => setBlock(v, 'quote')),
    block('Table', '3 columns', (v) => { const at = v.state.selection.main.from; insertBlock(v, `${makeTable(2, 3)}\n`); requestAnimationFrame(() => enterTable(v, at)); }), block('Code', '```', (v) => insertBlock(v, '```\u0001\n\n```')), block('Dividing line', '---', (v) => insertBlock(v, '---\n')), block('Picture', 'from the cabinet', () => host.picture()), block('Template', 'choose one', (v) => { const p = v.state.selection.main.head; host.template({ from: p, to: p }); }),
    block('Date', 'today', (v) => put(v, formatDate(new Date()))), block('Time', 'now', (v) => put(v, formatTime(new Date()))), block('Link to today', 'day note', (v) => put(v, `[[${dayKey()}]]`)),
  ];
  const slash = (cx: CompletionContext): CompletionResult | null => { const m = cx.matchBefore(/^\s*\/[\p{L}\p{N} ]{0,20}$/u); if (!m) return null; const at = m.text.indexOf('/'); const q = m.text.slice(at + 1).toLowerCase().trim(); const options = blocks.filter((b) => fits(b.label, q)); return options.length ? { from: m.from + at, filter: false, options } : null; };
  return autocompletion({ override: [wiki, tag, slash], icons: false, activateOnTypingDelay: 60, interactionDelay: 30, maxRenderedOptions: 60 });
}
const put = (v: EditorView, t: string) => { const { from, to } = v.state.selection.main; v.dispatch({ changes: { from, to, insert: t }, selection: { anchor: from + t.length }, userEvent: 'input.insert' }); };

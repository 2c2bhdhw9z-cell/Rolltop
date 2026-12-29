// Tables you type into. In the file they stay plain Markdown; on the page every cell is a field.
import { redo, undo } from '@codemirror/commands';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { EditorState, StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, keymap, type DecorationSet } from '@codemirror/view';
import { openMenu } from '@rt/kit';
import { render } from './render';

interface Model { head: string[]; align: string[]; rows: string[][] }
const split = (line: string) => { const out: string[] = []; let c = ''; const s = line.trim().replace(/^\|/, ''); for (let i = 0; i < s.length; i++) { if (s[i] === '\\' && s[i + 1] === '|') { c += '|'; i++; } else if (s[i] === '|') { out.push(c.trim()); c = ''; } else c += s[i]; } if (c.trim() || !/\|\s*$/.test(s)) out.push(c.trim()); return out; };
export function parseTable(text: string): Model { const l = text.split('\n').filter((x) => x.trim()); const head = split(l[0] || ''); const align = split(l[1] || '').map((a) => (/^:-+:$/.test(a) ? 'center' : /-:$/.test(a) ? 'right' : '')); const w = Math.max(1, head.length); const fit = (r: string[]) => Array.from({ length: w }, (_, i) => r[i] || ''); return { head: fit(head), align: fit(align), rows: l.slice(2).map((x) => fit(split(x))) }; }
const wide = (s: string) => [...s].length;
export function printTable(m: Model) { const safe = (s: string) => s.replace(/\n/g, ' ').replace(/\|/g, '\\|'); const all = [m.head, ...m.rows].map((r) => r.map(safe)); const w = m.head.map((_, i) => Math.min(40, Math.max(3, ...all.map((r) => wide(r[i])))));
  const row = (r: string[]) => `| ${r.map((c, i) => c + ' '.repeat(Math.max(0, w[i] - wide(c)))).join(' | ')} |`; return [row(all[0]), `| ${m.align.map((a, i) => (a === 'center' ? `:${'-'.repeat(w[i] - 2)}:` : a === 'right' ? `${'-'.repeat(w[i] - 1)}:` : '-'.repeat(w[i]))).join(' | ')} |`, ...all.slice(1).map(row)].join('\n'); }
const asText = StateEffect.define<number>();
const cellHtml = (s: string) => render(s.replace(/^([#>\-+*]|\d+[.)])(?=\s)/, '\\$1')).trim().replace(/^<p>([\s\S]*)<\/p>$/, '$1');

class TableWidget extends WidgetType {
  constructor(readonly text: string) { super(); }
  eq(o: TableWidget) { return o.text === this.text; }
  get estimatedHeight() { return this.text.split('\n').length * 34; }
  ignoreEvent() { return true; }
  toDOM(view: EditorView) {
    const box = document.createElement('div'); box.className = 'cm-table'; box.contentEditable = 'false'; const scroll = document.createElement('div'); scroll.className = 'cm-table-scroll'; const table = document.createElement('table'); scroll.append(table);
    const add = (cls: string, label: string, run: () => void) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.setAttribute('aria-label', label); b.title = label; b.textContent = '+'; b.onmousedown = (e) => e.preventDefault(); b.onclick = run; return b; };
    box.append(scroll, add('cm-table-col', 'Add a column', () => { const m = this.model(view, box); this.change(view, box, wideModel(m, m.head.length), [0, m.head.length]); }), add('cm-table-row', 'Add a row', () => { const m = this.model(view, box); m.rows.push(m.head.map(() => '')); this.change(view, box, m, [m.rows.length, 0]); }));
    this.draw(view, box); return box;
  }
  updateDOM(box: HTMLElement, view: EditorView) { this.draw(view, box); return true; }
  range(view: EditorView, box: HTMLElement) { const from = view.posAtDOM(box); let to = from; view.state.field(field).set.between(from, from, (a, b) => { if (a === from) to = b; }); return { from, to }; }
  model(view: EditorView, box: HTMLElement) { const { from, to } = this.range(view, box); return parseTable(view.state.sliceDoc(from, to)); }
  change(view: EditorView, box: HTMLElement, m: Model, focus?: [number, number], event = 'input.table') { const { from, to } = this.range(view, box); const text = printTable(m); if (text !== view.state.sliceDoc(from, to)) view.dispatch({ changes: { from, to, insert: text }, userEvent: event }); if (focus) focusCell(box, focus[0], focus[1]); }
  draw(view: EditorView, box: HTMLElement) {
    const m = parseTable(this.text); const table = box.querySelector('table')!; const rows = [m.head, ...m.rows];
    while (table.rows.length > rows.length) table.deleteRow(-1);
    rows.forEach((r, y) => {
      const tr = table.rows[y] || table.insertRow(); while (tr.cells.length > r.length) tr.deleteCell(-1);
      r.forEach((text, x) => {
        let td = tr.cells[x] as HTMLTableCellElement | undefined;
        if (!td) { td = document.createElement(y ? 'td' : 'th'); tr.append(td); this.wire(view, box, td); }
        td.style.textAlign = m.align[x]; td.setAttribute('aria-label', y ? `${m.head[x] || `Column ${x + 1}`}, row ${y}` : `Heading of column ${x + 1}`);
        if (td.dataset.text !== text || !td.dataset.drawn) { td.dataset.text = text; td.dataset.drawn = '1'; if (document.activeElement !== td) td.innerHTML = cellHtml(text); else if (clean(td) !== text) td.textContent = text; }
      });
    });
  }
  wire(view: EditorView, box: HTMLElement, td: HTMLTableCellElement) {
    td.contentEditable = 'plaintext-only'; if (td.contentEditable !== 'plaintext-only') td.contentEditable = 'true'; td.spellcheck = true; const at = (): [number, number] => [(td.parentElement as HTMLTableRowElement).rowIndex, td.cellIndex];
    const put = (m: Model, text: string) => { const [y, x] = at(); if (y) m.rows[y - 1][x] = text; else m.head[x] = text; return m; };
    td.onfocus = () => { if (td.innerHTML !== td.dataset.text) { const all = getSelection()?.toString(); td.textContent = td.dataset.text || ''; if (!all) end(td); } };
    td.onblur = () => { td.innerHTML = cellHtml(td.dataset.text || ''); };
    td.oninput = () => { const text = clean(td); td.dataset.text = text; this.change(view, box, put(this.model(view, box), text), undefined, 'input.type.table'); };
    td.onkeydown = (e) => {
      const [y, x] = at(); const m = this.model(view, box); const mod = e.ctrlKey || e.metaKey; const go = (yy: number, xx: number) => { e.preventDefault(); focusCell(box, yy, xx); };
      if (mod && /^[zy]$/i.test(e.key)) { e.preventDefault(); e.stopPropagation(); (e.key.toLowerCase() === 'y' || e.shiftKey ? redo : undo)(view); if (document.activeElement === td) td.textContent = td.dataset.text || ''; end(td); }
      else if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); getSelection()?.selectAllChildren(td); } // the browser would take the whole note
      else if (mod && /^[bi]$/i.test(e.key) && !e.shiftKey) { e.preventDefault(); const t = e.key.toLowerCase() === 'b' ? '**' : '*'; const sel = getSelection()?.toString() || ''; document.execCommand('insertText', false, sel.startsWith(t) && sel.endsWith(t) && sel.length > t.length * 2 ? sel.slice(t.length, -t.length) : `${t}${sel}${t}`); }
      else if (e.key === 'Tab') { if (e.shiftKey) { if (x) go(y, x - 1); else if (y) go(y - 1, m.head.length - 1); } else if (x < m.head.length - 1) go(y, x + 1); else if (y < m.rows.length) go(y + 1, 0); else { e.preventDefault(); m.rows.push(m.head.map(() => '')); this.change(view, box, m, [y + 1, 0]); } }
      else if (e.key === 'Enter' && !e.isComposing) { if (y < m.rows.length) go(y + 1, x); else { e.preventDefault(); m.rows.push(m.head.map(() => '')); this.change(view, box, m, [y + 1, x]); } }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); leave(view, this.range(view, box), 1); }
      else if (e.key === 'ArrowDown') { if (y < m.rows.length) go(y + 1, x); else { e.preventDefault(); leave(view, this.range(view, box), 1); } } else if (e.key === 'ArrowUp') { if (y) go(y - 1, x); else { e.preventDefault(); leave(view, this.range(view, box), -1); } }
    };
    td.oncontextmenu = (e) => {
      e.preventDefault(); e.stopPropagation(); const [y, x] = at(); const m = this.model(view, box); const act = (f: () => [number, number] | undefined) => () => { const to = f(); this.change(view, box, m, to); };
      const col = (f: (r: string[]) => void) => { f(m.head); f(m.align); m.rows.forEach(f); };
      openMenu(e as any, [
        { label: 'Row above', icon: 'row-add', disabled: !y, run: act(() => { m.rows.splice(y - 1, 0, m.head.map(() => '')); return [y, x]; }) }, { label: 'Row below', icon: 'row-add', run: act(() => { m.rows.splice(y, 0, m.head.map(() => '')); return [y + 1, x]; }) },
        { label: 'Column before', icon: 'column-add', run: act(() => { col((r) => r.splice(x, 0, '')); return [y, x]; }) }, { label: 'Column after', icon: 'column-add', run: act(() => { col((r) => r.splice(x + 1, 0, '')); return [y, x + 1]; }) }, '-',
        { label: 'Align', icon: 'align-left', items: [['Left', ''], ['Centre', 'center'], ['Right', 'right']].map(([label, a]) => ({ label, checked: m.align[x] === a, run: act(() => { m.align[x] = a; return undefined; }) })) },
        { label: 'Sort by this column', icon: 'sort', disabled: m.rows.length < 2, run: act(() => { const s = [...m.rows].sort((a, b) => a[x].localeCompare(b[x], undefined, { numeric: true })); m.rows = s.every((r, i) => r === m.rows[i]) ? s.reverse() : s; return undefined; }) }, '-',
        { label: 'Delete row', icon: 'trash', disabled: !y, run: act(() => { m.rows.splice(y - 1, 1); return undefined; }) }, { label: 'Delete column', icon: 'trash', disabled: m.head.length < 2, run: act(() => { col((r) => r.splice(x, 1)); return undefined; }) },
        { label: 'Show as text', icon: 'text', run: () => { const r = this.range(view, box); view.dispatch({ selection: { anchor: r.from }, effects: asText.of(r.from) }); view.focus(); } },
        { label: 'Delete table', icon: 'trash', danger: true, run: () => { const r = this.range(view, box); view.dispatch({ changes: { from: r.from, to: Math.min(view.state.doc.length, r.to + 1) }, userEvent: 'delete' }); view.focus(); } },
      ]);
    };
  }
}
const clean = (td: HTMLElement) => (td.textContent || '').replace(/[\u00a0\n]/g, ' ').trim();
const end = (n: HTMLElement) => { const s = getSelection(); if (s) { s.selectAllChildren(n); s.collapseToEnd(); } };
const wideModel = (m: Model, at: number) => { m.head.splice(at, 0, ''); m.align.splice(at, 0, ''); m.rows.forEach((r) => r.splice(at, 0, '')); return m; };
function focusCell(box: HTMLElement, y: number, x: number) { const td = box.querySelector('table')?.rows[y]?.cells[x] as HTMLElement | undefined; if (td) { td.focus(); end(td); td.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } }
function leave(view: EditorView, r: { from: number; to: number }, dir: 1 | -1) { if (dir > 0) { const have = /^\n{0,2}/.exec(view.state.sliceDoc(r.to, r.to + 2))![0].length; view.dispatch({ changes: { from: r.to, insert: '\n'.repeat(2 - have) }, selection: { anchor: r.to + 2 }, scrollIntoView: true }); } else if (r.from > 0) view.dispatch({ selection: { anchor: r.from - 1 }, scrollIntoView: true }); view.focus(); }

interface Found { set: DecorationSet; raw: number | null }
function find(state: EditorState, raw: number | null): Found {
  const list: any[] = []; const tree = ensureSyntaxTree(state, state.doc.length, 40) || syntaxTree(state); let keep: number | null = null; const sel = state.selection.main;
  for (let n = tree.topNode.firstChild; n; n = n.nextSibling) if (n.name === 'Table') { const from = state.doc.lineAt(n.from).from; const to = state.doc.lineAt(n.to).to; if (raw !== null && raw >= from && raw <= to && sel.head >= from && sel.head <= to) { keep = raw; continue; } if (state.doc.lineAt(n.from).number + 1 > state.doc.lineAt(n.to).number) continue; list.push(Decoration.replace({ widget: new TableWidget(state.sliceDoc(from, to)), block: true }).range(from, to)); }
  return { set: Decoration.set(list), raw: keep };
}
const field = StateField.define<Found>({
  create: (s) => find(s, null),
  update(v, tr) { let raw = v.raw === null ? null : tr.changes.mapPos(v.raw); let set = false; for (const e of tr.effects) if (e.is(asText)) { raw = e.value; set = true; } return tr.docChanged || set || (raw !== null && tr.selection) || syntaxTree(tr.startState) !== syntaxTree(tr.state) ? find(tr.state, raw) : v; },
  provide: (f) => [EditorView.decorations.from(f, (v) => v.set), EditorView.atomicRanges.of((view) => view.state.field(f).set)],
});
const into = (dir: 1 | -1) => (view: EditorView) => { const s = view.state; const l = s.doc.lineAt(s.selection.main.head); if (!s.selection.main.empty) return false; const at = dir > 0 ? l.to + 1 : l.from - 1; if (at < 0 || at > s.doc.length) return false; let hit = false; s.field(field).set.between(at, at, () => { hit = true; }); if (!hit) return false; const start = s.doc.lineAt(at).from; for (const box of view.contentDOM.querySelectorAll<HTMLElement>('.cm-table')) { const p = view.posAtDOM(box); if (dir > 0 ? p === start : p < l.from && p <= at && !(s.sliceDoc(p, at).includes('\n\n'))) { if (dir > 0 || box.nextElementSibling?.contains(view.domAtPos(l.from).node) || true) { focusCell(box, dir > 0 ? 0 : box.querySelector('table')!.rows.length - 1, 0); return true; } } } return false; };
/** Opens the first field of the table at `pos`, after one was put in. */
export const enterTable = (view: EditorView, pos: number) => { for (const box of view.contentDOM.querySelectorAll<HTMLElement>('.cm-table')) if (view.posAtDOM(box) >= pos - 2) { focusCell(box, 0, 0); const s = getSelection(); const td = document.activeElement; if (s && td) s.selectAllChildren(td); return; } };
export const tables: Extension = [field, keymap.of([{ key: 'ArrowDown', run: into(1) }, { key: 'ArrowUp', run: into(-1) }])];

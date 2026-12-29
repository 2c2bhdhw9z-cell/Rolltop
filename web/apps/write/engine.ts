// The editor: keys, rules while typing, commands, finding, pasting and the parts that draw themselves.
import { EditorState, NodeSelection, Plugin, PluginKey, TextSelection, type Command, type Transaction } from 'prosemirror-state';
import { Decoration, DecorationSet, type EditorView, type NodeView } from 'prosemirror-view';
import { DOMParser, DOMSerializer, Fragment, Slice, type MarkType, type Node as PMNode, type NodeType } from 'prosemirror-model';
import { baseKeymap, chainCommands, createParagraphNear, deleteSelection, exitCode, joinBackward, lift, liftEmptyBlock, newlineInCode, selectNodeBackward, splitBlockAs, toggleMark, wrapIn } from 'prosemirror-commands';
import { keymap } from 'prosemirror-keymap';
import { closeHistory, history, redo, undo } from 'prosemirror-history';
import { InputRule, inputRules, textblockTypeInputRule, undoInputRule, wrappingInputRule } from 'prosemirror-inputrules';
import { liftListItem, sinkListItem, splitListItem, wrapRangeInList } from 'prosemirror-schema-list';
import { CellSelection, TableMap, addRowAfter, columnResizing, goToNextCell, isInTable, tableEditing } from 'prosemirror-tables';
import { dropCursor } from 'prosemirror-dropcursor';
import { gapCursor } from 'prosemirror-gapcursor';
import { files, os, type FileNode } from '@rt/sdk';
import { INKS, M, MARKERS, N, fontCss, outlineOf, pictureUrl, safeHref, schema } from './schema';

/* ---- what is under the cursor ---- */
export function around(state: EditorState, type: NodeType | NodeType[]) {
  const all = Array.isArray(type) ? type : [type]; const { $from } = state.selection;
  if (state.selection instanceof NodeSelection && all.includes(state.selection.node.type)) return { node: state.selection.node, pos: state.selection.from, depth: $from.depth + 1 };
  for (let d = $from.depth; d > 0; d--) if (all.includes($from.node(d).type)) return { node: $from.node(d), pos: $from.before(d), depth: d }; return null;
}
const LISTS = [N.bullet_list, N.ordered_list, N.task_list]; const ITEMS = [N.list_item, N.task_item];
export function styleOf(state: EditorState): string {
  const p = state.selection.$from.parent; if (p.type === N.heading) return `h${p.attrs.level}`; if (p.type === N.code_block) return 'code';
  if (p.type === N.paragraph && p.attrs.style !== 'body') return p.attrs.style; return around(state, N.blockquote) ? 'quote' : 'body';
}
export function markAt(state: EditorState, type: MarkType) {
  const { from, to, empty, $from } = state.selection; if (empty) return type.isInSet(state.storedMarks || $from.marks()) || null;
  let m: any = null; state.doc.nodesBetween(from, to, (n) => { if (!m && n.isText) m = type.isInSet(n.marks) || null; return !m; }); return m;
}
export function markRange(state: EditorState, type: MarkType, at = state.selection.$from) {
  const p = at.parent; const near = p.childAfter(at.parentOffset); const pick = near.node && type.isInSet(near.node.marks) ? near : p.childBefore(at.parentOffset); const mark = pick.node && type.isInSet(pick.node.marks); if (!mark) return null;
  let i = pick.index, from = at.start() + pick.offset, j = i + 1, to = from + pick.node!.nodeSize;
  while (i > 0 && mark.isInSet(p.child(i - 1).marks)) from -= p.child(--i).nodeSize; while (j < p.childCount && mark.isInSet(p.child(j).marks)) to += p.child(j++).nodeSize; return { from, to, mark };
}

/* ---- commands ---- */
const outOfList = (state: EditorState): EditorState => { let s = state; for (let i = 0; i < 12; i++) { const it = around(s, ITEMS); if (!it) break; let next: EditorState | null = null; liftListItem(it.node.type)(s, (tr) => { next = s.apply(tr); }); if (!next) break; s = next; } return s; };
/** Runs changes that build on each other as one step for undo. */
const replay = (state: EditorState, end: EditorState, from: Transaction[]) => { const tr = state.tr; for (const t of from) t.steps.forEach((s) => tr.step(s)); tr.setSelection(TextSelection.between(tr.doc.resolve(Math.min(end.selection.anchor, tr.doc.content.size)), tr.doc.resolve(Math.min(end.selection.head, tr.doc.content.size)))); return tr; };
export const setStyle = (id: string): Command => (state, dispatch) => {
  let s = state; const steps: Transaction[] = []; const go = (c: Command) => { let done = false; c(s, (tr) => { steps.push(tr); s = s.apply(tr); done = true; }); return done; };
  if (id !== 'body' && id !== 'small') for (let i = 0; i < 12; i++) { const it = around(s, ITEMS); if (!it || !go(liftListItem(it.node.type))) break; }
  if (id !== 'quote') for (let i = 0; i < 6 && around(s, N.blockquote); i++) if (!go(lift)) break;
  const { from, to } = s.selection; const keep = (n: PMNode) => ({ align: n.attrs.align ?? null, indent: n.attrs.indent ?? 0, line: n.attrs.line ?? null });
  go((st, d) => { const tr = st.tr; if (id === 'code') tr.setBlockType(from, to, N.code_block); else if (/^h\d$/.test(id)) tr.setBlockType(from, to, N.heading, (n: PMNode) => ({ ...keep(n), level: Number(id[1]) })); else tr.setBlockType(from, to, N.paragraph, (n: PMNode) => ({ ...keep(n), style: id === 'quote' ? 'body' : id })); if (tr.docChanged) d?.(tr); return true; });
  if (id === 'quote' && !around(s, N.blockquote)) go(wrapIn(N.blockquote));
  if (!steps.length) return false; dispatch?.(replay(state, s, steps).scrollIntoView()); return true;
};
export const toggleList = (type: NodeType): Command => (state, dispatch) => {
  const inside = around(state, LISTS); const item = type === N.task_list ? N.task_item : N.list_item;
  if (inside && inside.node.type === type) return liftListItem(item)(state, dispatch);
  if (inside) { // the same items in another kind of list
    const kids: PMNode[] = []; inside.node.forEach((c) => kids.push(item.create(null, c.content))); const { anchor, head } = state.selection;
    const tr = state.tr.replaceWith(inside.pos, inside.pos + inside.node.nodeSize, type.create(null, kids)); tr.setSelection(TextSelection.create(tr.doc, anchor, head)); dispatch?.(tr); return true;
  }
  const { from, to } = state.selection; const tr = state.tr.setBlockType(from, to, N.paragraph, (n: PMNode) => ({ align: n.attrs.align, line: n.attrs.line })); const range = tr.doc.resolve(from).blockRange(tr.doc.resolve(to));
  if (!range || !wrapRangeInList(tr, range, type)) return false; dispatch?.(tr.scrollIntoView()); return true;
};
/** Sets an attribute on every paragraph and heading in the selection. */
export const setBlocks = (key: 'align' | 'indent' | 'line', value: any | ((old: any) => any)): Command => (state, dispatch) => {
  const tr = state.tr; const seen = new Set<number>();
  state.selection.ranges.forEach((r) => state.doc.nodesBetween(r.$from.pos, r.$to.pos, (n, pos) => { if (n.type.spec.attrs && key in n.type.spec.attrs && !seen.has(pos)) { seen.add(pos); const v = typeof value === 'function' ? value(n.attrs[key]) : value; if (v !== n.attrs[key]) tr.setNodeAttribute(pos, key, n.type === N.figure ? v ?? 'left' : v); } }));
  if (!tr.docChanged) return false; dispatch?.(tr); return true;
};
export const setMark = (type: MarkType, attrs: Record<string, any> | null): Command => (state, dispatch) => {
  const { empty, ranges } = state.selection; const tr = state.tr;
  if (empty) { tr.removeStoredMark(type); if (attrs) tr.addStoredMark(type.create(attrs)); } else for (const r of ranges) { tr.removeMark(r.$from.pos, r.$to.pos, type); if (attrs) tr.addMark(r.$from.pos, r.$to.pos, type.create(attrs)); }
  dispatch?.(tr); return true;
};
export const clearLook: Command = (state, dispatch) => { const tr = state.tr; const keep = [M.link, M.comment]; for (const r of state.selection.ranges) for (const t of Object.values(M)) if (!keep.includes(t)) tr.removeMark(r.$from.pos, r.$to.pos, t); tr.setStoredMarks([]); dispatch?.(tr); return true; };
export const insertBlock = (node: PMNode, inside = false): Command => (state, dispatch) => {
  const { $from } = state.selection; const tr = state.tr; const p = $from.parent; let pos: number;
  if (p.type === N.paragraph && !p.content.size && $from.depth >= 1 && $from.node(-1).canReplaceWith($from.index(-1), $from.index(-1) + 1, node.type)) { pos = $from.before(); tr.replaceWith(pos, $from.after(), node); }
  else { pos = $from.depth ? $from.after(1) : state.selection.to; for (let d = $from.depth; d >= 1; d--) if ($from.node(d - 1).canReplaceWith($from.indexAfter(d - 1), $from.indexAfter(d - 1), node.type)) { pos = $from.after(d); break; } tr.insert(pos, node); }
  const after = pos + node.nodeSize; const $a = tr.doc.resolve(after); if (!$a.nodeAfter || (!$a.nodeAfter.isTextblock && !inside)) tr.insert(after, N.paragraph.create());
  tr.setSelection(inside ? TextSelection.near(tr.doc.resolve(pos + 1), 1) : TextSelection.near(tr.doc.resolve(after), 1)); dispatch?.(tr.scrollIntoView()); return true;
};
export const newTable = (rows: number, cols: number) => N.table.create(null, Array.from({ length: rows }, (_, r) => N.table_row.create(null, Array.from({ length: cols }, () => (r ? N.table_cell : N.table_header).createAndFill()!))));
export const insertFootnote: Command = (state, dispatch) => { const { $to } = state.selection; if (!$to.parent.inlineContent || !$to.parent.canReplaceWith($to.index(), $to.index(), N.footnote)) return false; const tr = state.tr.insert($to.pos, N.footnote.create()); tr.setSelection(NodeSelection.create(tr.doc, $to.pos)); dispatch?.(tr.scrollIntoView()); return true; };
const toggleDone: Command = (state, dispatch) => { const it = around(state, N.task_item); if (!it) return false; dispatch?.(state.tr.setNodeAttribute(it.pos, 'done', !it.node.attrs.done)); return true; };
const splitPlain = splitBlockAs((node, atEnd) => (atEnd && (node.type === N.heading || (node.type === N.paragraph && node.attrs.style !== 'small')) ? { type: N.paragraph, attrs: { align: node.attrs.align, indent: node.attrs.indent, line: node.attrs.line } } : null));
const leaveCaption: Command = (state, dispatch) => { const f = state.selection.$from; if (f.parent.type !== N.figure) return false; const pos = f.after(); const tr = state.tr; if (!tr.doc.resolve(pos).nodeAfter?.isTextblock) tr.insert(pos, N.paragraph.create()); dispatch?.(tr.setSelection(TextSelection.near(tr.doc.resolve(pos), 1)).scrollIntoView()); return true; };
const belowFigure: Command = (state, dispatch) => { const s = state.selection; if (!(s instanceof NodeSelection) || !s.node.isBlock) return false; const tr = state.tr.insert(s.to, N.paragraph.create()); dispatch?.(tr.setSelection(TextSelection.create(tr.doc, s.to + 1)).scrollIntoView()); return true; };
/** At the start of a block Backspace first takes away what is special about it. */
const backAtStart: Command = (state, dispatch) => {
  const { $from, empty } = state.selection; if (!empty || $from.parentOffset || !$from.parent.isTextblock) return false; const p = $from.parent; const pos = $from.before();
  if (p.type === N.figure) return true;
  if (p.attrs.indent) { dispatch?.(state.tr.setNodeAttribute(pos, 'indent', p.attrs.indent - 1)); return true; }
  const it = around(state, ITEMS); if (it && $from.depth === it.depth + 1 && $from.index(it.depth) === 0) return liftListItem(it.node.type)(state, dispatch);
  if (p.type === N.code_block || (p.type === N.heading && !p.content.size) || (p.type === N.paragraph && p.attrs.style !== 'body' && !p.content.size)) { dispatch?.(state.tr.setBlockType(pos + 1, pos + 1, N.paragraph)); return true; }
  return false;
};
const tab = (back: boolean): Command => (state, dispatch, view) => {
  if (isInTable(state)) { if (goToNextCell(back ? -1 : 1)(state, dispatch)) return true; if (!back && view) { addRowAfter(state, (tr) => view.dispatch(tr)); goToNextCell(1)(view.state, view.dispatch); } return true; }
  const it = around(state, ITEMS); if (it) { (back ? liftListItem : sinkListItem)(it.node.type)(state, dispatch); return true; }
  const { $from, empty } = state.selection; if ($from.parent.type === N.code_block) { if (!back) dispatch?.(state.tr.insertText('  ')); return true; }
  if (back) { setBlocks('indent', (v: number) => Math.max(0, v - 1))(state, dispatch); return true; }
  if (!empty || !$from.parentOffset) { setBlocks('indent', (v: number) => Math.min(8, v + 1))(state, dispatch); return true; }
  dispatch?.(state.tr.insertText('\t').scrollIntoView()); return true;
};
const each = (f: (t: NodeType) => Command) => chainCommands(...ITEMS.map(f));
export interface Hooks { link(): void; comment(): void; find(replace: boolean): void; save(): void; print(): void; footnote(pos: number): void; menu(e: MouseEvent, view: EditorView): void; plain(): boolean }
const keys = (h: Hooks) => {
  const run = (f: () => void): Command => () => { f(); return true; };
  const k: Record<string, Command> = {
    'Mod-b': toggleMark(M.strong), 'Mod-i': toggleMark(M.em), 'Mod-u': toggleMark(M.underline), 'Mod-Shift-x': toggleMark(M.strike), 'Mod-e': toggleMark(M.code), 'Mod-.': toggleMark(M.sup), 'Mod-,': toggleMark(M.sub), 'Mod-\\': clearLook,
    'Mod-z': undo, 'Mod-Shift-z': redo, 'Mod-y': redo, 'Mod-Shift-h': setMark(M.marker, { c: 'yellow' }), 'Mod-Shift-k': run(h.link), 'Mod-Alt-m': run(h.comment), 'Mod-f': run(() => h.find(false)), 'Mod-h': run(() => h.find(true)), 'Mod-s': run(h.save), 'Mod-p': run(h.print),
    'Mod-Alt-0': setStyle('body'), 'Mod-Alt-1': setStyle('h1'), 'Mod-Alt-2': setStyle('h2'), 'Mod-Alt-3': setStyle('h3'), 'Mod-Shift-7': toggleList(N.ordered_list), 'Mod-Shift-8': toggleList(N.bullet_list), 'Mod-Shift-9': toggleList(N.task_list),
    'Mod-Shift-l': () => false, 'Mod-Alt-f': (s, d, v) => { const ok = insertFootnote(s, d); if (ok && v) h.footnote(v.state.selection.from); return ok; },
    'Mod-Enter': chainCommands(exitCode, toggleDone, insertBlock(N.page_break.create())), 'Shift-Enter': chainCommands(newlineInCode, leaveCaption, (s, d) => { if (!s.selection.$from.parent.inlineContent) return false; d?.(s.tr.replaceSelectionWith(N.hard_break.create()).scrollIntoView()); return true; }),
    Enter: chainCommands(leaveCaption, belowFigure, each(splitListItem), newlineInCode, createParagraphNear, liftEmptyBlock, splitPlain), Backspace: chainCommands(undoInputRule, deleteSelection, backAtStart, joinBackward, selectNodeBackward), Tab: tab(false), 'Shift-Tab': tab(true),
  };
  return k;
};

/* ---- rules while typing ---- */
const german = /^de\b/i.test(navigator.language); const quote = german ? ['„', '“', '‚', '‘'] : ['“', '”', '‘', '’'];
const markRule = (re: RegExp, type: MarkType) => new InputRule(re, (state, m, start, end) => { const lead = m[1].length; const text = m[2]; const tr = state.tr; const from = start + lead; tr.replaceWith(from, end, schema.text(text, [...state.doc.resolve(from + 1).marks(), type.create()])); tr.removeStoredMark(type); return tr; }, { inCodeMark: false } as any);
const swap = (re: RegExp, text: string, plain: () => boolean) => new InputRule(re, (state, m, start, end) => (plain() ? null : state.tr.insertText(m[0].replace(m[1] ?? m[0], text), start, end)), { inCodeMark: false } as any);
const rules = (plain: () => boolean) => inputRules({ rules: [
  textblockTypeInputRule(/^(#{1,3})\s$/, N.heading, (m) => ({ level: m[1].length })), textblockTypeInputRule(/^```$/, N.code_block), wrappingInputRule(/^\s*>\s$/, N.blockquote),
  wrappingInputRule(/^\s*[-*]\s$/, N.bullet_list), wrappingInputRule(/^\s*(\d{1,3})[.)]\s$/, N.ordered_list, (m) => ({ order: Number(m[1]) }), (m, n) => n.childCount + n.attrs.order === Number(m[1])),
  new InputRule(/^\s*\[( |x)?\]\s$/, (state, m, start, end) => { const tr = state.tr.delete(start, end); const r = tr.doc.resolve(start).blockRange(); if (!r || around(state, LISTS) || !wrapRangeInList(tr, r, N.task_list)) return null; if (m[1] === 'x') { const p = tr.selection.$from; tr.setNodeAttribute(p.before(p.depth - 1), 'done', true); } return tr; }),
  new InputRule(/^(---|___)$/, (state, _m, start) => { const $s = state.doc.resolve(start); if ($s.depth !== 1) return null; const tr = state.tr.replaceWith($s.before(), $s.after(), [N.divider.create(), N.paragraph.create()]); return tr.setSelection(TextSelection.create(tr.doc, $s.before() + 2)); }),
  markRule(/(^|[^*])\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, M.strong), markRule(/(^|[^\w`])`([^`]+)`$/, M.code), markRule(/(^|[\s(])_([^_\s](?:[^_]*[^_\s])?)_$/, M.em),
  new InputRule(/(?:^|\s)((?:https?:\/\/|www\.)[^\s]+[^\s.,;:!?)])\s$/, (state, m, start, end) => { const href = safeHref(m[1]); const from = start + m[0].indexOf(m[1]); return href && !state.doc.rangeHasMark(from, end, M.link) ? state.tr.addMark(from, from + m[1].length, M.link.create({ href })).insertText(' ', end) : null; }, { inCodeMark: false } as any),
  swap(/(?:^|[\s([{\u2013\u2014„“‚‘])(")$/, quote[0], plain), swap(/(")$/, quote[1], plain), swap(/(?:^|[\s([{\u2013\u2014„“‚‘])(')$/, quote[2], plain), swap(/(')$/, '’', plain), swap(/[^.](\.\.\.)$/, '…', plain), swap(/[^-](--)$/, '–', plain),
] });

/* ---- finding ---- */
export interface Find { q: string; exact: boolean; word: boolean; hits: { from: number; to: number }[]; at: number }
export const findKey = new PluginKey<Find>('find');
function search(doc: PMNode, f: Pick<Find, 'q' | 'exact' | 'word'>) {
  const hits: Find['hits'] = []; if (!f.q) return hits; const re = new RegExp(f.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['’‘]/g, "['’‘]").replace(/["“”„]/g, '["“”„]'), f.exact ? 'gu' : 'giu');
  doc.descendants((n, pos) => { if (!n.isTextblock) return true; const t = n.textBetween(0, n.content.size, '\ufffc', '\ufffc'); for (const m of t.matchAll(re)) { const a = m.index!, b = a + m[0].length; if (f.word && (/[\p{L}\p{N}_]/u.test(t[a - 1] || ' ') || /[\p{L}\p{N}_]/u.test(t[b] || ' '))) continue; hits.push({ from: pos + 1 + a, to: pos + 1 + b }); if (hits.length > 5000) return false; } return false; }); return hits;
}
const finder = new Plugin<Find>({
  key: findKey,
  state: {
    init: () => ({ q: '', exact: false, word: false, hits: [], at: 0 }),
    apply(tr, old) { const set = tr.getMeta(findKey) as Partial<Find> | undefined; if (!set && !tr.docChanged) return old; const f = { ...old, ...set }; if (tr.docChanged || (set && ('q' in set || 'exact' in set || 'word' in set))) { f.hits = search(tr.doc, f); if (set && 'q' in set) { const i = f.hits.findIndex((h) => h.to >= tr.selection.from); f.at = i < 0 ? 0 : i; } } f.at = f.hits.length ? Math.min(f.at, f.hits.length - 1) : 0; return f; },
  },
  props: { decorations(state) { const f = findKey.getState(state)!; return f.hits.length ? DecorationSet.create(state.doc, f.hits.map((h, i) => Decoration.inline(h.from, h.to, { class: i === f.at ? 'wr-hit is-now' : 'wr-hit' }))) : null; } },
});
export function stepFind(view: EditorView, by: number) { const f = findKey.getState(view.state)!; if (!f.hits.length) return; const at = (f.at + by + f.hits.length) % f.hits.length; const h = f.hits[at]; view.dispatch(view.state.tr.setMeta(findKey, { at }).setSelection(TextSelection.create(view.state.doc, h.from, h.to)).scrollIntoView()); }
export function replaceHit(view: EditorView, text: string, all: boolean) {
  const f = findKey.getState(view.state)!; if (!f.hits.length) return 0; const tr = closeHistory(view.state.tr); const list = all ? [...f.hits].reverse() : [f.hits[f.at]];
  for (const h of list) if (text) tr.insertText(text, h.from, h.to); else tr.delete(h.from, h.to);
  if (!all) { const end = list[0].from + text.length; const next = search(tr.doc, f); const i = next.findIndex((h) => h.from >= end); tr.setMeta(findKey, { at: i < 0 ? 0 : i }); const n = next[i < 0 ? 0 : i]; if (n) tr.setSelection(TextSelection.create(tr.doc, n.from, n.to)).scrollIntoView(); }
  view.dispatch(tr); return list.length;
}

/* ---- small helpers that decorate ---- */
export const focusKey = new PluginKey<boolean>('focus');
const helpers = new Plugin<boolean>({
  key: focusKey, state: { init: () => false, apply: (tr, v) => tr.getMeta(focusKey) ?? v },
  props: {
    decorations(state) {
      const out: Decoration[] = []; const { doc, selection } = state; const first = doc.firstChild!;
      if (doc.childCount === 1 && first.isTextblock && !first.childCount) out.push(Decoration.node(0, first.nodeSize, { class: 'is-empty', 'data-hint': first.type === N.heading ? 'Heading' : first.attrs.style === 'title' ? 'Title' : 'Start writing' }));
      if (focusKey.getState(state)) { const i = selection.$from; const pos = i.depth ? i.before(1) : selection.from; const n = doc.nodeAt(pos); if (n?.isBlock) out.push(Decoration.node(pos, pos + n.nodeSize, { class: 'is-here' })); }
      return DecorationSet.create(doc, out);
    },
  },
});

/* ---- pictures ---- */
const readRatio = (url: string) => new Promise<number | null>((ok) => { const i = new Image(); i.onload = () => ok(i.naturalWidth / (i.naturalHeight || 1) || null); i.onerror = () => ok(null); i.src = url; });
export async function keepPicture(blob: Blob, name: string): Promise<FileNode> { await files.ensure('/Documents'); const f = await files.ensure('/Documents/Pictures'); return files.create(f.id, name, blob); }
export async function figureFor(node: FileNode) { return N.figure.create({ file: node.id, alt: node.name.replace(/\.[^.]+$/, ''), ratio: await readRatio(files.url(node.id)), width: 100 }); }
export async function insertPictures(view: EditorView, list: File[], at?: number) {
  for (const f of list) { try { const ext = /\.[a-z0-9]+$/i.exec(f.name)?.[0] || `.${f.type.split('/')[1]?.replace('jpeg', 'jpg').replace('svg+xml', 'svg') || 'png'}`; const plain = !f.name || /^image\.\w+$/.test(f.name); const fig = await figureFor(await keepPicture(f, plain ? `Pasted picture${ext}` : f.name)); if (view.isDestroyed) return; if (at !== undefined) { const p = Math.min(at, view.state.doc.content.size); view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(p)))); at = undefined; } insertBlock(fig)(view.state, view.dispatch); } catch (e) { os.fail(e, 'The picture could not be kept.'); } }
}
/** Pictures that came inside pasted text are put into the cabinet, so that the document stays small. */
async function adoptPictures(view: EditorView) {
  const urls = new Set<string>(); view.state.doc.descendants((n) => { if (n.type === N.figure && /^(data|blob):/.test(n.attrs.src || '')) urls.add(n.attrs.src); return !n.isTextblock; });
  for (const src of urls) { try { const blob = await (await fetch(src)).blob(); const node = await keepPicture(blob, `Pasted picture.${(blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg')}`); if (view.isDestroyed) return; const tr = view.state.tr.setMeta('addToHistory', false); view.state.doc.descendants((n, pos) => { if (n.type === N.figure && n.attrs.src === src) tr.setNodeMarkup(pos, null, { ...n.attrs, src: null, file: node.id }); return !n.isTextblock; }); if (tr.docChanged) view.dispatch(tr); } catch { /* it stays inside the document */ } }
}

/* ---- copying and pasting ---- */
const base = DOMSerializer.fromSchema(schema);
/** For other programs: colours and typefaces are written out. */
export const outward = new DOMSerializer(base.nodes, { ...base.marks,
  colour: (m) => ['span', { 'data-ink': m.attrs.c, style: `color:${INKS.find((i) => i.id === m.attrs.c)?.hex}` }, 0], marker: (m) => ['mark', { 'data-marker': m.attrs.c, style: `background-color:${MARKERS.find((i) => i.id === m.attrs.c)?.hex}` }, 0],
  font: (m) => ['span', { 'data-font': m.attrs.f, style: `font-family:${fontCss(m.attrs.f)}` }, 0], slot: () => ['span', 0] });
export const fromHtml = (html: string) => { const d = new window.DOMParser().parseFromString(html, 'text/html'); d.querySelectorAll('script,style,title,meta,link').forEach((e) => e.remove()); return DOMParser.fromSchema(schema).parse(d.body); };
const mapSlice = (f: Fragment, fn: (n: PMNode) => PMNode): Fragment => { const out: PMNode[] = []; f.forEach((n) => out.push(fn(n.isText ? n : n.copy(mapSlice(n.content, fn))))); return Fragment.from(out); };
const clipboard = new Plugin({
  props: {
    clipboardSerializer: outward,
    transformPastedHTML: (h) => h.replace(/<!--[\s\S]*?-->/g, '').replace(/<\/?o:p>/g, ''),
    transformPasted(slice, view) {
      const here = new Set<string>(); view.state.doc.descendants((n) => { n.marks.forEach((m) => m.type === M.comment && here.add(m.attrs.id)); }); const known = view.state.doc.attrs.notes;
      return new Slice(mapSlice(slice.content, (n) => (n.marks.some((m) => m.type === M.comment) ? n.mark(n.marks.filter((m) => m.type !== M.comment || (known[m.attrs.id] && !here.has(m.attrs.id)))) : n)), slice.openStart, slice.openEnd);
    },
    handlePaste(view, e) {
      const d = e.clipboardData; if (!d) return false; const pics = [...d.files].filter((f) => f.type.startsWith('image/')); const html = d.getData('text/html'); const text = d.getData('text/plain').trim();
      if (pics.length && (!html || (!text && /<img/i.test(html)))) { insertPictures(view, pics); return true; }
      if (!view.state.selection.empty && view.state.selection instanceof TextSelection && /^(https?:\/\/|mailto:)\S+$/.test(text) && view.state.selection.$from.sameParent(view.state.selection.$to)) { const href = safeHref(text); if (href) { setMark(M.link, { href })(view.state, view.dispatch); return true; } }
      if (/src=["']?data:image/i.test(html)) setTimeout(() => adoptPictures(view), 0); return false;
    },
    handleDrop(view, e) { const own = (e as DragEvent).dataTransfer?.getData('application/x-rolltop-files'); if (own) { const at = view.posAtCoords({ left: (e as DragEvent).clientX, top: (e as DragEvent).clientY })?.pos; const list = (JSON.parse(own) as FileNode[]).filter((n) => n.mime?.startsWith('image/')); if (!list.length) return false; e.preventDefault(); (async () => { for (const n of list) { const fig = await figureFor(n); if (at !== undefined) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(Math.min(at, view.state.doc.content.size))))); insertBlock(fig)(view.state, view.dispatch); } })(); return true; }
      const pics = [...((e as DragEvent).dataTransfer?.files ?? [])].filter((f) => f.type.startsWith('image/')); if (!pics.length) return false; e.preventDefault(); insertPictures(view, pics, view.posAtCoords({ left: (e as DragEvent).clientX, top: (e as DragEvent).clientY })?.pos); return true; },
  },
});

/* ---- parts that draw themselves ---- */
const el = (tag: string, cls?: string, text?: string) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
class TaskView implements NodeView {
  dom = el('li', 'wr-task'); contentDOM = el('div'); box = el('button', 'wr-check') as HTMLButtonElement;
  constructor(public node: PMNode, view: EditorView, pos: () => number | undefined) {
    this.box.type = 'button'; this.box.contentEditable = 'false'; this.box.tabIndex = -1; this.box.setAttribute('role', 'checkbox'); this.box.setAttribute('aria-label', 'Done'); this.dom.append(this.box, this.contentDOM); this.show();
    this.box.onmousedown = (e) => e.preventDefault(); this.box.onclick = (e) => { e.preventDefault(); const p = pos(); if (p !== undefined && view.editable) view.dispatch(closeHistory(view.state.tr).setNodeAttribute(p, 'done', !this.node.attrs.done)); };
  }
  show() { this.box.setAttribute('aria-checked', String(this.node.attrs.done)); this.dom.classList.toggle('is-done', this.node.attrs.done); }
  update(n: PMNode) { if (n.type !== N.task_item) return false; this.node = n; this.show(); return true; }
  ignoreMutation(m: any) { return !this.contentDOM.contains(m.target) || m.target === this.contentDOM && m.type === 'attributes'; }
  stopEvent(e: Event) { return this.box.contains(e.target as Node); }
}
class FigureView implements NodeView {
  dom = el('figure', 'wr-figure'); frame = el('div', 'wr-frame'); img = el('img') as HTMLImageElement; contentDOM = el('figcaption');
  constructor(public node: PMNode, public view: EditorView, public pos: () => number | undefined) {
    this.frame.contentEditable = 'false'; this.img.draggable = false; this.frame.append(this.img); this.dom.append(this.frame, this.contentDOM);
    this.img.onerror = () => { this.frame.classList.add('is-lost'); this.frame.dataset.lost = /^https?:/.test(node.attrs.src || '') ? 'This picture is on the web and was not copied along' : 'This picture is not in the cabinet any more'; };
    this.img.onload = () => this.frame.classList.remove('is-lost');
    this.frame.onmousedown = (e) => { const p = pos(); if (p === undefined || (e.target as HTMLElement).closest('.wr-grip')) return; e.preventDefault(); view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, p))); view.focus(); };
    for (const side of ['left', 'right']) { const g = el('span', `wr-grip is-${side}`); g.setAttribute('role', 'slider'); g.setAttribute('aria-label', 'Width of the picture'); g.onpointerdown = (e) => this.drag(e, side === 'left' ? -1 : 1); this.frame.append(g); }
    this.show();
  }
  show() { const a = this.node.attrs; const url = pictureUrl(a as any); if (this.img.getAttribute('src') !== url) this.img.src = url; this.img.alt = a.alt; this.frame.style.width = `${a.width}%`; this.dom.dataset.align = a.align; this.img.style.aspectRatio = a.ratio ? String(a.ratio) : ''; this.dom.classList.toggle('has-text', !!this.node.content.size); }
  drag(e: PointerEvent, dir: number) {
    e.preventDefault(); e.stopPropagation(); const full = this.dom.getBoundingClientRect().width; const from = e.clientX; const was = this.node.attrs.width; const k = this.node.attrs.align === 'center' ? 2 : 1; let w = was;
    const move = (m: PointerEvent) => { w = Math.round(Math.min(100, Math.max(10, was + ((m.clientX - from) * dir * k * 100) / full))); this.frame.style.width = `${w}%`; };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); const p = this.pos(); if (p !== undefined && w !== was) { const tr = this.view.state.tr.setNodeAttribute(p, 'width', w); this.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, p))); } };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  }
  update(n: PMNode) { if (n.type !== N.figure) return false; this.node = n; this.show(); return true; }
  selectNode() { this.dom.classList.add('is-picked'); } deselectNode() { this.dom.classList.remove('is-picked'); }
  ignoreMutation(m: any) { return m.type !== 'selection' && !this.contentDOM.contains(m.target); }
  stopEvent(e: Event) { return this.frame.contains(e.target as Node) && !/^drag|^drop/.test(e.type) && e.type !== 'contextmenu'; }
}
const contentsOf = new WeakMap<EditorView, Set<ContentsView>>();
class ContentsView implements NodeView {
  dom = el('nav', 'wr-contents'); key = '';
  constructor(public node: PMNode, public view: EditorView) { this.dom.contentEditable = 'false'; let s = contentsOf.get(view); if (!s) contentsOf.set(view, (s = new Set())); s.add(this); this.draw(); }
  draw() {
    const heads = outlineOf(this.view.state?.doc ?? this.node).filter((h) => !h.title && h.level <= this.node.attrs.depth); const key = JSON.stringify(heads.map((h) => [h.level, h.text])); if (key === this.key) { [...this.dom.querySelectorAll<HTMLElement>('a')].forEach((a, i) => { a.dataset.pos = String(heads[i].pos); }); return; } this.key = key; this.dom.replaceChildren(el('strong', undefined, 'Contents'));
    if (!heads.length) this.dom.append(el('p', 'wr-dim', 'Headings appear here with their pages.'));
    for (const h of heads) { const a = el('a', `is-${h.level}`); a.dataset.pos = String(h.pos); a.append(el('span', undefined, h.text), el('i'), el('b')); a.onclick = (e) => { e.preventDefault(); goTo(this.view, Number(a.dataset.pos)); }; this.dom.append(a); }
  }
  pages(pageAt: (pos: number) => number | null) { this.dom.querySelectorAll<HTMLElement>('a').forEach((a) => { const p = pageAt(Number(a.dataset.pos)); const t = p === null ? '' : String(p); const b = a.lastElementChild!; if (b.textContent !== t) b.textContent = t; }); }
  update(n: PMNode) { if (n.type !== N.contents) return false; this.node = n; this.key = ''; this.draw(); return true; }
  ignoreMutation() { return true; } destroy() { contentsOf.get(this.view)?.delete(this); }
}
export const eachContents = (view: EditorView, f: (c: ContentsView) => void) => contentsOf.get(view)?.forEach(f);
export function goTo(view: EditorView, pos: number, select = false) { const n = view.state.doc.nodeAt(pos); const at = TextSelection.near(view.state.doc.resolve(Math.min(pos + (n?.isTextblock ? 1 : 0), view.state.doc.content.size)), 1); view.dispatch(view.state.tr.setSelection(select && n ? NodeSelection.create(view.state.doc, pos) : at)); const d = view.nodeDOM(pos) as HTMLElement | null; (d instanceof HTMLElement ? d : view.domAtPos(view.state.selection.from).node.parentElement)?.scrollIntoView({ block: 'start' }); view.focus(); }
class BreakView implements NodeView { dom = el('div', 'wr-break'); constructor() { this.dom.contentEditable = 'false'; this.dom.append(el('span', undefined, 'Page break')); } ignoreMutation() { return true; } }
class FootView implements NodeView { dom = el('sup', 'fn'); constructor(node: PMNode) { this.dom.title = node.attrs.text; } update(n: PMNode) { if (n.type !== N.footnote) return false; this.dom.title = n.attrs.text; return true; } ignoreMutation() { return true; } }
export const nodeViews = { task_item: (n: PMNode, v: EditorView, p: any) => new TaskView(n, v, p), figure: (n: PMNode, v: EditorView, p: any) => new FigureView(n, v, p), contents: (n: PMNode, v: EditorView) => new ContentsView(n, v), page_break: () => new BreakView(), footnote: (n: PMNode) => new FootView(n) };

/* ---- all of it together ---- */
export function plugins(h: Hooks): Plugin[] {
  return [
    rules(h.plain), keymap(keys(h)), columnResizing({ cellMinWidth: 36, defaultCellMinWidth: 36, handleWidth: 5 }), tableEditing({ allowTableNodeSelection: false }), keymap(baseKeymap), history({ depth: 400, newGroupDelay: 700 }), dropCursor({ color: 'var(--accent)', width: 2 }), gapCursor(), finder, helpers, clipboard,
    new Plugin({ props: {
      handleClickOn(view, _p, node, pos, e) {
        if (node.type === N.footnote) { h.footnote(pos); return true; }
        const a = (e.target as HTMLElement).closest?.('a[href]'); if (a && (e.ctrlKey || e.metaKey)) { const href = a.getAttribute('href')!; if (/^(https?:|mailto:|tel:)/.test(href)) window.open(href, '_blank', 'noopener'); return true; } return false;
      },
      handleClick(view, pos) { const r = markRange(view.state, M.slot, view.state.doc.resolve(pos)); if (!r || pos <= r.from - 1 || pos > r.to) return false; view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, r.from, r.to))); return true; },
      handleDOMEvents: { contextmenu(view, e) { h.menu(e as MouseEvent, view); return true; } },
    } }),
  ];
}
export const makeState = (doc: PMNode, h: Hooks, after: () => void) => EditorState.create({ doc, plugins: [...plugins(h), new Plugin({ view: () => ({ update: (v, old) => { if (v.state.doc !== old.doc) after(); } }) })] });
export const canUndo = (s: EditorState) => undo(s), canRedo = (s: EditorState) => redo(s);
export { undo, redo, CellSelection, TableMap };

/** Takes over what another window saved, as the smallest possible change: the cursor and the undo steps stay. */
export function takeOver(view: EditorView, next: PMNode) {
  const old = view.state.doc; const tr = view.state.tr; const a = old.content.findDiffStart(next.content);
  if (a !== null) { let { a: ea, b: eb } = old.content.findDiffEnd(next.content as any)!; const over = a - Math.min(ea, eb); if (over > 0) { ea += over; eb += over; } try { tr.replace(a, ea, next.slice(a, eb)); } catch { tr.replaceWith(0, old.content.size, next.content); } if (!tr.doc.content.eq(next.content)) tr.replaceWith(0, tr.doc.content.size, next.content); }
  for (const k in next.attrs) if (JSON.stringify(next.attrs[k]) !== JSON.stringify(old.attrs[k])) tr.setDocAttribute(k, next.attrs[k]);
  if (tr.docChanged) view.dispatch(tr.setMeta('addToHistory', false).setMeta('outside', true));
}

import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { baseKeymap, chainCommands, exitCode, lift, setBlockType, toggleMark, wrapIn } from 'prosemirror-commands';
import { dropCursor } from 'prosemirror-dropcursor';
import { history, redo, undo } from 'prosemirror-history';
import { InputRule, inputRules, textblockTypeInputRule, wrappingInputRule } from 'prosemirror-inputrules';
import { keymap } from 'prosemirror-keymap';
import { Slice, type MarkType, type NodeType } from 'prosemirror-model';
import { liftListItem, sinkListItem, splitListItem, wrapInList } from 'prosemirror-schema-list';
import { EditorState, Plugin, TextSelection, type Command } from 'prosemirror-state';
import { Decoration, DecorationSet, EditorView } from 'prosemirror-view';
import { IconButton, Toolbar, ToolbarGroup } from '@rt/kit';
import { os } from '@rt/sdk';
import { goodLink, parse, schema, write } from './letter';

const { nodes: N, marks: M } = schema;
export interface PenHandle { focus(at?: 'start' | 'end'): void; text(): string; insert(text: string): void }
interface Look { marks: Set<string>; blocks: Set<string>; level: number }
const look = (s: EditorState): Look => { const marks = new Set<string>(); const { from, to, empty, $from } = s.selection; for (const m of Object.values(schema.marks)) if (empty ? m.isInSet(s.storedMarks || $from.marks()) : s.doc.rangeHasMark(from, to, m)) marks.add(m.name); const blocks = new Set<string>(); for (let d = $from.depth; d > 0; d--) blocks.add($from.node(d).type.name); return { marks, blocks, level: $from.parent.type === N.heading ? $from.parent.attrs.level : 0 }; };
/** `**word**` becomes bold as soon as it is closed. */
const markRule = (re: RegExp, type: MarkType) => new InputRule(re, (s, m, from, to) => { const lead = m[1] ?? ''; const word = m[2]; if (!word || s.doc.rangeHasMark(from, to, M.code)) return null; return s.tr.replaceWith(from + lead.length, to, schema.text(word, [...s.selection.$from.marks(), type.create()])).removeStoredMark(type); });
const listOf = (type: NodeType): Command => (s, go) => { const { $from } = s.selection; for (let d = $from.depth; d > 0; d--) { const n = $from.node(d); if (n.type === type) return liftListItem(N.list_item)(s, go); if (n.type === N.bullet_list || n.type === N.ordered_list) { go?.(s.tr.setNodeMarkup($from.before(d), type)); return true; } } return wrapInList(type)(s, go); };
const quoteOn: Command = (s, go) => (look(s).blocks.has('blockquote') ? lift(s, go) : wrapIn(N.blockquote)(s, go));
const headingOn = (level: number): Command => (s, go) => (look(s).level === level ? setBlockType(N.paragraph)(s, go) : setBlockType(N.heading, { level })(s, go));
const codeOn: Command = (s, go) => (look(s).blocks.has('code_block') ? setBlockType(N.paragraph)(s, go) : setBlockType(N.code_block)(s, go));

/** The editor of a letter. It keeps its own text; `onChange` only tells that something changed. */
export function Pen({ initial, label, placeholder, onChange, onSend, onPasteFiles, handle, tools = true }: { initial: string; label: string; placeholder: string; onChange: (text: () => string) => void; onSend?: () => void; onPasteFiles?: (files: File[]) => void; handle?: Ref<PenHandle>; tools?: boolean }) {
  const box = useRef<HTMLDivElement>(null); const view = useRef<EditorView | null>(null); const cb = useRef({ onChange, onSend, onPasteFiles }); cb.current = { onChange, onSend, onPasteFiles }; const [on, setOn] = useState<Look>({ marks: new Set(), blocks: new Set(), level: 0 });
  useLayoutEffect(() => {
    const brk: Command = chainCommands(exitCode, (s, go) => { go?.(s.tr.replaceSelectionWith(N.hard_break.create()).scrollIntoView()); return true; });
    const ghost = new Plugin({ props: { decorations: (s) => { const f = s.doc.firstChild; return s.doc.childCount === 1 && f?.type === N.paragraph && !f.childCount ? DecorationSet.create(s.doc, [Decoration.node(0, f.nodeSize, { class: 'is-ghost', 'data-ghost': placeholder })]) : null; } } });
    const v = new EditorView(box.current!, {
      state: EditorState.create({ doc: parse(initial), plugins: [
        inputRules({ rules: [wrappingInputRule(/^\s*>\s$/, N.blockquote), wrappingInputRule(/^\s*([-+*])\s$/, N.bullet_list), wrappingInputRule(/^(\d+)[.)]\s$/, N.ordered_list, (m) => ({ order: +m[1] }), (m, n) => n.childCount + n.attrs.order === +m[1]), textblockTypeInputRule(/^```$/, N.code_block), textblockTypeInputRule(/^(#{1,3})\s$/, N.heading, (m) => ({ level: m[1].length })),
          new InputRule(/^---$/, (s, _m, from) => { const b = s.doc.resolve(from).before(); return s.tr.replaceWith(b, b + s.doc.resolve(from).parent.nodeSize, [N.horizontal_rule.create(), N.paragraph.create()]); }), markRule(/(^|[^*])\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, M.strong), markRule(/(^|[^*\p{L}\p{N}])\*([^*\s](?:[^*]*[^*\s])?)\*$/u, M.em), markRule(/(^|[^`])`([^`]+)`$/, M.code), markRule(/(^|[^~])~~([^~]+)~~$/, M.strike)] }),
        keymap({ 'Mod-Enter': () => { cb.current.onSend?.(); return !!cb.current.onSend; }, 'Mod-z': undo, 'Mod-y': redo, 'Shift-Mod-z': redo, 'Mod-b': toggleMark(M.strong), 'Mod-i': toggleMark(M.em), 'Mod-Shift-x': toggleMark(M.strike), 'Mod-e': toggleMark(M.code), 'Mod-Shift-8': listOf(N.bullet_list), 'Mod-Shift-7': listOf(N.ordered_list), 'Mod-Shift-9': quoteOn, Enter: splitListItem(N.list_item), Tab: sinkListItem(N.list_item), 'Shift-Tab': liftListItem(N.list_item), 'Shift-Enter': brk }),
        keymap(baseKeymap), history(), dropCursor({ color: 'var(--accent)', width: 2 }), ghost] }),
      attributes: { class: 'post-text', role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, spellcheck: 'true' },
      dispatchTransaction(tr) { const s = v.state.apply(tr); v.updateState(s); if (tr.docChanged) cb.current.onChange(() => write(v.state.doc)); setOn(look(s)); },
      handlePaste: (vw, e) => { const f = [...(e.clipboardData?.files ?? [])]; if (f.length && !e.clipboardData?.types.includes('text/html')) { cb.current.onPasteFiles?.(f); return true; } const t = goodLink(e.clipboardData?.getData('text/plain')); if (t && !/\s/.test(t) && !vw.state.selection.empty) { const { from, to } = vw.state.selection; vw.dispatch(vw.state.tr.addMark(from, to, M.link.create({ href: t }))); return true; } return false; },
      clipboardTextParser: (text, _c, plain) => { const d = parse(plain ? text.replace(/[\\`*_~[\]<>#+-]/g, '\\$&') : text); return new Slice(d.content, 1, 1); },
      clipboardTextSerializer: (sl) => { let s = ''; sl.content.forEach((n, _o, i) => { s += (i ? '\n\n' : '') + n.textBetween(0, n.content.size, '\n', '\n'); }); return s; },
      handleDOMEvents: { drop: (_v, e) => [...(e.dataTransfer?.types ?? [])].some((t) => t === 'Files' || t.startsWith('application/x-rolltop')) },
      handleClick: (_v, _p, e) => { const a = (e.target as HTMLElement).closest?.('a'); if (a && (e.ctrlKey || e.metaKey)) { window.open(a.href, '_blank', 'noopener'); return true; } return false; },
    });
    view.current = v; return () => { view.current = null; v.destroy(); };
  }, []);
  useEffect(() => { view.current?.dom.setAttribute('aria-label', label); }, [label]);
  useImperativeHandle(handle, () => ({
    focus: (at) => { const v = view.current; if (!v) return; if (at) v.dispatch(v.state.tr.setSelection(at === 'start' ? TextSelection.atStart(v.state.doc) : TextSelection.atEnd(v.state.doc))); v.focus(); }, text: () => (view.current ? write(view.current.state.doc) : initial),
    insert: (text) => { const v = view.current; if (!v) return; const d = parse(text); const one = d.childCount === 1 && d.firstChild!.type === N.paragraph; v.dispatch(v.state.tr.replaceSelection(one ? new Slice(d.content, 1, 1) : new Slice(d.content, 0, 0)).scrollIntoView()); v.focus(); },
  }), []);
  const run = (c: Command) => () => { const v = view.current; if (v) { c(v.state, v.dispatch, v); v.focus(); } };
  const link = async () => {
    const v = view.current; if (!v) return; const s = v.state; const { $from } = s.selection; let { from, to } = s.selection; let href = '';
    if (s.selection.empty) { const at = $from.parent.childAfter($from.parentOffset); const m = at.node && M.link.isInSet(at.node.marks); if (m) { from = $from.start() + at.offset; to = from + at.node!.nodeSize; href = m.attrs.href; } } else s.doc.nodesBetween(from, to, (n) => { const m = M.link.isInSet(n.marks); if (m) href = m.attrs.href; });
    const t = await os.prompt({ title: href ? 'Change the link' : 'Add a link', label: 'Address', value: href, placeholder: 'https://', action: href ? 'Change' : 'Add link', check: (x) => (!x.trim() || goodLink(x) || /^[^\s:]+\.[^\s:]+/.test(x.trim()) ? null : 'That does not look like a web address.') }); v.focus(); if (t === null) return;
    const to2 = t.trim() && (goodLink(t) ?? (t.includes('@') && !t.includes('/') ? `mailto:${t.trim()}` : `https://${t.trim()}`)); const tr = v.state.tr; tr.removeMark(from, to, M.link); if (to2) { if (from === to) tr.insert(from, schema.text(t.trim(), [M.link.create({ href: to2 })])); else tr.addMark(from, to, M.link.create({ href: to2 })); } v.dispatch(tr);
  };
  const b = (icon: string, name: string, active: boolean, run: () => void, keys?: string) => <IconButton size="s" icon={icon} label={name} active={active} onMouseDown={(e) => e.preventDefault()} onClick={run} keys={keys} />;
  return <div className="post-pen">
    {tools ? <Toolbar label="Look of the text" className="post-tools">
      <ToolbarGroup>{b('bold', 'Bold', on.marks.has('strong'), run(toggleMark(M.strong)), 'mod+b')}{b('italic', 'Italic', on.marks.has('em'), run(toggleMark(M.em)), 'mod+i')}{b('strike', 'Struck through', on.marks.has('strike'), run(toggleMark(M.strike)), 'mod+shift+x')}{b('link', 'Link', on.marks.has('link'), link)}</ToolbarGroup>
      <ToolbarGroup>{b('heading-1', 'Heading', on.level === 1, run(headingOn(1)))}{b('quote', 'Quote', on.blocks.has('blockquote'), run(quoteOn), 'mod+shift+9')}{b('bullet-list', 'Bulleted list', on.blocks.has('bullet_list'), run(listOf(N.bullet_list)), 'mod+shift+8')}{b('number-list', 'Numbered list', on.blocks.has('ordered_list'), run(listOf(N.ordered_list)), 'mod+shift+7')}{b('code-block', 'Code', on.blocks.has('code_block'), run(codeOn))}</ToolbarGroup>
    </Toolbar> : null}
    <div className="post-paper" ref={box} onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); view.current?.focus(); const v = view.current; if (v) v.dispatch(v.state.tr.setSelection(TextSelection.atEnd(v.state.doc))); } }} />
  </div>;
}

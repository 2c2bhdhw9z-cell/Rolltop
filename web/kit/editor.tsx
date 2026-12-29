// A text editor on CodeMirror 6 in the desk's own colours, for Notes, Code, Write and others.
//
// It is NOT part of '@rt/kit', so that CodeMirror stays out of the first load. Import it only from inside an app
// (apps are loaded when they are opened): import { Editor, languageFor } from '../../kit/editor';
//
//   <Editor docKey={fileId} value={doc.value} onChange={doc.set} language="javascript" lineNumbers label="Code" />
//
// value     the text. A change from outside (another window, an earlier copy) goes in as the smallest change that
//           does it, so the cursor and the undo steps of the person who types here stay right.
// docKey    another key means another document: fresh undo steps. With `memory` (a Map you keep) every document
//           gets its own undo steps, cursor and scroll place back.
// language  a name or file name for languageFor(); each language is loaded when it is first needed.
// extensions  more CodeMirror extensions; keep the array stable (useMemo), a new one is swapped in.
// flow      true: no scrollbar of its own, it grows with the text inside your scrolling page.
// onReady   gives you the EditorView, for commands and toolbars.
// Ctrl+F opens the find and replace bar (also: openSearchPanel(view)). Colours come from tokens.css, day and lamplight.
import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { Annotation, Compartment, EditorState, type Extension } from '@codemirror/state';
import { EditorView, crosshairCursor, drawSelection, dropCursor, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers as gutter, placeholder as ghost, rectangularSelection, type Panel } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { HighlightStyle, LanguageDescription, bracketMatching, codeFolding, foldGutter, foldKeymap, indentOnInput, indentUnit, syntaxHighlighting, type LanguageSupport } from '@codemirror/language';
import { SearchQuery, closeSearchPanel, findNext, findPrevious, getSearchQuery, highlightSelectionMatches, replaceAll, replaceNext, search, searchKeymap, selectMatches, setSearchQuery } from '@codemirror/search';
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import { tags as t } from '@lezer/highlight';

/* ---- languages, loaded when needed ---- */

const lang = (name: string, alias: string[], extensions: string[], load: () => Promise<LanguageSupport>) => LanguageDescription.of({ name, alias, extensions, load });
export const languages: LanguageDescription[] = [
  lang('JavaScript', ['js', 'javascript', 'jsx', 'node'], ['js', 'mjs', 'cjs', 'jsx'], () => import('@codemirror/lang-javascript').then((m) => m.javascript({ jsx: true }))),
  lang('TypeScript', ['ts', 'typescript', 'tsx'], ['ts', 'mts', 'tsx'], () => import('@codemirror/lang-javascript').then((m) => m.javascript({ jsx: true, typescript: true }))),
  lang('HTML', ['html', 'htm', 'xml', 'svg'], ['html', 'htm', 'svg', 'xml'], () => import('@codemirror/lang-html').then((m) => m.html())),
  lang('CSS', ['css'], ['css'], () => import('@codemirror/lang-css').then((m) => m.css())),
  lang('JSON', ['json'], ['json', 'webmanifest', 'map'], () => import('@codemirror/lang-json').then((m) => m.json())),
  lang('Python', ['py', 'python'], ['py'], () => import('@codemirror/lang-python').then((m) => m.python())),
  lang('SQL', ['sql', 'sqlite'], ['sql'], () => import('@codemirror/lang-sql').then((m) => m.sql())),
  lang('Markdown', ['md', 'markdown'], ['md', 'markdown'], () => import('@codemirror/lang-markdown').then((m) => m.markdown({ codeLanguages: languages }))),
];
/** By name ("python") or file name ("a.py"). null when there is none. */
export async function languageFor(nameOrFile: string): Promise<LanguageSupport | null> {
  const d = LanguageDescription.matchFilename(languages, nameOrFile) || LanguageDescription.matchLanguageName(languages, nameOrFile, false);
  return d ? d.support ?? d.load() : null;
}

/* ---- colours: every value is a token, so day, lamplight and the person's own accent all work ---- */

export const editorTheme = EditorView.theme({
  '&': { color: 'var(--ink)', backgroundColor: 'transparent', fontSize: 'var(--t-14)', height: '100%' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.6' },
  '.cm-content': { caretColor: 'var(--ink)', padding: '12px 0' },
  '.cm-line': { padding: '0 16px 0 10px' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--ink)', borderLeftWidth: '2px' },
  '.cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': { background: 'color-mix(in srgb, var(--accent) 26%, transparent)' },
  '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--ink) 4%, transparent)' },
  '.cm-gutters': { backgroundColor: 'var(--paper-2)', color: 'var(--ink-2)', border: 'none', borderRight: '1px solid var(--line)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--paper-3)', color: 'var(--ink)' },
  '.cm-foldPlaceholder': { background: 'var(--paper-3)', border: '1px solid var(--line)', color: 'var(--ink-2)', padding: '0 6px' },
  '&.cm-focused .cm-matchingBracket': { backgroundColor: 'color-mix(in srgb, var(--brass) 28%, transparent)', outline: 'none' },
  '&.cm-focused .cm-nonmatchingBracket': { backgroundColor: 'var(--bad-soft)' },
  '.cm-selectionMatch': { backgroundColor: 'color-mix(in srgb, var(--brass) 16%, transparent)' },
  '.cm-searchMatch': { backgroundColor: 'color-mix(in srgb, var(--brass) 34%, transparent)', borderRadius: '2px' },
  '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'color-mix(in srgb, var(--brass) 62%, transparent)' },
  '.cm-placeholder': { color: 'var(--ink-2)' },
  '.cm-panels': { backgroundColor: 'var(--paper-2)', color: 'var(--ink)', fontFamily: 'var(--font-ui)', zIndex: '5' },
  '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--line)' },
  '.cm-panels.cm-panels-bottom': { borderTop: '1px solid var(--line)' },
  '.cm-tooltip': { backgroundColor: 'var(--paper)', color: 'var(--ink)', border: '1px solid var(--line)', borderRadius: 'var(--r-ctl)', boxShadow: 'var(--shadow-3)', fontFamily: 'var(--font-ui)', fontSize: 'var(--t-14)', zIndex: '8000' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--font-ui)', maxHeight: '264px', padding: '4px', minWidth: '220px', maxWidth: 'min(420px, 88vw)' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { padding: '5px 8px', borderRadius: '3px', lineHeight: '1.35', display: 'flex', alignItems: 'baseline', gap: '10px' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--accent-soft)', color: 'var(--ink)', boxShadow: 'inset 2px 0 0 var(--accent)' },
  '.cm-completionLabel': { overflow: 'hidden', textOverflow: 'ellipsis' },
  '.cm-completionMatchedText': { textDecoration: 'none', fontWeight: '700', color: 'var(--accent)' },
  '.cm-completionDetail': { marginLeft: 'auto', fontStyle: 'normal', color: 'var(--ink-2)', fontSize: '12px', paddingLeft: '12px', overflow: 'hidden', textOverflow: 'ellipsis' },
  '.cm-tooltip.cm-completionInfo': { padding: '8px 10px', maxWidth: '300px' },
});
export const editorColours = syntaxHighlighting(HighlightStyle.define([
  { tag: [t.keyword, t.modifier, t.controlKeyword, t.operatorKeyword, t.moduleKeyword], color: 'var(--tone-plum)', fontWeight: '600' },
  { tag: [t.string, t.special(t.string), t.regexp, t.character], color: 'var(--tone-moss)' },
  { tag: [t.number, t.bool, t.null, t.atom, t.unit, t.color], color: 'var(--tone-rust)' },
  { tag: [t.comment, t.docComment, t.meta, t.processingInstruction], color: 'var(--ink-2)', fontStyle: 'italic' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], color: 'var(--tone-sky)' },
  { tag: [t.definition(t.variableName), t.definition(t.propertyName), t.labelName], color: 'var(--tone-ink)', fontWeight: '600' },
  { tag: [t.typeName, t.className, t.namespace, t.tagName], color: 'var(--tone-teal)' },
  { tag: [t.attributeName, t.propertyName], color: 'var(--tone-sky)' },
  { tag: [t.attributeValue], color: 'var(--tone-moss)' },
  { tag: [t.operator, t.punctuation, t.bracket, t.separator], color: 'var(--ink-2)' },
  { tag: t.heading, fontWeight: '700', color: 'var(--tone-ink)' }, { tag: t.strong, fontWeight: '700' }, { tag: t.emphasis, fontStyle: 'italic' }, { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: [t.link, t.url], color: 'var(--accent)' }, { tag: t.invalid, color: 'var(--bad)' },
]));

/* ---- find and replace, as a bar in the look of the desk ---- */

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & Record<string, any> = {}, ...kids: (Node | string)[]) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(props)) if (k in n) (n as any)[k] = v; else n.setAttribute(k, String(v)); n.append(...kids); return n; };
const COUNT_LIMIT = 2000;
function findBar(view: EditorView): Panel {
  const q0 = getSearchQuery(view.state);
  const send = () => { const q = new SearchQuery({ search: find.value, replace: swap.value, caseSensitive: exact.getAttribute('aria-pressed') === 'true', wholeWord: whole.getAttribute('aria-pressed') === 'true', regexp: re.getAttribute('aria-pressed') === 'true' }); if (!q.eq(getSearchQuery(view.state))) view.dispatch({ effects: setSearchQuery.of(q) }); tally(); };
  const button = (label: string, run: () => void, text = label, cls = '') => el('button', { type: 'button', className: `rk-button is-s ${cls.includes('is-flag') ? 'is-quiet' : 'is-plain'} rk-findbar-btn ${cls}`, 'aria-label': label, title: label, onclick: run }, text);
  const flag = (label: string, text: string, on: boolean) => { const b = button(label, () => { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); send(); }, text, 'is-flag'); b.setAttribute('aria-pressed', String(on)); return b; };
  const find = el('input', { value: q0.search, placeholder: 'Find', 'aria-label': 'Find', 'main-field': 'true', spellcheck: false, oninput: send });
  const swap = el('input', { value: q0.replace, placeholder: 'Replace with', 'aria-label': 'Replace with', spellcheck: false, oninput: send });
  const exact = flag('Match capitals', 'Aa', q0.caseSensitive); const whole = flag('Whole words', 'Word', q0.wholeWord); const re = flag('Pattern (regular expression)', '.*', q0.regexp);
  const count = el('span', { className: 'rk-findbar-count', role: 'status' });
  const tally = () => {
    const q = getSearchQuery(view.state); if (!q.search) { count.textContent = ''; return; } if (!q.valid) { count.textContent = 'Not a valid pattern'; return; }
    let n = 0; let at = 0; const sel = view.state.selection.main; const c = q.getCursor(view.state.doc); for (let r = c.next(); !r.done && n < COUNT_LIMIT; r = c.next()) { n++; if (r.value.from === sel.from && r.value.to === sel.to) at = n; }
    count.textContent = !n ? 'Nothing found' : `${at ? `${at} of ` : ''}${n >= COUNT_LIMIT ? `${COUNT_LIMIT}+` : n}${at ? '' : ' found'}`;
  };
  const step = (f: (v: EditorView) => boolean) => () => { f(view); tally(); };
  const first = el('div', { className: 'rk-findbar-row' }, find, exact, whole, re, count, button('Find the one before', step(findPrevious), 'Back'), button('Find the next one', step(findNext), 'Next'), button('Mark all of them', step(selectMatches), 'Mark all', 'is-wide-only'), button('Close', () => { closeSearchPanel(view); view.focus(); }, 'Close'));
  const second = el('div', { className: 'rk-findbar-row' }, swap, button('Replace this one', step(replaceNext), 'Replace'), button('Replace all', step(replaceAll), 'Replace all'));
  const dom = el('div', { className: 'rk-findbar', role: 'search', onkeydown: (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSearchPanel(view); view.focus(); }
    else if (e.key === 'Enter' && e.target === find) { e.preventDefault(); (e.shiftKey ? findPrevious : findNext)(view); tally(); }
    else if (e.key === 'Enter' && e.target === swap) { e.preventDefault(); replaceNext(view); tally(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); e.stopPropagation(); find.select(); }
  } }, first, ...(view.state.readOnly ? [] : [second]));
  tally();
  return { dom, top: true, mount() { find.select(); }, update(u) {
    for (const tr of u.transactions) for (const e of tr.effects) if (e.is(setSearchQuery) && !dom.contains(document.activeElement)) { const q = e.value as SearchQuery; if (q.search !== find.value) find.value = q.search; if (q.replace !== swap.value) swap.value = q.replace; }
    if (u.docChanged || u.selectionSet) tally();
  } };
}
export const findAndReplace: Extension = [search({ top: true, createPanel: findBar }), highlightSelectionMatches({ minSelectionLength: 3 })];

/* ---- the component ---- */

/** Marks changes that came from outside, for listeners that must not answer them. */
export const outside = Annotation.define<boolean>();
/** Puts `text` in with the smallest change. */
export function replaceText(view: EditorView, text: string) {
  const old = view.state.doc.toString(); if (old === text) return;
  let a = 0; const max = Math.min(old.length, text.length); while (a < max && old.charCodeAt(a) === text.charCodeAt(a)) a++;
  let b = 0; while (b < max - a && old.charCodeAt(old.length - 1 - b) === text.charCodeAt(text.length - 1 - b)) b++;
  view.dispatch({ changes: { from: a, to: old.length - b, insert: text.slice(a, text.length - b) }, annotations: outside.of(true) });
}
export type EditorMemory = Map<string, { state: EditorState; top: number }>;
export interface EditorProps {
  value: string; onChange?: (text: string) => void; docKey?: string; memory?: EditorMemory;
  language?: string | null; extensions?: Extension; readOnly?: boolean; lineNumbers?: boolean; wrap?: boolean; flow?: boolean;
  /** Brackets, folding, several cursors and completion as in a code editor. Default: the same as lineNumbers. */
  code?: boolean; tabSize?: number; placeholder?: string; label?: string; autoFocus?: boolean; spellCheck?: boolean;
  /** The element the find bar goes into, for pages that scroll by themselves. */
  panels?: HTMLElement | null;
  onReady?: (view: EditorView) => void; className?: string; style?: CSSProperties;
}

export function Editor(p: EditorProps) {
  const box = useRef<HTMLDivElement>(null); const view = useRef<EditorView | null>(null); const now = useRef(p); now.current = p;
  const parts = useRef<{ lang: Compartment; more: Compartment; set: Compartment } | null>(null); parts.current ??= { lang: new Compartment(), more: new Compartment(), set: new Compartment() };
  const said = useRef(p.value); const support = useRef<Extension>([]);
  const settings = (q: EditorProps): Extension => {
    const code = q.code ?? q.lineNumbers; const unit = ' '.repeat(q.tabSize || 2);
    return [
      EditorState.readOnly.of(!!q.readOnly), EditorView.editable.of(!q.readOnly), EditorState.tabSize.of(q.tabSize || 2), indentUnit.of(unit), q.wrap ?? !code ? EditorView.lineWrapping : [],
      q.lineNumbers ? [gutter(), highlightActiveLineGutter(), foldGutter(), codeFolding(), keymap.of(foldKeymap)] : [], code ? [bracketMatching(), closeBrackets(), indentOnInput(), rectangularSelection(), crosshairCursor(), highlightActiveLine(), autocompletion(), EditorState.allowMultipleSelections.of(true), keymap.of([...closeBracketsKeymap, ...completionKeymap])] : [],
      q.placeholder ? ghost(q.placeholder) : [], q.flow ? EditorView.theme({ '&': { height: 'auto' }, '.cm-scroller': { overflow: 'visible' } }) : [],
      EditorView.contentAttributes.of({ 'aria-label': q.label || 'Text', spellcheck: String(!!q.spellCheck), autocapitalize: q.spellCheck ? 'sentences' : 'off', autocorrect: q.spellCheck ? 'on' : 'off' }),
    ];
  };
  const fresh = (text: string) => EditorState.create({ doc: text, extensions: [
    parts.current!.more.of(now.current.extensions || []), history(), drawSelection(), dropCursor(), highlightSpecialChars(), findAndReplace, editorColours, parts.current!.lang.of(support.current), parts.current!.set.of(settings(now.current)),
    keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap]), editorTheme,
    EditorView.updateListener.of((u) => { if (u.docChanged && !u.transactions.every((x) => x.annotation(outside))) { const text = u.state.doc.toString(); said.current = text; now.current.onChange?.(text); } }),
  ] });
  // One view for the life of the component; another docKey swaps the state in it.
  const key = p.docKey ?? '';
  useLayoutEffect(() => {
    const kept = now.current.memory?.get(key); const text = now.current.value; said.current = text;
    const v = view.current = new EditorView({ parent: box.current!, state: kept?.state ?? fresh(text) });
    if (kept) { v.dispatch({ effects: [parts.current!.more.reconfigure(now.current.extensions || []), parts.current!.lang.reconfigure(support.current), parts.current!.set.reconfigure(settings(now.current))] }); replaceText(v, text); v.scrollDOM.scrollTop = kept.top; }
    now.current.onReady?.(v); if (now.current.autoFocus) v.focus();
    return () => { now.current.memory?.set(key, { state: v.state, top: v.scrollDOM.scrollTop }); v.destroy(); view.current = null; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = useRef(true);
  useEffect(() => { if (first.current) return; view.current?.dispatch({ effects: parts.current!.more.reconfigure(p.extensions || []) }); }, [p.extensions]);
  useEffect(() => { if (first.current) { first.current = false; return; } view.current?.dispatch({ effects: parts.current!.set.reconfigure(settings(p)) }); }, [p.readOnly, p.lineNumbers, p.wrap, p.code, p.tabSize, p.placeholder, p.label, p.flow, p.spellCheck]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { let on = true; const use = (s: Extension) => { if (!on) return; support.current = s; view.current?.dispatch({ effects: parts.current!.lang.reconfigure(s) }); }; if (p.language) languageFor(p.language).then((s) => use(s || []), () => use([])); else if (support.current !== undefined && !Array.isArray(support.current)) use([]); return () => { on = false; }; }, [p.language, key]);
  useLayoutEffect(() => {
    if (p.value === said.current) return; const v = view.current; if (!v) return;
    const go = () => { if (view.current !== v) return; if (v.composing) { setTimeout(go, 120); return; } said.current = now.current.value; replaceText(v, now.current.value); }; go();
  }, [p.value]);
  return <div ref={box} className={`rk-editor${p.flow ? ' is-flow' : ''}${p.className ? ` ${p.className}` : ''}`} style={p.style} />;
}

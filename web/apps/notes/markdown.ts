// The Markdown of Notes: GitHub's, plus [[links]], #tags and ==marked text==.
import { deleteMarkupBackward, insertNewlineContinueMarkupCommand, markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { Prec, type Extension } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import type { MarkdownConfig } from '@lezer/markdown';
import { Tag, tags as t } from '@lezer/highlight';
import { languages } from '../../kit/editor';

export const wikiTag = Tag.define(); const word = /[\p{L}\p{N}_/-]/u;
const notesSyntax: MarkdownConfig = {
  defineNodes: [{ name: 'Wikilink', style: t.link }, { name: 'WikiMark', style: t.processingInstruction }, { name: 'WikiTarget' }, { name: 'WikiAlias' }, { name: 'Hashtag' }, { name: 'Marked' }, { name: 'MarkedMark', style: t.processingInstruction }],
  // A line right under a list, a quote or a table that does not carry on with it is a paragraph of its own.
  parseBlock: [{ name: 'NotLazy', endLeaf: (cx, line: any, leaf) => line.depth < cx.depth || (!line.text.includes('|') && leaf.parsers.some((p: any) => p.rows)) }],
  parseInline: [
    { name: 'Wikilink', before: 'Link', parse(cx, next, pos) {
      const embed = next === 33 && cx.char(pos + 1) === 91; if (!(next === 91 || embed)) return -1; const open = pos + (embed ? 1 : 0); if (cx.char(open) !== 91 || cx.char(open + 1) !== 91) return -1;
      let end = open + 2; let bar = -1; for (; end < cx.end; end++) { const c = cx.char(end); if (c === 10 || c === 91) return -1; if (c === 124 && bar < 0) bar = end; if (c === 93) break; }
      if (end >= cx.end || cx.char(end + 1) !== 93 || end === open + 2) return -1;
      const kids = [cx.elt('WikiMark', pos, open + 2), cx.elt('WikiTarget', open + 2, bar < 0 ? end : bar)]; if (bar >= 0) { kids.push(cx.elt('WikiMark', bar, bar + 1)); if (bar + 1 < end) kids.push(cx.elt('WikiAlias', bar + 1, end)); } kids.push(cx.elt('WikiMark', end, end + 2));
      return cx.addElement(cx.elt('Wikilink', pos, end + 2, kids));
    } },
    { name: 'Hashtag', before: 'Link', parse(cx, next, pos) {
      if (next !== 35) return -1; if (pos > cx.offset && !/[\s(,;:>]/.test(cx.slice(pos - 1, pos))) return -1; let end = pos + 1;
      while (end < cx.end) { const c = cx.slice(end, Math.min(cx.end, end + 1)); if (word.test(c)) end++; else if (/[\ud800-\udbff]/.test(c) && word.test(cx.slice(end, end + 2))) end += 2; else break; }
      let text = cx.slice(pos + 1, end); while (/[/-]$/.test(text)) { text = text.slice(0, -1); end--; } if (!text || /^[/-]/.test(text) || !/[^\d/_-]/.test(text)) return -1;
      return cx.addElement(cx.elt('Hashtag', pos, end));
    } },
    { name: 'Marked', after: 'Emphasis', parse(cx, next, pos) { if (next !== 61 || cx.char(pos + 1) !== 61 || cx.char(pos + 2) === 61) return -1; const b = cx.slice(pos - 1, pos); const a = cx.slice(pos + 2, pos + 3); return cx.addDelimiter(MarkedDelim, pos, pos + 2, !/^\s?$/.test(a), !!b.trim() && pos > cx.offset); } },
  ],
};
const MarkedDelim = { resolve: 'Marked', mark: 'MarkedMark' };
export const notesMarkdown = () => markdown({ base: markdownLanguage, codeLanguages: languages, extensions: notesSyntax, addKeymap: false, completeHTMLTags: false, pasteURLAsLink: true });
/** Enter goes on with a list, and on an empty item it steps out of it. */
export const listKeys: Extension = Prec.high(keymap.of([{ key: 'Enter', run: insertNewlineContinueMarkupCommand({ nonTightLists: false }) }, { key: 'Backspace', run: deleteMarkupBackward }]));
let parser: ReturnType<typeof notesMarkdown>['language']['parser'] | null = null;
/** The parser alone, for drawing a note without an editor. */
export const parseNote = (text: string) => (parser ??= notesMarkdown().language.parser).parse(text);

/** `Target#Heading|Alias` taken apart. */
export function wikiParts(inner: string) { const bar = inner.indexOf('|'); const main = bar < 0 ? inner : inner.slice(0, bar); const h = main.indexOf('#'); return { target: (h < 0 ? main : main.slice(0, h)).trim(), heading: h < 0 ? '' : main.slice(h + 1).trim(), alias: bar < 0 ? '' : inner.slice(bar + 1).trim() }; }
export const isPicture = (name: string) => /\.(png|jpe?g|gif|webp|avif|svg|bmp|ico)$/i.test(name.replace(/[?#].*$/, ''));
export const isWeb = (url: string) => /^(https?:|mailto:|tel:)/i.test(url);
/** For matching a heading in a link with a heading in a note. */
export const headingKey = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

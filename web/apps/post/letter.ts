// The text of a letter: Markdown on the server, formatted on the screen. Reading, writing and drawing it.
import MarkdownIt from 'markdown-it';
import { DOMSerializer, Schema, type Mark, type Node as PNode, type NodeType } from 'prosemirror-model';

/** An address a letter may lead to, or null. */
export function goodLink(href: string | null | undefined): string | null { const s = (href ?? '').trim(); return /^(https?:\/\/|mailto:|tel:)/i.test(s) ? s : null; }
export const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { content: 'inline*', group: 'block', parseDOM: [{ tag: 'p' }], toDOM: () => ['p', 0] },
    heading: { attrs: { level: { default: 1 } }, content: 'inline*', group: 'block', defining: true, parseDOM: [['h1', 1], ['h2', 2], ['h3', 1], ['h4', 2], ['h5', 3], ['h6', 3]].map(([tag, level]) => ({ tag: tag as string, attrs: { level } })), toDOM: (n) => [`h${n.attrs.level + 2}`, 0] },
    blockquote: { content: 'block+', group: 'block', defining: true, parseDOM: [{ tag: 'blockquote' }], toDOM: () => ['blockquote', 0] },
    bullet_list: { content: 'list_item+', group: 'block', parseDOM: [{ tag: 'ul' }], toDOM: () => ['ul', 0] },
    ordered_list: { attrs: { order: { default: 1 } }, content: 'list_item+', group: 'block', parseDOM: [{ tag: 'ol', getAttrs: (d) => ({ order: Number((d as HTMLElement).getAttribute('start')) || 1 }) }], toDOM: (n) => ['ol', n.attrs.order === 1 ? {} : { start: n.attrs.order }, 0] },
    list_item: { content: 'paragraph block*', defining: true, parseDOM: [{ tag: 'li' }], toDOM: () => ['li', 0] },
    code_block: { content: 'text*', marks: '', group: 'block', code: true, defining: true, parseDOM: [{ tag: 'pre', preserveWhitespace: 'full' }], toDOM: () => ['pre', ['code', 0]] },
    horizontal_rule: { group: 'block', parseDOM: [{ tag: 'hr' }], toDOM: () => ['hr'] },
    text: { group: 'inline' },
    hard_break: { inline: true, group: 'inline', selectable: false, parseDOM: [{ tag: 'br' }], toDOM: () => ['br'] },
  },
  marks: {
    link: { attrs: { href: {} }, inclusive: false, parseDOM: [{ tag: 'a[href]', getAttrs: (d) => { const href = goodLink((d as HTMLElement).getAttribute('href')); return href ? { href } : false; } }], toDOM: (m) => ['a', { href: goodLink(m.attrs.href) ?? '#', target: '_blank', rel: 'noopener noreferrer', title: m.attrs.href }, 0] },
    strong: { parseDOM: [{ tag: 'strong' }, { tag: 'b' }, { style: 'font-weight', getAttrs: (v) => /^(bold(er)?|[6-9]\d\d)$/.test(v as string) && null }], toDOM: () => ['strong', 0] },
    em: { parseDOM: [{ tag: 'i' }, { tag: 'em' }, { style: 'font-style=italic' }], toDOM: () => ['em', 0] },
    strike: { parseDOM: [{ tag: 's' }, { tag: 'del' }, { style: 'text-decoration=line-through' }], toDOM: () => ['s', 0] },
    code: { parseDOM: [{ tag: 'code' }], toDOM: () => ['code', 0] },
  },
});
const { nodes: N, marks: M } = schema;

// ---- Markdown to letter
const md = new MarkdownIt({ html: false, linkify: true, breaks: true }).disable(['table', 'image']); md.linkify.set({ fuzzyLink: false });
export function parse(text: string): PNode {
  const stack: { type: NodeType; attrs?: any; kids: PNode[] }[] = [{ type: N.doc, kids: [] }]; const top = () => stack[stack.length - 1]; const open = (type: NodeType, attrs?: any) => stack.push({ type, attrs, kids: [] });
  const close = () => { const x = stack.pop()!; if (x.type === N.paragraph && x.kids.length === 1 && x.kids[0].text === '\u00a0') x.kids = []; if (x.type === N.list_item && x.kids[0]?.type !== N.paragraph) x.kids.unshift(N.paragraph.create()); if (x.type === N.blockquote && !x.kids.length) x.kids.push(N.paragraph.create()); top().kids.push(x.type.create(x.attrs, x.kids)); };
  const inline = (tokens: any[]) => {
    let marks: readonly Mark[] = []; const say = (s: string, extra?: Mark) => { if (s) top().kids.push(schema.text(s, extra ? extra.addToSet(marks) : marks)); };
    for (const t of tokens) {
      if (t.type === 'text') say(t.content); else if (t.type === 'code_inline') say(t.content, M.code.create()); else if (t.type === 'softbreak' || t.type === 'hardbreak') top().kids.push(N.hard_break.create()); else if (t.type === 'strong_open') marks = M.strong.create().addToSet(marks); else if (t.type === 'strong_close') marks = M.strong.removeFromSet(marks); else if (t.type === 'em_open') marks = M.em.create().addToSet(marks); else if (t.type === 'em_close') marks = M.em.removeFromSet(marks); else if (t.type === 's_open') marks = M.strike.create().addToSet(marks); else if (t.type === 's_close') marks = M.strike.removeFromSet(marks);
      else if (t.type === 'link_open') { const href = goodLink(t.attrGet('href')); if (href) marks = M.link.create({ href }).addToSet(marks); } else if (t.type === 'link_close') marks = M.link.removeFromSet(marks); else say(t.content);
    }
  };
  for (const t of md.parse(text.replace(/\r\n?/g, '\n'), {})) {
    if (t.type === 'paragraph_open') open(N.paragraph); else if (t.type === 'heading_open') open(N.heading, { level: Math.min(3, Number(t.tag.slice(1))) }); else if (t.type === 'blockquote_open') open(N.blockquote); else if (t.type === 'bullet_list_open') open(N.bullet_list); else if (t.type === 'ordered_list_open') open(N.ordered_list, { order: Number(t.attrGet('start') ?? 1) }); else if (t.type === 'list_item_open') open(N.list_item);
    else if (t.type === 'inline') inline(t.children ?? []); else if (t.type === 'fence' || t.type === 'code_block') { const c = t.content.replace(/\n$/, ''); top().kids.push(N.code_block.create(null, c ? [schema.text(c)] : [])); } else if (t.type === 'hr') top().kids.push(N.horizontal_rule.create()); else if (t.nesting === -1) close();
  }
  return N.doc.create(null, stack[0].kids.length ? stack[0].kids : [N.paragraph.create()]);
}

// ---- letter to Markdown
const esc = (s: string) => s.replace(/[\\`*_~[\]<]/g, '\\$&').replace(/&(?=#?\w+;)/g, '\\&');
const lineStart = (s: string) => s.replace(/^(\s*)(#{1,6}(?=\s|$)|>|[-+](?=\s|$)|-{2,}|=+(?=\s*$))/gm, '$1\\$2').replace(/^(\s*\d{1,9})([.)])(?=\s|$)/gm, '$1\\$2');
type Piece = { text: string; marks: Mark[] };
function inlineOut(node: PNode): string {
  // Blanks at the edge of bold or slanted words belong outside of the signs, or Markdown does not see them.
  let p: Piece[] = []; node.forEach((c) => { if (c.type === N.hard_break) p.push({ text: '\n', marks: [] }); else for (const s of (c.text ?? '').match(/^\s+|\s+$|\S(?:[\s\S]*\S)?/g) ?? []) p.push({ text: s, marks: [...c.marks] }); });
  const has = (x: Piece | undefined, m: Mark) => !!x?.marks.some((y) => y.eq(m)); for (let i = 0; i < p.length; i++) if (!p[i].text.trim()) p[i].marks = p[i].marks.filter((m) => m.type !== M.code && has(p[i - 1], m) && p.slice(i + 1).find((x) => x.text.trim() || !has(x, m)) && has(p[i + 1], m));
  p = p.reduce<Piece[]>((a, x) => { const l = a[a.length - 1]; if (l && l.marks.length === x.marks.length && l.marks.every((m) => has(x, m))) l.text += x.text; else a.push({ ...x }); return a; }, []);
  const order = [M.link, M.strong, M.em, M.strike]; let out = ''; const on: { m: Mark; end: string }[] = [];
  p.forEach((x, i) => {
    while (on.some((o) => !has(x, o.m))) out += on.pop()!.end;
    const auto = x.marks.find((m) => m.type === M.link); const bare = auto && x.text === auto.attrs.href && /^https?:\/\/[^\s<>]+$/.test(x.text) && !on.length;
    if (bare) { out += `<${x.text}>`; return; }
    for (const type of order) { const m = x.marks.find((y) => y.type === type); if (!m || on.some((o) => o.m.eq(m))) continue; const word = /[\p{L}\p{N}]$/u.test(out) || /^[\p{L}\p{N}]/u.test(p.slice(i).find((y) => !has(y, m))?.text ?? ''); const s = type === M.link ? '[' : type === M.strong ? '**' : type === M.strike ? '~~' : word ? '*' : '_'; out += s; on.push({ m, end: type === M.link ? `](${/[\s()]/.test(m.attrs.href) ? `<${m.attrs.href}>` : m.attrs.href})` : s }); }
    if (x.marks.some((m) => m.type === M.code)) { const run = Math.max(0, ...(x.text.match(/`+/g) ?? []).map((r) => r.length)); const f = '`'.repeat(run + 1); const pad = /^`|`$/.test(x.text) ? ' ' : ''; out += f + pad + x.text.replace(/\n/g, ' ') + pad + f; } else out += esc(x.text);
  });
  while (on.length) out += on.pop()!.end; return out;
}
const indent = (s: string, by: string) => s.split('\n').map((l, i) => (i && l ? by + l : l)).join('\n');
function blocksOut(node: PNode, tight = false): string {
  let out = ''; let last: PNode | null = null; let odd = false;
  node.forEach((c) => {
    odd = last?.type === c.type && (c.type === N.bullet_list || c.type === N.ordered_list) ? !odd : false; let s: string;
    if (c.type === N.paragraph) s = lineStart(inlineOut(c)) || '\u00a0'; else if (c.type === N.heading) s = `${'#'.repeat(c.attrs.level)} ${inlineOut(c).replace(/\n/g, ' ')}`; else if (c.type === N.blockquote) s = blocksOut(c).split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n'); else if (c.type === N.horizontal_rule) s = '---';
    else if (c.type === N.code_block) { const f = '`'.repeat(Math.max(3, 1 + Math.max(0, ...(c.textContent.match(/`+/g) ?? []).map((r) => r.length)))); s = `${f}\n${c.textContent}\n${f}`; }
    else { const items: string[] = []; let simple = true; c.forEach((li, _o, i) => { const mark = c.type === N.bullet_list ? (odd ? '* ' : '- ') : `${c.attrs.order + i}${odd ? ')' : '.'} `; items.push(mark + indent(blocksOut(li, true), ' '.repeat(mark.length))); if (li.childCount > 2 || (li.childCount === 2 && li.child(1).type === N.paragraph)) simple = false; }); s = items.join(simple ? '\n' : '\n\n'); }
    out += (last ? (tight && last.type === N.paragraph && (c.type === N.bullet_list || c.type === N.ordered_list) ? '\n' : '\n\n') : '') + s; last = c;
  });
  return out;
}
/** Nothing written at all gives an empty text. */
export const write = (doc: PNode) => (doc.textContent.trim() || doc.childCount > 1 ? blocksOut(doc) : '');
export const toDom = (text: string) => DOMSerializer.fromSchema(schema).serializeFragment(parse(text).content);
export const toHtml = (text: string) => { const d = document.createElement('div'); d.append(toDom(text)); return d.innerHTML; };
export const quote = (text: string) => text.trim().split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n');

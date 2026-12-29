// Turns the XHTML of a book into elements we made ourselves. Only what is on the lists below gets through: no scripts, no handlers, no addresses that load something.
const KEEP = new Set('p div span h1 h2 h3 h4 h5 h6 em i b strong u s small sub sup br hr ul ol li dl dt dd blockquote q cite pre code kbd samp var table thead tbody tfoot tr td th caption figure figcaption img a section article aside header footer abbr ruby rb rt rp mark del ins dfn bdi bdo'.split(' '));
const RENAME: Record<string, string> = { center: 'div', main: 'div', nav: 'div', form: 'div', fieldset: 'div', details: 'div', summary: 'p', big: 'span', font: 'span', tt: 'code', strike: 's', address: 'div', body: 'div', time: 'span', label: 'span' };
const DROP = new Set('script style head title meta link iframe object embed template noscript input button select textarea audio video canvas source track param base annotation annotation-xml'.split(' '));
const MATH = new Set('math mrow mi mn mo mtext mspace msup msub msubsup mfrac msqrt mroot mover munder munderover mtable mtr mtd mstyle mpadded mphantom mmultiscripts mprescripts none merror semantics'.split(' '));
const MATH_NS = 'http://www.w3.org/1998/Math/MathML';
const NUM = new Set(['colspan', 'rowspan', 'start', 'value']);
export interface CleanOptions {
  /** An address to show a picture from, or null when there is none. */
  image: (src: string) => Promise<string | null>;
  /** Where a link leads: inside the book (text for `data-to`), outside, or nowhere. */
  link: (href: string) => { to?: string; out?: string } | null;
  css?: string[];
}
type Decl = [string, string];
const length = (v: string, max: number) => { const m = /^(-?[\d.]+)(em|rem|%)$/.exec(v.trim()); if (!m) return null; const n = parseFloat(m[1]); return Math.abs(n) <= max * (m[2] === '%' ? 10 : 1) ? v.trim() : null; };
/** The few things of a publisher's style that carry meaning. Colours, sizes in points and fonts are the reader's business. */
function useful(style: CSSStyleDeclaration): Decl[] {
  const out: Decl[] = []; const get = (p: string) => style.getPropertyValue(p).trim();
  const align = get('text-align'); if (align === 'center' || align === 'right') out.push(['text-align', align]);
  const it = get('font-style'); if (it === 'italic' || it === 'oblique' || it === 'normal') out.push(['font-style', it]);
  const w = get('font-weight'); if (/^(bold|normal|[1-9]00)$/.test(w)) out.push(['font-weight', w]);
  const caps = get('font-variant-caps') || get('font-variant'); if (/small-caps/.test(caps)) out.push(['font-variant-caps', 'small-caps']);
  const tt = get('text-transform'); if (/^(uppercase|lowercase|capitalize|none)$/.test(tt)) out.push(['text-transform', tt]);
  const deco = get('text-decoration-line') || get('text-decoration'); if (/^(underline|line-through)$/.test(deco)) out.push(['text-decoration-line', deco]);
  const fs = /^([\d.]+)(em|%)$/.exec(get('font-size')); if (fs) { const k = parseFloat(fs[1]) / (fs[2] === '%' ? 100 : 1); if (k >= 0.3 && k <= 6) out.push(['font-size', `${Math.min(2.2, Math.max(0.75, k)).toFixed(2)}em`]); }
  for (const p of ['margin-left', 'margin-right', 'padding-left']) { const v = length(get(p), 6); if (v && !v.startsWith('-')) out.push([p, v]); }
  for (const p of ['margin-top', 'margin-bottom']) { const v = length(get(p), 6); if (v && !v.startsWith('-') && !v.endsWith('%')) out.push([p, v]); }
  const ind = length(get('text-indent'), 4); if (ind) out.push(['text-indent', ind]);
  const va = get('vertical-align'); if (/^(super|sub)$/.test(va)) out.push(['vertical-align', va]);
  if (get('display') === 'none') out.push(['display', 'none']); const ls = get('list-style-type'); if (/^[a-z-]+$/.test(ls)) out.push(['list-style-type', ls]);
  if (get('white-space').startsWith('pre')) out.push(['white-space', 'pre-wrap']); return out;
}
const weight = (sel: string) => (sel.match(/#/g)?.length || 0) * 100 + (sel.match(/[.[:]/g)?.length || 0) * 10 + (sel.match(/(^|[\s>+~])[a-z]/gi)?.length || 0);
const parsed = new Map<string, { sel: string; w: number; decls: Decl[] }[]>();
function rulesOf(css: string) {
  let r = parsed.get(css); if (r) return r; r = []; try { const sheet = new CSSStyleSheet(); sheet.replaceSync(css.replace(/@(import|namespace)[^;]*;/g, '')); for (const x of sheet.cssRules) if (x instanceof CSSStyleRule) { const decls = useful(x.style); if (decls.length) for (const sel of x.selectorText.split(',')) if (!/::|:(hover|active|focus|before|after)/.test(sel)) r.push({ sel: sel.trim(), w: weight(sel), decls }); } } catch { /* a broken sheet only costs its looks */ }
  if (parsed.size > 40) parsed.clear(); parsed.set(css, r); return r;
}
export async function clean(source: Element, o: CleanOptions): Promise<HTMLElement> {
  const looks = new Map<Element, Decl[]>();
  for (const r of (o.css || []).flatMap(rulesOf).sort((a, b) => a.w - b.w)) { let hit: Iterable<Element> = []; try { hit = source.ownerDocument.querySelectorAll(r.sel); } catch { continue; } for (const e of hit) { const l = looks.get(e); if (l) l.push(...r.decls); else looks.set(e, [...r.decls]); } }
  const jobs: Promise<void>[] = []; const probe = document.createElement('i');
  const picture = (src: string, alt: string, into: Element, style?: Decl[]) => { const img = document.createElement('img'); img.alt = alt; img.decoding = 'async'; img.draggable = false; style?.forEach(([k, v]) => img.style.setProperty(k, v)); into.append(img); jobs.push(o.image(src).then((u) => { if (u) img.src = u; else if (alt) img.replaceWith(Object.assign(document.createElement('span'), { className: 'rd-noimg', textContent: `[${alt}]` })); else img.remove(); }).catch(() => img.remove())); };
  const walk = (from: Node, into: Element, pre: boolean) => {
    for (let n = from.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3 || n.nodeType === 4) {
        let t = (n as Text).data; if (!pre) { t = t.replace(/[ \t\r\n\f]+/g, ' '); if (t === ' ' && (!into.lastChild || (into.lastChild as Element).nodeType === 1 && /^(P|DIV|H\d|UL|OL|LI|TABLE|T[RHD]|THEAD|TBODY|SECTION|BLOCKQUOTE|HR|BR|FIGURE|PRE)$/.test((into.lastChild as Element).tagName))) continue; if (/^(TABLE|TR|UL|OL|DL|THEAD|TBODY)$/.test(into.tagName) && t === ' ') continue; }
        if (t) into.append(t); continue;
      }
      if (n.nodeType !== 1) continue; const e = n as Element; const name = e.localName.toLowerCase(); if (DROP.has(name)) continue;
      if (name === 'svg') {
        const im = e.querySelector('image'); const href = im && (im.getAttribute('href') || im.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || im.getAttribute('xlink:href'));
        if (href && !e.querySelector('path,text,rect,circle')) picture(href, im!.getAttribute('aria-label') || e.querySelector('title')?.textContent || '', into);
        else if (!im) { const copy = e.cloneNode(true) as Element; copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); const vb = (copy.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number); if (vb.length === 4 && !/^\d+(px)?$/.test(copy.getAttribute('width') || '')) { copy.setAttribute('width', String(vb[2])); copy.setAttribute('height', String(vb[3])); } const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' })); const img = document.createElement('img'); img.src = url; img.alt = e.querySelector('title')?.textContent || e.getAttribute('aria-label') || ''; img.dataset.own = '1'; into.append(img); } // as a picture it cannot run anything
        continue;
      }
      if (MATH.has(name)) { const m = document.createElementNS(MATH_NS, name); for (const a of ['display', 'mathvariant', 'stretchy', 'displaystyle', 'linethickness', 'columnalign', 'accent']) { const v = e.getAttribute(a); if (v && /^[\w. %-]{1,40}$/.test(v)) m.setAttribute(a, v); } into.append(m); walk(e, m, false); continue; }
      const style = looks.get(e) || []; if (e.getAttribute('style')) { probe.style.cssText = ''; probe.style.cssText = e.getAttribute('style')!; style.push(...useful(probe.style)); }
      if (name === 'img') { const src = e.getAttribute('src') || ''; if (src) picture(src, e.getAttribute('alt') || '', into, style.filter(([k]) => k !== 'text-indent' && k !== 'font-size')); const id = e.getAttribute('id'); if (id && into.lastElementChild) (into.lastElementChild as HTMLElement).dataset.id = id; continue; }
      const tag = KEEP.has(name) ? name : RENAME[name]; const id = e.getAttribute('id') || (name === 'a' ? e.getAttribute('name') : null);
      if (!tag) { if (id) { const mark = document.createElement('span'); mark.dataset.id = id; into.append(mark); } walk(e, into, pre); continue; }
      const x = document.createElement(tag); if (id) x.dataset.id = id; style.forEach(([k, v]) => x.style.setProperty(k, v));
      for (const a of NUM) { const v = e.getAttribute(a); if (v && /^\d{1,4}$/.test(v)) x.setAttribute(a, v); }
      const dir = e.getAttribute('dir'); if (dir === 'rtl' || dir === 'ltr') x.dir = dir; const lang = e.getAttribute('lang') || e.getAttribute('xml:lang'); if (lang && /^[\w-]{2,20}$/.test(lang)) x.lang = lang; const ti = e.getAttribute('title'); if (ti && name === 'abbr') x.title = ti;
      const type = e.getAttribute('epub:type') || e.getAttributeNS('http://www.idpf.org/2007/ops', 'type') || ''; const role = e.getAttribute('role') || ''; if (/footnote|endnote|rearnote/.test(type + role) && name !== 'a') x.dataset.note = '1';
      if (name === 'a') { const href = e.getAttribute('href') || e.getAttributeNS('http://www.w3.org/1999/xlink', 'href'); const to = href ? o.link(href) : null; if (to?.to !== undefined) { x.dataset.to = to.to; x.setAttribute('role', 'link'); x.tabIndex = 0; if (/noteref/.test(type + role)) x.dataset.ref = '1'; } else if (to?.out) { const l = x as HTMLAnchorElement; l.href = to.out; l.target = '_blank'; l.rel = 'noopener noreferrer'; } }
      if (tag === 'li' && e.getAttribute('data-done')) x.dataset.done = e.getAttribute('data-done')!;
      into.append(x); walk(e, x, pre || tag === 'pre' || style.some(([k, v]) => k === 'white-space' && v === 'pre-wrap')); if (tag === 'table') { const wrap = document.createElement('div'); wrap.className = 'rd-table'; x.replaceWith(wrap); wrap.append(x); }
    }
  };
  const root = document.createElement('div'); walk(source, root, false); await Promise.all(jobs); return root;
}

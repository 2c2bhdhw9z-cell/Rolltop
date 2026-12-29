import { Zip, makeZip } from './zip';
import { clean } from './clean';
import { textOf } from './anchors';
import type { FlowBook, PartText, Section, TocItem } from './types';

const parse = (text: string, html = false) => { const p = new DOMParser(); if (!html) { const d = p.parseFromString(text, 'application/xhtml+xml'); if (!d.getElementsByTagName('parsererror').length) return d; } return p.parseFromString(text, 'text/html'); };
const xml = (text: string) => new DOMParser().parseFromString(text.replace(/^\ufeff?\s*/, ''), 'application/xml');
const all = (d: Document | Element, name: string) => [...d.getElementsByTagNameNS('*', name)];
const dirOf = (p: string) => p.slice(0, p.lastIndexOf('/') + 1);
/** "../a b.xhtml#x" seen from "OPS/text/" → ["OPS/a b.xhtml", "x"] */
const join = (base: string, href: string): [string, string] => { const [p, frag = ''] = href.split('#'); let path = p; try { path = decodeURIComponent(p.split('?')[0]); } catch { /* as it is */ } const parts = path.startsWith('/') ? [] : base.split('/').filter(Boolean); for (const s of path.split('/')) { if (s === '..') parts.pop(); else if (s && s !== '.') parts.push(s); } let f = frag; try { f = decodeURIComponent(frag); } catch { /* as it is */ } return [parts.join('/'), f]; };

export async function openEpub(blob: Blob, fallback: string): Promise<FlowBook> {
  const zip = await Zip.open(blob);
  if (!zip.find('META-INF/container.xml')) throw new Error('This file is not an EPUB: its table of contents is missing.');
  if (zip.find('META-INF/encryption.xml')) { const e = xml(await zip.text('META-INF/encryption.xml')); if (all(e, 'CipherReference').some((c) => /\.(x?html?|xml)$/i.test(c.getAttribute('URI') || ''))) throw new Error('This book is locked by the shop it came from. It can only be opened in the shop’s own reader.'); }
  const opfPath = all(xml(await zip.text('META-INF/container.xml')), 'rootfile')[0]?.getAttribute('full-path') || ''; const opf = xml(await zip.text(opfPath)); const base = dirOf(opfPath);
  const items = new Map(all(opf, 'item').map((i) => [i.getAttribute('id') || '', { path: join(base, i.getAttribute('href') || '')[0], type: i.getAttribute('media-type') || '', props: i.getAttribute('properties') || '' }]));
  const byPath = new Map([...items.values()].map((i) => [i.path, i])); const spineEl = all(opf, 'spine')[0];
  const spine = all(opf, 'itemref').map((r) => items.get(r.getAttribute('idref') || '')).filter((i) => !!i && !!zip.find(i.path)) as { path: string; type: string; props: string }[];
  if (!spine.length) throw new Error('This book has no pages.');
  const partOf = new Map(spine.map((s, i) => [s.path, i])); const meta = (n: string) => all(opf, n).filter((e) => e.namespaceURI?.includes('dc/elements') || !e.namespaceURI).map((e) => e.textContent?.trim() || '').filter(Boolean);
  const urls = new Map<string, Promise<string | null>>(); const closed = { v: false };
  const image = (path: string) => { let u = urls.get(path); if (!u) urls.set(path, (u = (async () => { if (!zip.find(path)) return null; const type = byPath.get(path)?.type || ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp' } as Record<string, string>)[path.split('.').pop()!.toLowerCase()] || ''; if (!type.startsWith('image/')) return null; const b = await zip.bytes(path); return closed.v ? null : URL.createObjectURL(new Blob([b], { type })); })().catch(() => null))); return u; };

  // the contents: EPUB 3 nav, or the older NCX
  const toc: TocItem[] = []; const add = (label: string, from: string, href: string | null, depth: number) => { label = label.replace(/\s+/g, ' ').trim(); if (!label || !href) return; const [p, anchor] = join(from, href); const part = partOf.get(p); if (part !== undefined) toc.push({ label, part, anchor: anchor || undefined, depth }); };
  const nav = [...items.values()].find((i) => /\bnav\b/.test(i.props)); const ncx = items.get(spineEl?.getAttribute('toc') || '') || [...items.values()].find((i) => i.type.includes('dtbncx'));
  if (nav && zip.find(nav.path)) {
    const d = parse(await zip.text(nav.path)); const n = all(d, 'nav').find((x) => /toc/.test(x.getAttribute('epub:type') || x.getAttribute('role') || '')) || all(d, 'nav')[0];
    const go = (ol: Element, depth: number) => { for (const li of ol.children) if (li.localName === 'li') { const a = [...li.children].find((c) => c.localName === 'a' || c.localName === 'span'); const sub = [...li.children].find((c) => c.localName === 'ol'); if (a) add(a.textContent || '', dirOf(nav.path), a.getAttribute('href') || sub?.getElementsByTagNameNS('*', 'a')[0]?.getAttribute('href') || null, depth); if (sub) go(sub, depth + 1); } };
    const ol = n && all(n, 'ol')[0]; if (ol) go(ol, 0);
  }
  if (!toc.length && ncx && zip.find(ncx.path)) { const go = (el: Element, depth: number) => { for (const p of el.children) if (p.localName === 'navPoint') { add(all(p, 'text')[0]?.textContent || '', dirOf(ncx.path), all(p, 'content')[0]?.getAttribute('src') || null, depth); go(p, depth + 1); } }; const map = all(xml(await zip.text(ncx.path)), 'navMap')[0]; if (map) go(map, 0); }

  const cache = new Map<number, Promise<Section>>(); const texts = new Map<number, Promise<PartText>>(); const sheets = new Map<string, Promise<string>>();
  const load = async (part: number): Promise<Section> => {
    const { path } = spine[part]; const from = dirOf(path); const d = parse(await zip.text(path)); const body = all(d, 'body')[0] || d.documentElement;
    const css = await Promise.all([...all(d, 'link').filter((l) => /stylesheet/.test(l.getAttribute('rel') || '')).map((l) => join(from, l.getAttribute('href') || '')[0]).filter((p) => zip.find(p)).map((p) => { let s = sheets.get(p); if (!s) sheets.set(p, (s = zip.text(p).catch(() => ''))); return s; }), ...all(d, 'style').map(async (s) => s.textContent || '')]);
    const root = await clean(body, { css, image: (src) => (/^data:image\//.test(src) ? Promise.resolve(src) : /^[a-z]+:/i.test(src) ? Promise.resolve(null) : image(join(from, src)[0])), link: (href) => { if (/^(https?|mailto):/i.test(href)) return { out: href }; if (/^[a-z]+:/i.test(href)) return null; const [p, a] = href.startsWith('#') ? [path, join('', href)[1]] : join(from, href); const to = partOf.get(p); return to === undefined ? null : { to: `${to}#${a}` }; } });
    return { root };
  };
  const section = (part: number) => { let s = cache.get(part); if (!s) { s = load(part); cache.set(part, s); s.catch(() => cache.delete(part)); if (cache.size > 8) cache.delete(cache.keys().next().value!); } return s; };
  const info = { title: meta('title')[0] || fallback, author: meta('creator').join(', '), language: meta('language')[0], about: meta('description')[0]?.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(), publisher: meta('publisher')[0], date: meta('date')[0]?.slice(0, 10) };
  const titles = spine.map((_, i) => toc.find((t) => t.part === i)?.label); let last = ''; const names = titles.map((t) => (last = t || last) || info.title);
  return {
    kind: 'epub', info, toc, parts: spine.length, weights: spine.map((s) => Math.max(200, zip.find(s.path)!.size)), section, titleOf: (p) => names[p] || info.title,
    text: (p) => { let t = texts.get(p); if (!t) texts.set(p, (t = section(p).then((s) => textOf(s.root)))); return t; },
    coverImage: async () => {
      const id = all(opf, 'meta').find((m) => m.getAttribute('name') === 'cover')?.getAttribute('content') || ''; let it = [...items.values()].find((i) => /cover-image/.test(i.props)) || items.get(id) || [...items.values()].find((i) => i.type.startsWith('image/') && /cover/i.test(i.path));
      if (!it?.type.startsWith('image/')) { const d = parse(await zip.text(spine[0].path)); const im = all(d, 'img')[0] || all(d, 'image')[0]; const src = im?.getAttribute('src') || im?.getAttribute('href') || im?.getAttributeNS('http://www.w3.org/1999/xlink', 'href'); it = src ? byPath.get(join(dirOf(spine[0].path), src)[0]) : undefined; }
      return it?.type.startsWith('image/') && zip.find(it.path) ? new Blob([await zip.bytes(it.path)], { type: it.type }) : null;
    },
    close: () => { closed.v = true; for (const u of urls.values()) u.then((x) => x && URL.revokeObjectURL(x)); },
  };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Writes a small, valid EPUB 3. `body` must be well-formed XHTML. */
export function writeEpub(o: { title: string; author: string; language?: string; chapters: { title: string; body: string }[]; images?: { name: string; type: string; data: Uint8Array | string; cover?: boolean }[] }): Blob {
  const lang = o.language || 'en'; const id = `urn:uuid:${crypto.randomUUID?.() || Math.random().toString(16).slice(2)}`; const page = (title: string, body: string) => `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}" lang="${lang}"><head><title>${esc(title)}</title></head><body>${body}</body></html>`; const imgs = o.images || [];
  return makeZip([
    { name: 'mimetype', data: 'application/epub+zip' },
    { name: 'META-INF/container.xml', data: '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>' },
    { name: 'book/package.opf', data: `<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">${id}</dc:identifier><dc:title>${esc(o.title)}</dc:title>${o.author ? `<dc:creator>${esc(o.author)}</dc:creator>` : ''}<dc:language>${lang}</dc:language><meta property="dcterms:modified">${new Date().toISOString().slice(0, 19)}Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${o.chapters.map((_, i) => `<item id="c${i}" href="c${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}${imgs.map((m, i) => `<item id="i${i}" href="${m.name}" media-type="${m.type}"${m.cover ? ' properties="cover-image"' : ''}/>`).join('')}</manifest><spine>${o.chapters.map((_, i) => `<itemref idref="c${i}"/>`).join('')}</spine></package>` },
    { name: 'book/nav.xhtml', data: page('Contents', `<nav epub:type="toc"><h1>Contents</h1><ol>${o.chapters.map((c, i) => `<li><a href="c${i}.xhtml">${esc(c.title)}</a></li>`).join('')}</ol></nav>`) },
    ...o.chapters.map((c, i) => ({ name: `book/c${i}.xhtml`, data: page(c.title, c.body) })), ...imgs.map((m) => ({ name: `book/${m.name}`, data: m.data })),
  ]);
}

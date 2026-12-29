import workerUrl from 'worker:../../../../node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs';
import type { PartText, PdfBook, Place, TocItem } from './types';

let lib: Promise<typeof import('pdfjs-dist/legacy/build/pdf.mjs')> | null = null;
export const pdfjs = () => (lib ||= import('pdfjs-dist/legacy/build/pdf.mjs').then((p) => { p.GlobalWorkerOptions.workerSrc = workerUrl; return p; }, (e) => { lib = null; throw e; }));
const odd = (t: string) => t.length < 3 || /^(untitled|microsoft (word|powerpoint)|slide 1|document\d*|title)\b/i.test(t) || /\.(docx?|pptx?|indd|qxd|tex|dvi|pdf|rtf|odt|cdr|ai)$/i.test(t);
export interface PdfOpen { url: string; fallback: string; password?: (wrong: boolean) => Promise<string | null>; light?: boolean }

export async function openPdf(o: PdfOpen): Promise<PdfBook> {
  const p = await pdfjs(); const at = (d: string) => `${location.origin}/pdfjs/${d}/`; let gaveUp = false;
  const task = p.getDocument({ url: new URL(o.url, location.href).href, cMapUrl: at('cmaps'), standardFontDataUrl: at('standard_fonts'), wasmUrl: at('wasm'), iccUrl: at('iccs'), enableXfa: false, verbosity: 0, disableAutoFetch: !!o.light, disableStream: !!o.light, disableWorkerRendering: true });
  task.onPassword = (update: (p: string | Error) => void, why: number) => { if (!o.password) { gaveUp = true; task.destroy(); return; } o.password(why === p.PasswordResponses.INCORRECT_PASSWORD).then((w) => { if (w === null) { gaveUp = true; task.destroy(); } else update(w); }); };
  let doc: Awaited<typeof task.promise>;
  try { doc = await task.promise; } catch (e: any) { if (gaveUp || e?.name === 'PasswordException') throw Object.assign(new Error('This PDF is locked with a password.'), { code: 'password' }); if (e?.name === 'InvalidPDFException') throw new Error('This file is damaged or is not a PDF.'); throw e; }
  const meta: any = await doc.getMetadata().catch(() => null); const said = String(meta?.info?.Title || '').trim(); const n = doc.numPages; const texts = new Map<number, Promise<PartText>>();
  const sizes: ([number, number] | undefined)[] = new Array(n); const first = (await doc.getPage(1)).getViewport({ scale: 1 }); sizes[0] = [first.width, first.height];
  const resolveDest = async (dest: any): Promise<Place | null> => {
    try { const d = typeof dest === 'string' ? await doc.getDestination(dest) : dest; if (!Array.isArray(d)) return null; const part = typeof d[0] === 'number' ? d[0] : await doc.getPageIndex(d[0]); const how = d[1]?.name; const top = how === 'XYZ' ? d[3] : /^FitB?H$/.test(how) ? d[2] : how === 'FitR' ? d[5] : null; if (typeof top !== 'number') return { part, frac: 0 }; const v = (await doc.getPage(part + 1)).getViewport({ scale: 1 }); return { part, frac: Math.min(0.98, Math.max(0, v.convertToViewportPoint(0, top)[1] / v.height)) }; } catch { return null; }
  };
  const book: PdfBook = {
    kind: 'pdf', doc, sizes, parts: n, weights: new Array(n).fill(1), toc: [], resolveDest, labels: null,
    info: { title: odd(said) ? o.fallback : said, author: String(meta?.info?.Author || '').trim(), pages: n, about: String(meta?.info?.Subject || '').trim() || undefined },
    text: (i) => { let t = texts.get(i); if (!t) { t = doc.getPage(i + 1).then((pg) => pg.getTextContent()).then((c) => { const map: [number, number][] = []; let raw = ''; let s = ''; for (const it of c.items as any[]) { if (it.str === undefined) continue; if (it.str) { map.push([s.length, raw.length]); s += it.str; raw += it.str; } if (it.hasEOL && s) { if (/\p{Ll}-$/u.test(s)) s += '\u00ad'; else s += '\n'; } } return { raw, s, map }; }); texts.set(i, t); t.catch(() => texts.delete(i)); } return t; },
    close: () => { task.destroy().catch(() => {}); },
  };
  if (!o.light) {
    const l = await doc.getPageLabels().catch(() => null); if (l && l.some((x, i) => x !== String(i + 1))) book.labels = l;
    const outline = await doc.getOutline().catch(() => null); const flat: { it: any; depth: number }[] = []; const go = (l: any[], depth: number) => { for (const it of l) { flat.push({ it, depth }); if (it.items?.length) go(it.items, depth + 1); } }; if (outline) go(outline, 0);
    const places = await Promise.all(flat.slice(0, 3000).map(({ it }) => (it.dest ? resolveDest(it.dest) : null))); book.toc = flat.slice(0, 3000).flatMap(({ it, depth }, i): TocItem[] => (places[i] ? [{ label: String(it.title || '').trim() || 'Untitled', part: places[i]!.part, frac: places[i]!.frac, depth }] : []));
  }
  return book;
}
/** The first page as a small picture. */
export async function pdfCover(book: PdfBook, width: number, part = 0): Promise<HTMLCanvasElement> {
  const pg = await book.doc.getPage(part + 1); const one = pg.getViewport({ scale: 1 }); const v = pg.getViewport({ scale: width / one.width }); const c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height); await pg.render({ canvas: c, viewport: v }).promise; return c;
}

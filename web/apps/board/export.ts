// Boards as pictures: PNG, SVG, and the small previews in lists. The same drawing code as on the screen.
import { files } from '@rt/sdk';
import { DAY, type Look } from './colours';
import { drawItem, wordsLaid, type Env } from './draw';
import { grow, straightBox, touch, union, isBox, type Box, type Item, type Link } from './model';
import { CanvasPainter, SvgPainter, type Painter } from './painter';
import { wayOf, type Way } from './route';
import { FAMILY, fontOf } from './text';

type Pic = { el: CanvasImageSource; url: string };
function scene(items: Item[], look: Look, pics: Map<string, Pic | 'gone'>, bare = false) {
  const map = new Map(items.map((i) => [i.id, i])), ways = new Map<string, Way>();
  const way = (l: Link) => { let w = ways.get(l.id); if (!w) ways.set(l.id, (w = wayOf(l, (i) => map.get(i), (near) => items.filter((i) => isBox(i) && i.type !== 'frame' && i.type !== 'text' && i.id !== l.a.id && i.id !== l.b.id).map(straightBox).filter((b) => touch(b, near))))); return w; };
  const env: Env = { look, way, bare, picture: (it) => pics.get(it.file) ?? 'waiting' };
  const sorted = items.slice().sort((a, b) => (a.type === 'frame' ? 0 : 1) - (b.type === 'frame' ? 0 : 1) || a.z - b.z);
  const box = (i: Item): Box => { if (i.type !== 'link') return i.type === 'frame' && !bare ? { ...straightBox(i), y: i.y - 28, h: i.h + 28 } : straightBox(i); const w = way(i), l = wordsLaid(i); return l ? union([w.box, { x: w.mid.x - l.w / 2, y: w.mid.y - l.h / 2, w: l.w, h: l.h }])! : w.box; };
  const draw = (p: Painter, only?: Box) => { for (const i of sorted) { if (only && !touch(grow(box(i), 20), only)) continue; drawItem(p, i, env); if (i.type === 'frame' && !bare) p.line(i.title, i.x + 1, i.y - 25, fontOf({ font: 'slab' }, 14), look.ink2); } };
  return { draw, box: union(items.map(box)) };
}
export async function loadPictures(items: Item[], asData = false): Promise<Map<string, Pic | 'gone'>> {
  const out = new Map<string, Pic | 'gone'>();
  await Promise.all([...new Set(items.flatMap((i) => (i.type === 'image' ? [i.file] : [])))].map(async (id) => {
    try {
      const url = asData ? await dataUrl(await files.readBlob(id)) : files.url(id), el = new Image();
      el.src = url; await el.decode(); out.set(id, { el, url });
    } catch { out.set(id, 'gone'); }
  }));
  return out;
}
const dataUrl = (b: Blob) => new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => bad(r.error); r.readAsDataURL(b); });

/** Draws into a canvas of a fixed size, as large as fits. */
export function miniature(canvas: HTMLCanvasElement, items: Item[], look: Look, o: { box?: Box; pics?: Map<string, Pic | 'gone'>; pad?: number; bare?: boolean } = {}) {
  const d = Math.min(2, window.devicePixelRatio || 1), W = canvas.clientWidth, H = canvas.clientHeight;
  if (!W || !H) return;
  canvas.width = W * d; canvas.height = H * d;
  const c = canvas.getContext('2d')!, s = scene(items, look, o.pics ?? new Map(), o.bare), b = o.box ?? s.box, pad = o.pad ?? 10;
  c.fillStyle = look.paper; c.fillRect(0, 0, canvas.width, canvas.height);
  if (!b) return;
  const z = Math.min((W - 2 * pad) / Math.max(1, b.w), (H - 2 * pad) / Math.max(1, b.h), 1);
  c.setTransform(d * z, 0, 0, d * z, (W / 2 - (b.x + b.w / 2) * z) * d, (H / 2 - (b.y + b.h / 2) * z) * d);
  s.draw(new CanvasPainter(c, z), o.box ? grow(o.box, 4) : undefined);
}

export interface Ask { items: Item[]; box?: Box; scale: number; paper: boolean; look?: Look; bare?: boolean }
const paddedBox = (a: Ask, b: Box | null): Box => (a.box ? a.box : grow(b ?? { x: 0, y: 0, w: 100, h: 100 }, 24));
export async function toPng(a: Ask): Promise<Blob> {
  const look = a.look ?? DAY, s = scene(a.items, look, await loadPictures(a.items), a.bare), b = paddedBox(a, s.box);
  // Browsers refuse very large canvases: go down to what they take.
  const z = Math.min(a.scale, 12000 / b.w, 12000 / b.h, Math.sqrt(9e7 / (b.w * b.h)));
  const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(b.w * z)); cv.height = Math.max(1, Math.round(b.h * z));
  const c = cv.getContext('2d')!;
  if (a.paper) { c.fillStyle = look.paper; c.fillRect(0, 0, cv.width, cv.height); }
  c.setTransform(z, 0, 0, z, -b.x * z, -b.y * z);
  s.draw(new CanvasPainter(c, Math.max(z, 1)), b);
  return new Promise((ok, bad) => cv.toBlob((x) => (x ? ok(x) : bad(new Error('The picture could not be made.'))), 'image/png'));
}
export async function toSvg(a: Ask): Promise<string> {
  const look = a.look ?? DAY, s = scene(a.items, look, await loadPictures(a.items, true), a.bare), b = paddedBox(a, s.box), p = new SvgPainter();
  s.draw(p, b);
  const f = (v: number) => Math.round(v * 100) / 100, body = p.out.join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(b.x)} ${f(b.y)} ${f(b.w)} ${f(b.h)}" width="${f(b.w * a.scale)}" height="${f(b.h * a.scale)}">\n<defs>${await fontRules(body)}${p.defs.join('')}</defs>\n${a.paper ? `<rect x="${f(b.x)}" y="${f(b.y)}" width="${f(b.w)}" height="${f(b.h)}" fill="${look.paper}"/>\n` : ''}${body}\n</svg>\n`;
}
/** The letters go into the file, so that it looks the same on any machine. */
async function fontRules(body: string): Promise<string> {
  const want = Object.values(FAMILY).map((v) => v.split(',')[0].replace(/'/g, '')).filter((n) => body.includes(n)), out: string[] = [];
  const walk = async (rules: CSSRuleList) => {
    for (const r of rules) {
      if (r instanceof CSSImportRule && r.styleSheet) { await walk(r.styleSheet.cssRules); continue; }
      if (!(r instanceof CSSFontFaceRule)) continue;
      const fam = r.style.getPropertyValue('font-family').replace(/["']/g, ''), range = r.style.getPropertyValue('unicode-range');
      if (!want.includes(fam) || (range && !/U\+0{0,3}0?-?0*FF|U\+0-FF|U\+0000-00FF/i.test(range))) continue;
      if (r.style.getPropertyValue('font-style') === 'italic' && !body.includes('font-style="italic"')) continue;
      const src = /url\(["']?([^"')]+\.woff2)["']?\)/.exec(r.style.getPropertyValue('src'))?.[1];
      if (!src) continue;
      try { const u = await dataUrl(await (await fetch(new URL(src, r.parentStyleSheet?.href || location.href))).blob()); out.push(`@font-face{font-family:'${fam}';font-style:${r.style.getPropertyValue('font-style') || 'normal'};font-weight:${r.style.getPropertyValue('font-weight') || '400'};src:url(${u}) format('woff2')}`); } catch { /* the next best font is used */ }
    }
  };
  for (const s of document.styleSheets) { try { await walk(s.cssRules); } catch { /* not ours */ } }
  return out.length ? `<style>${out.join('')}</style>` : '';
}
export function download(name: string, data: Blob) { const a = document.createElement('a'), u = URL.createObjectURL(data); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 20000); }

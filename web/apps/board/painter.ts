// One way to draw, two results: a canvas for the screen and PNG, and SVG text for export. Both get the same calls, so they look the same.
import { cssFont, LH, baseline, type Font, type Laid } from './text';

export interface Sink { moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number): void; quadraticCurveTo(a: number, b: number, x: number, y: number): void; closePath(): void }
export interface Style { fill?: string; line?: string; w?: number; dash?: number[]; cap?: CanvasLineCap; join?: CanvasLineJoin; alpha?: number }
export type Build = (p: Sink) => void;
export interface Painter {
  /** Screen pixels per board unit. */
  readonly zoom: number;
  push(o: { x?: number; y?: number; turn?: number; cx?: number; cy?: number; alpha?: number; flipW?: number }): void;
  pop(): void;
  /** `owner` and `key` let the canvas keep the path between frames. */
  path(build: Build, s: Style, owner?: object, key?: string): void;
  box(x: number, y: number, w: number, h: number, s: Style, radius?: number): void;
  words(t: Laid, x: number, y: number, w: number, align: 'left' | 'center' | 'right', colour: string, o?: { under?: boolean; strike?: boolean }): void;
  line(text: string, x: number, y: number, font: Font, colour: string, align?: 'left' | 'center' | 'right'): void;
  image(src: { el: CanvasImageSource; url: string }, x: number, y: number, w: number, h: number, radius?: number): void;
  /** Only what is inside this box is shown until pop. */
  clip(x: number, y: number, w: number, h: number, radius?: number): void;
}
const K = 0.5522847498;
export function ellipseInto(p: Sink, cx: number, cy: number, rx: number, ry: number) {
  p.moveTo(cx + rx, cy);
  p.bezierCurveTo(cx + rx, cy + ry * K, cx + rx * K, cy + ry, cx, cy + ry); p.bezierCurveTo(cx - rx * K, cy + ry, cx - rx, cy + ry * K, cx - rx, cy);
  p.bezierCurveTo(cx - rx, cy - ry * K, cx - rx * K, cy - ry, cx, cy - ry); p.bezierCurveTo(cx + rx * K, cy - ry, cx + rx, cy - ry * K, cx + rx, cy); p.closePath();
}
export function roundInto(p: Sink, x: number, y: number, w: number, h: number, r = 0) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  if (!r) { p.moveTo(x, y); p.lineTo(x + w, y); p.lineTo(x + w, y + h); p.lineTo(x, y + h); p.closePath(); return; }
  const k = r * (1 - K);
  p.moveTo(x + r, y); p.lineTo(x + w - r, y); p.bezierCurveTo(x + w - k, y, x + w, y + k, x + w, y + r); p.lineTo(x + w, y + h - r); p.bezierCurveTo(x + w, y + h - k, x + w - k, y + h, x + w - r, y + h);
  p.lineTo(x + r, y + h); p.bezierCurveTo(x + k, y + h, x, y + h - k, x, y + h - r); p.lineTo(x, y + r); p.bezierCurveTo(x, y + k, x + k, y, x + r, y); p.closePath();
}

const kept = new WeakMap<object, Map<string, Path2D>>();
export class CanvasPainter implements Painter {
  constructor(public c: CanvasRenderingContext2D, public zoom: number) {}
  push(o: Parameters<Painter['push']>[0]) {
    const c = this.c;
    c.save();
    if (o.alpha !== undefined && o.alpha !== 1) c.globalAlpha *= o.alpha;
    if (o.x || o.y) c.translate(o.x ?? 0, o.y ?? 0);
    if (o.turn) { c.translate(o.cx ?? 0, o.cy ?? 0); c.rotate((o.turn * Math.PI) / 180); c.translate(-(o.cx ?? 0), -(o.cy ?? 0)); }
    if (o.flipW) { c.translate(o.flipW, 0); c.scale(-1, 1); }
  }
  pop() { this.c.restore(); }
  path(build: Build, s: Style, owner?: object, key = '') {
    let p: Path2D | undefined;
    if (owner) {
      let m = kept.get(owner);
      if (!m) kept.set(owner, (m = new Map()));
      p = m.get(key);
      if (!p) { p = new Path2D(); build(p); m.set(key, p); }
    } else { p = new Path2D(); build(p); }
    this.ink(p, s);
  }
  private ink(p: Path2D, s: Style) {
    const c = this.c;
    const a = c.globalAlpha;
    if (s.alpha !== undefined) c.globalAlpha = a * s.alpha;
    if (s.fill && s.fill !== 'transparent') { c.fillStyle = s.fill; c.fill(p); }
    if (s.line && s.w) { c.strokeStyle = s.line; c.lineWidth = s.w; c.lineCap = s.cap ?? 'round'; c.lineJoin = s.join ?? 'round'; c.setLineDash(s.dash ?? []); c.stroke(p); }
    c.globalAlpha = a;
  }
  box(x: number, y: number, w: number, h: number, s: Style, radius = 0) {
    if (!radius && !s.line && s.fill) { const c = this.c, a = c.globalAlpha; if (s.alpha !== undefined) c.globalAlpha = a * s.alpha; c.fillStyle = s.fill; c.fillRect(x, y, w, h); c.globalAlpha = a; return; }
    this.path((p) => roundInto(p, x, y, w, h, radius), s);
  }
  clip(x: number, y: number, w: number, h: number, radius = 0) { this.c.save(); const p = new Path2D(); roundInto(p, x, y, w, h, radius); this.c.clip(p); }
  words(t: Laid, x: number, y: number, w: number, align: 'left' | 'center' | 'right', colour: string, o: { under?: boolean; strike?: boolean } = {}) {
    const c = this.c;
    c.fillStyle = colour;
    const at = (lw: number) => (align === 'center' ? x + (w - lw) / 2 : align === 'right' ? x + w - lw : x);
    // Too small to read: show where the words are.
    if (t.font.size * this.zoom < 4) {
      const a = c.globalAlpha;
      c.globalAlpha = a * 0.45;
      if (t.font.size * this.zoom > 0.8) t.lines.forEach((l, i) => { if (l.w) c.fillRect(at(l.w), y + i * t.lh + t.lh * 0.32, l.w, t.lh * 0.34); });
      c.globalAlpha = a;
      return;
    }
    c.font = t.css;
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    (c as any).textRendering = 'geometricPrecision';
    const b = baseline(t.font);
    t.lines.forEach((l, i) => {
      if (!l.t) return;
      const lx = at(l.w), ly = y + i * t.lh + b;
      c.fillText(l.t, lx, ly);
      if (o.under) c.fillRect(lx, ly + t.font.size * 0.11, l.w, Math.max(1, t.font.size * 0.06));
      if (o.strike) c.fillRect(lx, ly - t.font.size * 0.29, l.w, Math.max(1, t.font.size * 0.06));
    });
  }
  line(text: string, x: number, y: number, font: Font, colour: string, align: 'left' | 'center' | 'right' = 'left') {
    const c = this.c;
    c.font = cssFont(font); c.fillStyle = colour; c.textAlign = align; c.textBaseline = 'alphabetic';
    c.fillText(text, x, y + baseline(font));
  }
  image(src: { el: CanvasImageSource; url: string }, x: number, y: number, w: number, h: number, radius = 0) {
    if (radius) this.clip(x, y, w, h, radius);
    this.c.imageSmoothingQuality = 'high';
    this.c.drawImage(src.el, x, y, w, h);
    if (radius) this.c.restore();
  }
}

const f = (v: number) => String(Math.round(v * 100) / 100);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
class PathText implements Sink {
  d = '';
  moveTo(x: number, y: number) { this.d += `M${f(x)} ${f(y)}`; }
  lineTo(x: number, y: number) { this.d += `L${f(x)} ${f(y)}`; }
  bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number) { this.d += `C${f(a)} ${f(b)} ${f(c)} ${f(d)} ${f(x)} ${f(y)}`; }
  quadraticCurveTo(a: number, b: number, x: number, y: number) { this.d += `Q${f(a)} ${f(b)} ${f(x)} ${f(y)}`; }
  closePath() { this.d += 'Z'; }
}
export class SvgPainter implements Painter {
  zoom = 1;
  out: string[] = [];
  defs: string[] = [];
  private n = 0;
  push(o: Parameters<Painter['push']>[0]) {
    const t: string[] = [];
    if (o.x || o.y) t.push(`translate(${f(o.x ?? 0)} ${f(o.y ?? 0)})`);
    if (o.turn) t.push(`rotate(${f(o.turn)} ${f(o.cx ?? 0)} ${f(o.cy ?? 0)})`);
    if (o.flipW) t.push(`translate(${f(o.flipW)} 0) scale(-1 1)`);
    this.out.push(`<g${t.length ? ` transform="${t.join(' ')}"` : ''}${o.alpha !== undefined && o.alpha !== 1 ? ` opacity="${f(o.alpha)}"` : ''}>`);
  }
  pop() { this.out.push('</g>'); }
  private style(s: Style) {
    return `fill="${s.fill && s.fill !== 'transparent' ? s.fill : 'none'}"${s.line && s.w ? ` stroke="${s.line}" stroke-width="${f(s.w)}" stroke-linecap="${s.cap ?? 'round'}" stroke-linejoin="${s.join ?? 'round'}"${s.dash?.length ? ` stroke-dasharray="${s.dash.map(f).join(' ')}"` : ''}` : ''}${s.alpha !== undefined && s.alpha !== 1 ? ` opacity="${f(s.alpha)}"` : ''}`;
  }
  path(build: Build, s: Style) { const p = new PathText(); build(p); this.out.push(`<path d="${p.d}" ${this.style(s)}/>`); }
  box(x: number, y: number, w: number, h: number, s: Style, radius = 0) { this.out.push(`<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"${radius ? ` rx="${f(radius)}"` : ''} ${this.style(s)}/>`); }
  clip(x: number, y: number, w: number, h: number, radius = 0) {
    const id = `c${++this.n}`;
    this.defs.push(`<clipPath id="${id}"><rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"${radius ? ` rx="${f(radius)}"` : ''}/></clipPath>`);
    this.out.push(`<g clip-path="url(#${id})">`);
  }
  words(t: Laid, x: number, y: number, w: number, align: 'left' | 'center' | 'right', colour: string, o: { under?: boolean; strike?: boolean } = {}) {
    const ax = align === 'center' ? x + w / 2 : align === 'right' ? x + w : x, b = baseline(t.font);
    const deco = [o.under && 'underline', o.strike && 'line-through'].filter(Boolean).join(' ');
    this.out.push(`<text xml:space="preserve" font-family="${esc(t.font.family.replace(/"/g, "'"))}" font-size="${f(t.font.size)}" font-weight="${t.font.weight}"${t.font.italic ? ' font-style="italic"' : ''} fill="${colour}" text-anchor="${align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start'}"${deco ? ` text-decoration="${deco}"` : ''}>${t.lines.map((l, i) => (l.t ? `<tspan x="${f(ax)}" y="${f(y + i * t.lh + b)}">${esc(l.t)}</tspan>` : '')).join('')}</text>`);
  }
  line(text: string, x: number, y: number, font: Font, colour: string, align: 'left' | 'center' | 'right' = 'left') {
    this.out.push(`<text font-family="${esc(font.family)}" font-size="${f(font.size)}" font-weight="${font.weight}" fill="${colour}" x="${f(x)}" y="${f(y + baseline(font))}" text-anchor="${align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start'}">${esc(text)}</text>`);
  }
  image(src: { url: string }, x: number, y: number, w: number, h: number, radius = 0) {
    if (radius) this.clip(x, y, w, h, radius);
    this.out.push(`<image href="${esc(src.url)}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" preserveAspectRatio="none"/>`);
    if (radius) this.pop();
  }
}
export { LH };

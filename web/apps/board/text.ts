// Words on the board: measuring and breaking lines exactly as the text box over the board does it.
import type { TextLook } from './model';

export const FAMILY = {
  ui: "'Atkinson Hyperlegible Next Variable', 'Atkinson Hyperlegible Next', system-ui, sans-serif",
  slab: "'Zilla Slab', Rockwell, Georgia, serif",
  mono: "'Atkinson Hyperlegible Mono Variable', 'Atkinson Hyperlegible Mono', ui-monospace, monospace",
} as const;
export const LH = 1.3;
export interface Font { size: number; weight: number; italic: boolean; family: string }
export const fontOf = (t: TextLook, size: number): Font => ({ size, weight: t.font === 'slab' ? (t.bold ? 700 : 600) : t.bold ? 700 : 400, italic: !!t.italic, family: FAMILY[t.font ?? 'ui'] });
export const cssFont = (f: Font) => `${f.italic ? 'italic ' : ''}${f.weight} ${f.size}px ${f.family}`;

let ctx: CanvasRenderingContext2D | null = null;
let fontNow = '';
const pen = () => { if (!ctx) { ctx = document.createElement('canvas').getContext('2d')!; (ctx as any).textRendering = 'geometricPrecision'; } return ctx; };
const widths = new Map<string, Map<string, number>>();
export const forgetWidths = () => { widths.clear(); metrics.clear(); fontNow = ''; };
export function widthOf(s: string, font: string): number {
  if (!s) return 0;
  let m = widths.get(font);
  if (!m) widths.set(font, (m = new Map()));
  let w = m.get(s);
  if (w === undefined) {
    const c = pen();
    if (fontNow !== font) { c.font = font; fontNow = font; }
    w = c.measureText(s).width;
    if (m.size > 8000) m.clear();
    m.set(s, w);
  }
  return w;
}
const metrics = new Map<string, number>();
/** From the top of a line box to its baseline, as a browser places it. */
export function baseline(f: Font): number {
  const key = cssFont(f);
  let b = metrics.get(key);
  if (b === undefined) {
    const c = pen();
    c.font = key; fontNow = key;
    const m = c.measureText('Hg');
    const up = m.fontBoundingBoxAscent ?? f.size * 0.95, down = m.fontBoundingBoxDescent ?? f.size * 0.25;
    b = (f.size * LH - (up + down)) / 2 + up;
    metrics.set(key, b);
  }
  return b;
}

const CJK = /[\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF]/;
/** Pieces that stay together; a piece keeps the blanks after it. */
function pieces(line: string): string[] {
  const out: string[] = [];
  for (const m of line.match(/\s+|[^\s]+\s*/g) ?? []) {
    if (/^\S+-\S/.test(m) || CJK.test(m)) {
      let cur = '';
      for (const ch of m) {
        if (cur && CJK.test(ch)) { out.push(cur); cur = ''; }
        cur += ch;
        if (CJK.test(ch) || (ch === '-' && /[^\s-]-$/.test(cur) && !/^\d/.test(cur))) { out.push(cur); cur = ''; }
      }
      if (cur) { if (/^\s+$/.test(cur) && out.length) out[out.length - 1] += cur; else out.push(cur); }
    } else out.push(m);
  }
  return out;
}
export interface Laid { lines: { t: string; w: number }[]; w: number; h: number; lh: number; font: Font; css: string; /** a word had to be cut */ cut: boolean }
export function lay(text: string, font: Font, max: number): Laid {
  const css = cssFont(font), lh = font.size * LH;
  const lines: { t: string; w: number }[] = [];
  let cut = false, wide = 0;
  const push = (t: string) => { const s = t.replace(/\s+$/, ''); const w = widthOf(s, css); if (w > wide) wide = w; lines.push({ t: s, w }); };
  for (const para of text.split('\n')) {
    if (max === Infinity || widthOf(para, css) <= max) { push(para); continue; }
    let cur = '';
    for (const p of pieces(para)) {
      if (widthOf((cur + p).replace(/\s+$/, ''), css) <= max) { cur += p; continue; }
      if (cur) { push(cur); cur = ''; }
      if (widthOf(p.replace(/\s+$/, ''), css) <= max) { cur = p; continue; }
      cut = true;
      for (const ch of p) {
        if (cur && widthOf(cur + ch, css) > max) { push(cur); cur = ''; }
        cur += ch;
      }
    }
    push(cur);
  }
  return { lines, w: wide, h: lines.length * lh, lh, font, css, cut };
}
const STEPS = [32, 28, 24, 21, 18, 16, 14, 12, 11];
/** The largest size at which the words fit the note without cutting one. */
export function fit(text: string, look: TextLook, w: number, h: number): Laid {
  let last: Laid | null = null;
  const top = Math.max(28, Math.min(72, h / 4.4));
  const steps = [...(top > 40 ? [Math.round(top), 48, 40] : top > 32 ? [40] : []), ...STEPS].filter((s) => s <= top + 0.5);
  for (const s of steps) {
    last = lay(text, fontOf(look, s), w);
    if (last.h <= h && !last.cut) return last;
  }
  return last!;
}

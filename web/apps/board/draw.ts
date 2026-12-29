// How every kind of item looks. Uses only the Painter, so screen, PNG and SVG agree.
import type { Box, Cap, Dash, Item, Link, Pt, Shape, ShapeKind, TableItem, TextLook } from './model';
import { mid, textBox } from './model';
import { type Look, inkOn, paint, PAPERS } from './colours';
import { centreInto, outlineInto } from './ink';
import { ellipseInto, roundInto, type Painter, type Sink } from './painter';
import { curveAt, type Way } from './route';
import { fit, fontOf, lay, type Laid } from './text';

export interface Env {
  look: Look;
  way(l: Link): Way;
  picture(it: { file: string }): { el: CanvasImageSource; url: string } | 'waiting' | 'gone';
  /** Words of this item are in the text box right now. */
  typing?: { id: string; cell?: [number, number] } | null;
  icon?(name: string): string;
  /** Frames show a title outside the drawing of a show. */
  bare?: boolean;
}

/* ---- words ---- */

const laid = new WeakMap<object, Laid>();
export const forgetLaid = (it: object) => laid.delete(it);
export let layoutRound = 0;
let round = new WeakMap<object, number>();
/** Fonts have arrived: measure everything again. */
export const relayout = () => { layoutRound++; round = new WeakMap(); };
export function wordsLaid(it: Item): Laid | null {
  if (it.type === 'link') { if (!it.text) return null; }
  else if (it.type !== 'note' && it.type !== 'text' && it.type !== 'shape') return null;
  if (round.get(it) === layoutRound) return laid.get(it)!;
  let l: Laid;
  if (it.type === 'link') l = lay(it.text, fontOf(it, it.size ?? 14), 220);
  else {
    const b = textBox(it);
    if (it.type === 'note') l = it.size ? lay(it.text, fontOf(it, it.size), b.w) : fit(it.text, it, b.w, b.h);
    else l = lay(it.text, fontOf(it, it.size ?? (it.type === 'text' ? 20 : 16)), it.type === 'text' && it.auto ? Infinity : b.w);
  }
  laid.set(it, l); round.set(it, layoutRound);
  return l;
}
export const alignOf = (it: Item): 'left' | 'center' | 'right' => ('align' in it && (it as TextLook).align) || (it.type === 'shape' || it.type === 'link' ? 'center' : 'left');
export const valignOf = (it: Item): 'top' | 'middle' | 'bottom' => ('valign' in it && (it as TextLook).valign) || (it.type === 'shape' ? 'middle' : 'top');
/** Where the words start, inside the item's box. */
export function wordsAt(it: Item, h: number): { x: number; y: number; w: number } {
  const b = textBox(it), v = valignOf(it);
  return { x: b.x, w: b.w, y: b.y + (v === 'middle' ? Math.max(0, (b.h - h) / 2) : v === 'bottom' ? Math.max(0, b.h - h) : 0) };
}
export function wordsColour(it: Item, look: Look): string {
  if (it.type === 'note' || it.type === 'shape') return inkOn(it.fill, it.ink, look);
  if (it.type === 'text') return paint(it.ink ?? 'ink', look);
  return look.ink;
}

/* ---- shapes ---- */

export function shapeInto(p: Sink, kind: ShapeKind, w: number, h: number) {
  const poly = (...v: number[]) => { p.moveTo(v[0], v[1]); for (let i = 2; i < v.length; i += 2) p.lineTo(v[i], v[i + 1]); p.closePath(); };
  switch (kind) {
    case 'rect': return roundInto(p, 0, 0, w, h, 3);
    case 'round': return roundInto(p, 0, 0, w, h, Math.min(w, h) / 2);
    case 'ellipse': return ellipseInto(p, w / 2, h / 2, w / 2, h / 2);
    case 'diamond': return poly(w / 2, 0, w, h / 2, w / 2, h, 0, h / 2);
    case 'triangle': return poly(w / 2, 0, w, h, 0, h);
    case 'hexagon': { const k = Math.min(w * 0.18, h * 0.5); return poly(k, 0, w - k, 0, w, h / 2, w - k, h, k, h, 0, h / 2); }
    case 'slant': { const k = Math.min(w * 0.16, 40); return poly(k, 0, w, 0, w - k, h, 0, h); }
    case 'chevron': { const k = Math.min(w * 0.18, h * 0.5); return poly(0, 0, w - k, 0, w, h / 2, w - k, h, 0, h, k, h / 2); }
    case 'star': { const v: number[] = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.42 : 1; v.push(w / 2 + ((Math.cos(a) * r) / 0.951) * (w / 2), ((1 + Math.sin(a) * r) / 1.809) * h); } return poly(...v); }
    case 'drum': {
      const r = Math.min(h * 0.12, 18), k = 0.5522847498;
      p.moveTo(0, r); p.bezierCurveTo(0, r - r * k, w / 2 - (w / 2) * k, 0, w / 2, 0); p.bezierCurveTo(w / 2 + (w / 2) * k, 0, w, r - r * k, w, r); p.lineTo(w, h - r);
      p.bezierCurveTo(w, h - r + r * k, w / 2 + (w / 2) * k, h, w / 2, h); p.bezierCurveTo(w / 2 - (w / 2) * k, h, 0, h - r + r * k, 0, h - r); p.closePath(); return;
    }
    case 'speech': { const b = h * 0.8, r = Math.min(10, w / 4, b / 4); p.moveTo(r, 0); p.lineTo(w - r, 0); p.quadraticCurveTo(w, 0, w, r); p.lineTo(w, b - r); p.quadraticCurveTo(w, b, w - r, b); p.lineTo(w * 0.42, b); p.lineTo(w * 0.2, h); p.lineTo(w * 0.24, b); p.lineTo(r, b); p.quadraticCurveTo(0, b, 0, b - r); p.lineTo(0, r); p.quadraticCurveTo(0, 0, r, 0); p.closePath(); return; }
    case 'cloud': {
      const c = (a: number, b: number, d: number, e: number, x: number, y: number) => p.bezierCurveTo(a * w, b * h, d * w, e * h, x * w, y * h);
      p.moveTo(0.24 * w, 0.92 * h); c(0.08, 0.95, 0, 0.82, 0.02, 0.68); c(0.03, 0.54, 0.1, 0.46, 0.18, 0.45); c(0.14, 0.2, 0.34, 0.08, 0.47, 0.2); c(0.55, -0.04, 0.84, 0.02, 0.83, 0.34); c(0.96, 0.36, 1.02, 0.54, 0.99, 0.68); c(0.97, 0.84, 0.87, 0.95, 0.74, 0.92); p.closePath();
    }
  }
}
export const dashOf = (d: Dash | undefined, w: number): number[] | undefined => (d === 'dashed' ? [w * 3.2 + 3, w * 2.4 + 4] : d === 'dotted' ? [0.01, w * 2.2 + 2] : undefined);

/* ---- connectors ---- */

export const capLength = (c: Cap, sw: number) => (c === 'solid' ? 7 + sw * 2.6 : c === 'dot' ? 3 + sw * 1.6 : 0);
export function linkInto(p: Sink, l: Link, w: Way) {
  // Stop the line inside a filled head, so that its end does not stick out.
  const cutA = capLength(l.capA, l.sw) * 0.7, cutB = capLength(l.capB, l.sw) * 0.7;
  const pull = (e: Pt, d: Pt, by: number): Pt => ({ x: e.x - d.x * by, y: e.y - d.y * by });
  const pts = w.pts.slice();
  pts[0] = pull(pts[0], w.da, cutA); pts[pts.length - 1] = pull(pts[pts.length - 1], w.db, cutB);
  p.moveTo(pts[0].x, pts[0].y);
  if (w.kind === 'curve') { p.bezierCurveTo(pts[1].x, pts[1].y, pts[2].x, pts[2].y, pts[3].x, pts[3].y); return; }
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1], r = Math.min(8, Math.hypot(a.x - b.x, a.y - b.y) / 2, Math.hypot(c.x - b.x, c.y - b.y) / 2);
    const ua = { x: Math.sign(a.x - b.x), y: Math.sign(a.y - b.y) }, uc = { x: Math.sign(c.x - b.x), y: Math.sign(c.y - b.y) };
    p.lineTo(b.x + ua.x * r, b.y + ua.y * r); p.quadraticCurveTo(b.x, b.y, b.x + uc.x * r, b.y + uc.y * r);
  }
  const z = pts[pts.length - 1];
  p.lineTo(z.x, z.y);
}
/** `d` points out of the line, the way the head looks. */
function head(p: Painter, cap: Cap, at: Pt, d: Pt, sw: number, colour: string) {
  if (cap === 'none') return;
  const n = { x: -d.y, y: d.x }, on = (along: number, side: number): Pt => ({ x: at.x - d.x * along + n.x * side, y: at.y - d.y * along + n.y * side });
  const L = 7 + sw * 2.6, W = 4 + sw * 1.5;
  if (cap === 'dot') { const r = 2 + sw * 1.1; const c = on(r, 0); p.path((s) => ellipseInto(s, c.x, c.y, r, r), { fill: colour }); return; }
  if (cap === 'solid') { const a = on(L, W), b = on(L, -W), t = on(sw * 0.4, 0); p.path((s) => { s.moveTo(t.x, t.y); s.lineTo(a.x, a.y); s.lineTo(b.x, b.y); s.closePath(); }, { fill: colour, line: colour, w: Math.min(sw, 2) * 0.6 }); return; }
  if (cap === 'bar') { const a = on(1, W + 1), b = on(1, -W - 1); p.path((s) => { s.moveTo(a.x, a.y); s.lineTo(b.x, b.y); }, { line: colour, w: sw }); return; }
  if (cap === 'many') { const t = on(L, 0), a = on(0, W), b = on(0, -W); p.path((s) => { s.moveTo(a.x, a.y); s.lineTo(t.x, t.y); s.lineTo(b.x, b.y); }, { line: colour, w: sw }); return; }
  const a = on(L, W), b = on(L, -W), t = on(sw * 0.5, 0);
  p.path((s) => { s.moveTo(a.x, a.y); s.lineTo(t.x, t.y); s.lineTo(b.x, b.y); }, { line: colour, w: sw });
}

/* ---- tables ---- */

export const CELL = { x: 10, y: 7 };
export const cellFont = (t: TableItem, r: number, c: number) => fontOf({ bold: t.cells[r][c].bold || (t.head && r === 0) }, t.size ?? 14);
const cellLaid = new WeakMap<object, { k: string; l: Laid }>();
export function layCell(t: TableItem, r: number, c: number): Laid {
  const cell = t.cells[r][c], font = cellFont(t, r, c), k = `${t.cols[c]}|${font.size}|${font.weight}|${layoutRound}`;
  const had = cellLaid.get(cell);
  if (had?.k === k) return had.l;
  const l = lay(cell.t, font, Math.max(10, t.cols[c] - 2 * CELL.x));
  cellLaid.set(cell, { k, l });
  return l;
}
/** Rows as high as their words need. Gives the same table back when nothing changes. */
export function fitTable(t: TableItem): TableItem {
  const rows = t.rows.map((h, r) => Math.max(h, ...t.cols.map((_, c) => layCell(t, r, c).h + 2 * CELL.y)));
  const w = t.cols.reduce((a, b) => a + b, 0), h = rows.reduce((a, b) => a + b, 0);
  if (t.w === w && t.h === h && rows.every((v, i) => v === t.rows[i])) return t;
  return { ...t, rows, w, h };
}

/* ---- all of it ---- */

const FOLD = 16;
/** The colour in the shade: under the fold of a note. */
const shade = (hex: string, by: number) => { const n = parseInt(hex.slice(1), 16); const k = (v: number) => Math.round(v * (1 - by)); return `rgb(${k(n >> 16)},${k((n >> 8) & 255)},${k(n & 255)})`; };

export function drawItem(p: Painter, it: Item, env: Env) {
  const { look } = env, typing = env.typing?.id === it.id;
  if (it.type === 'link') {
    const w = env.way(it), colour = paint(it.line, look);
    const o = it.o ?? 1;
    if (o !== 1) p.push({ alpha: o });
    p.path((s) => linkInto(s, it, w), { line: colour, w: it.sw, dash: dashOf(it.dash, it.sw) }, w, `${it.capA}${it.capB}${it.sw}`);
    head(p, it.capA, w.pts[0], w.da, it.sw, colour);
    head(p, it.capB, w.pts[w.pts.length - 1], w.db, it.sw, colour);
    const l = !typing ? wordsLaid(it) : null;
    if (l) { p.box(w.mid.x - l.w / 2 - 6, w.mid.y - l.h / 2 - 2, l.w + 12, l.h + 4, { fill: look.paper }, 4); p.words(l, w.mid.x - l.w / 2, w.mid.y - l.h / 2, l.w, 'center', it.line === 'ink' ? look.ink : colour); }
    if (o !== 1) p.pop();
    return;
  }
  p.push({ x: it.x, y: it.y, turn: it.r, cx: it.w / 2, cy: it.h / 2, alpha: it.o, flipW: undefined });
  switch (it.type) {
    case 'note': {
      const { w, h } = it, fill = paint(it.fill, look), k = Math.min(FOLD, w / 4, h / 4);
      const sheet = (s: Sink) => { s.moveTo(0, 0); s.lineTo(w, 0); s.lineTo(w, h - k); s.lineTo(w - k, h); s.lineTo(0, h); s.closePath(); };
      if (p.zoom > 0.25) {
        const dark = look.dark ? '#000000' : '#5A2A36';
        p.path((s) => { s.moveTo(3, 4); s.lineTo(w + 3, 4); s.lineTo(w + 3, h - k + 4); s.lineTo(w - k + 4, h + 5); s.lineTo(4, h + 4); s.closePath(); }, { fill: dark, alpha: look.dark ? 0.3 : 0.1 }, it, 'shadow');
        p.path((s) => { s.moveTo(1, 1); s.lineTo(w + 1.2, 1); s.lineTo(w + 1.2, h - k + 1.5); s.lineTo(w - k + 1.5, h + 1.8); s.lineTo(1, h + 1.8); s.closePath(); }, { fill: dark, alpha: look.dark ? 0.35 : 0.14 }, it, 'edge');
      }
      p.path(sheet, { fill }, it, 'sheet');
      p.path((s) => { s.moveTo(w, h - k); s.lineTo(w - k, h); s.lineTo(w - k, h - k); s.closePath(); }, { fill: fill[0] === '#' ? shade(fill, look.dark ? 0.16 : 0.11) : fill }, it, 'fold');
      break;
    }
    case 'shape': {
      const s: Shape = it;
      p.path((k) => shapeInto(k, s.kind, s.w, s.h), { fill: paint(s.fill, look, 'none'), line: s.line === 'none' ? undefined : paint(s.line, look), w: s.sw, dash: dashOf(s.dash, s.sw), join: s.kind === 'star' ? 'round' : 'round' }, it, 'shape');
      if (s.kind === 'drum' && s.line !== 'none') { const r = Math.min(s.h * 0.12, 18), k = 0.5522847498, w = s.w; p.path((q) => { q.moveTo(0, r); q.bezierCurveTo(0, r + r * k, w / 2 - (w / 2) * k, 2 * r, w / 2, 2 * r); q.bezierCurveTo(w / 2 + (w / 2) * k, 2 * r, w, r + r * k, w, r); }, { line: paint(s.line, look), w: s.sw }, it, 'rim'); }
      break;
    }
    case 'ink': {
      const colour = paint(it.line, look);
      if (it.hl) p.path((s) => centreInto(s, it.pts), { line: colour, w: it.sw, cap: 'round', alpha: look.dark ? 0.38 : 0.5 }, it, 'mid');
      else p.path((s) => outlineInto(s, it.pts, it.sw), { fill: colour }, it, `out${it.sw}`);
      break;
    }
    case 'image': {
      const pic = env.picture(it);
      if (typeof pic === 'string') {
        p.box(0, 0, it.w, it.h, { fill: look.paper2, line: look.line, w: 1 }, 3);
        if (pic === 'gone' && it.w > 90) { const l = lay(`${it.name || 'Picture'} is not in the cabinet any more`, fontOf({}, 13), it.w - 20); p.words(l, 10, (it.h - l.h) / 2, it.w - 20, 'center', look.ink2); }
      } else { if (it.flip) p.push({ flipW: it.w }); p.image(pic, 0, 0, it.w, it.h, it.radius ?? 3); if (it.flip) p.pop(); }
      break;
    }
    case 'frame': {
      const fill = it.fill === 'none' ? look.paper : paint(it.fill, look);
      p.box(0, 0, it.w, it.h, { fill: it.fill === 'none' ? (look.dark ? '#22282D' : '#FFFFFF') : fill, line: env.bare ? undefined : look.dark ? '#56616C' : '#B7C0BD', w: 1.25 }, 4);
      break;
    }
    case 'table': drawTable(p, it, env); break;
    case 'card': {
      p.box(3, 4, it.w, it.h, { fill: look.dark ? '#000000' : '#5A2A36', alpha: look.dark ? 0.3 : 0.1 }, 5);
      p.box(0, 0, it.w, it.h, { fill: look.dark ? '#2B3238' : '#FFFFFF', line: look.dark ? '#56616C' : '#B7C0BD', w: 1 }, 5);
      p.box(0, 0, 5, it.h, { fill: paint('plum', look) }, 2);
      const l = lay(it.ref.title, fontOf({ bold: true }, 15), it.w - 34), show = { ...l, lines: l.lines.slice(0, Math.max(1, Math.floor((it.h - 34) / l.lh))) };
      if (show.lines.length < l.lines.length) { const z = show.lines.length - 1; show.lines[z] = { ...show.lines[z], t: `${show.lines[z].t.slice(0, -1)}…` }; }
      p.words(show, 20, 11, it.w - 34, 'left', look.ink);
      p.line(it.note || (it.ref.type === 'file' ? 'File in the cabinet' : it.ref.type), 20, it.h - 27, fontOf({}, 12), look.ink2);
      break;
    }
  }
  if (!typing && (it.type === 'note' || it.type === 'text' || it.type === 'shape') && it.text) {
    const l = wordsLaid(it)!, at = wordsAt(it, l.h);
    p.words(l, at.x, at.y, at.w, alignOf(it), wordsColour(it, look), { under: it.under, strike: it.strike });
  }
  p.pop();
}

function drawTable(p: Painter, t: TableItem, env: Env) {
  const { look } = env, edge = look.dark ? '#6C7884' : '#8D9995';
  p.box(0, 0, t.w, t.h, { fill: look.dark ? '#262D32' : '#FFFFFF' }, 3);
  const head = paint(t.fill === 'none' ? 'p-grey' : t.fill, look);
  let y = 0;
  t.rows.forEach((h, r) => {
    let x = 0;
    t.cols.forEach((w, c) => {
      const cell = t.cells[r][c], fill = cell.fill && cell.fill !== 'none' ? cell.fill : t.head && r === 0 ? (t.fill === 'none' ? 'p-grey' : t.fill) : null;
      if (fill) p.box(x, y, w, h, { fill: t.head && r === 0 && !cell.fill ? head : paint(fill, look) });
      const typing = env.typing?.id === t.id && env.typing.cell?.[0] === r && env.typing.cell?.[1] === c;
      if (cell.t && !typing) p.words(layCell(t, r, c), x + CELL.x, y + CELL.y, w - 2 * CELL.x, cell.align ?? 'left', inkOn(fill ?? 'none', undefined, look));
      x += w;
    });
    y += h;
  });
  p.path((s) => {
    let at = 0;
    t.cols.slice(0, -1).forEach((w) => { at += w; s.moveTo(at, 0); s.lineTo(at, t.h); });
    at = 0;
    t.rows.slice(0, -1).forEach((h) => { at += h; s.moveTo(0, at); s.lineTo(t.w, at); });
  }, { line: edge, w: 1, alpha: 0.7 }, t, 'grid');
  p.box(0, 0, t.w, t.h, { line: edge, w: 1.25 }, 3);
}

export { curveAt, mid, PAPERS };
export type { Box };

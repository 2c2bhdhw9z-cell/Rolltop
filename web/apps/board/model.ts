// What a board is made of, and the plain geometry of it. No drawing and no DOM here.
import { newId } from '@rt/sdk';

export type Side = 'n' | 'e' | 's' | 'w';
export interface Pt { x: number; y: number }
export interface Box { x: number; y: number; w: number; h: number }
export interface TextLook { size?: number; bold?: boolean; italic?: boolean; under?: boolean; strike?: boolean; font?: 'ui' | 'slab' | 'mono'; align?: 'left' | 'center' | 'right'; valign?: 'top' | 'middle' | 'bottom'; ink?: string }
interface Base extends Box { id: string; z: number; /** degrees */ r?: number; lock?: boolean; /** inner group first */ g?: string[]; o?: number }
export interface Note extends Base, TextLook { type: 'note'; text: string; fill: string }
export interface TextItem extends Base, TextLook { type: 'text'; text: string; /** as wide as the words */ auto?: boolean }
export type ShapeKind = 'rect' | 'round' | 'ellipse' | 'diamond' | 'triangle' | 'hexagon' | 'slant' | 'drum' | 'star' | 'speech' | 'chevron' | 'cloud';
export interface Shape extends Base, TextLook { type: 'shape'; kind: ShapeKind; text: string; fill: string; line: string; sw: number; dash?: Dash }
export type Dash = 'solid' | 'dashed' | 'dotted';
export interface Ink extends Base { type: 'ink'; /** x, y, pressure, ... inside the box */ pts: number[]; line: string; sw: number; hl?: boolean }
export interface End { id?: string; side?: Side; x: number; y: number }
export type Cap = 'none' | 'arrow' | 'solid' | 'dot' | 'bar' | 'many';
export interface Link extends Base { type: 'link'; a: End; b: End; route: 'straight' | 'curve' | 'elbow'; line: string; sw: number; dash?: Dash; capA: Cap; capB: Cap; text: string; size?: number; bold?: boolean; italic?: boolean }
export interface Picture extends Base { type: 'image'; file: string; name: string; radius?: number; flip?: boolean; nw: number; nh: number }
export interface Frame extends Base { type: 'frame'; title: string; fill: string; /** place in the show */ n: number }
export interface Cell { t: string; fill?: string; bold?: boolean; align?: 'left' | 'center' | 'right' }
export interface TableItem extends Base { type: 'table'; cols: number[]; rows: number[]; cells: Cell[][]; head: boolean; fill: string; size?: number }
export interface Card extends Base { type: 'card'; ref: { type: string; id: string; title: string; app?: string; args?: any }; icon: string; note?: string }
export type Item = Note | TextItem | Shape | Ink | Link | Picture | Frame | TableItem | Card;
export type ItemType = Item['type'];
export type Paper = 'dots' | 'squares' | 'lines' | 'plain';
export interface BoardDoc { app: 'rolltop-board'; v: 1; paper: Paper; items: Item[] }

export const emptyBoard = (): BoardDoc => ({ app: 'rolltop-board', v: 1, paper: 'dots', items: [] });
export const id = () => newId();
const num = (v: any, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const TYPES = new Set(['note', 'text', 'shape', 'ink', 'link', 'image', 'frame', 'table', 'card']);

/** Reads a file and mends what is missing, so that one odd item never keeps a board from opening. */
export function parseBoard(text: string): BoardDoc {
  if (!text.trim()) return emptyBoard();
  const d = JSON.parse(text);
  if (!d || typeof d !== 'object' || !Array.isArray(d.items)) throw new Error('This file is not a board.');
  const seen = new Set<string>();
  const items: Item[] = [];
  d.items.forEach((raw: any, i: number) => {
    if (!raw || !TYPES.has(raw.type)) return;
    const it: any = { ...raw, x: num(raw.x, 0), y: num(raw.y, 0), w: Math.max(1, num(raw.w, 100)), h: Math.max(1, num(raw.h, 100)), z: num(raw.z, i) };
    if (typeof it.id !== 'string' || seen.has(it.id)) it.id = id();
    seen.add(it.id);
    if ('text' in it || it.type === 'note' || it.type === 'text' || it.type === 'shape' || it.type === 'link') it.text = String(it.text ?? '');
    if (it.type === 'ink' && (!Array.isArray(it.pts) || it.pts.length < 3)) return;
    if (it.type === 'link' && (!it.a || !it.b)) return;
    if (it.type === 'table') {
      if (!Array.isArray(it.cols) || !Array.isArray(it.rows) || !it.cols.length || !it.rows.length) return;
      it.cells = it.rows.map((_: any, r: number) => it.cols.map((_c: any, c: number) => ({ t: '', ...(it.cells?.[r]?.[c] ?? {}) })));
    }
    items.push(it);
  });
  return { app: 'rolltop-board', v: 1, paper: ['dots', 'squares', 'lines', 'plain'].includes(d.paper) ? d.paper : 'dots', items };
}
const short = (v: number) => Math.round(v * 100) / 100;
export function serializeBoard(d: BoardDoc): string {
  return JSON.stringify(d, (_k, v) => (typeof v === 'number' ? short(v) : v));
}

/* ---- boxes and turning ---- */

export const rad = (deg = 0) => (deg * Math.PI) / 180;
export const mid = (b: Box): Pt => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
export function turn(p: Pt, c: Pt, deg = 0): Pt {
  if (!deg) return p;
  const a = rad(deg), s = Math.sin(a), k = Math.cos(a), x = p.x - c.x, y = p.y - c.y;
  return { x: c.x + x * k - y * s, y: c.y + x * s + y * k };
}
export const corners = (b: Box & { r?: number }): Pt[] => {
  const c = mid(b);
  return [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }].map((p) => turn(p, c, b.r));
};
export function boxOf(pts: Pt[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { if (p.x < x0) x0 = p.x; if (p.y < y0) y0 = p.y; if (p.x > x1) x1 = p.x; if (p.y > y1) y1 = p.y; }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
export const straightBox = (b: Box & { r?: number }): Box => (b.r ? boxOf(corners(b)) : { x: b.x, y: b.y, w: b.w, h: b.h });
export function union(list: Box[]): Box | null {
  if (!list.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of list) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
export const grow = (b: Box, by: number): Box => ({ x: b.x - by, y: b.y - by, w: b.w + 2 * by, h: b.h + 2 * by });
export const touch = (a: Box, b: Box) => a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;
export const holds = (a: Box, b: Box) => b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;
export const inBox = (p: Pt, b: Box, by = 0) => p.x >= b.x - by && p.y >= b.y - by && p.x <= b.x + b.w + by && p.y <= b.y + b.h + by;
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** The part of a shape where words go, inside its box. */
export function textBox(it: Item): Box {
  if (it.type === 'note') return { x: 12, y: 12, w: it.w - 24, h: it.h - 24 };
  if (it.type === 'shape') {
    const { w, h } = it;
    const pad = 10;
    switch (it.kind) {
      case 'ellipse': return { x: w * 0.14, y: h * 0.14, w: w * 0.72, h: h * 0.72 };
      case 'cloud': return { x: w * 0.16, y: h * 0.24, w: w * 0.68, h: h * 0.52 };
      case 'diamond': return { x: w * 0.22, y: h * 0.22, w: w * 0.56, h: h * 0.56 };
      case 'triangle': return { x: w * 0.25, y: h * 0.45, w: w * 0.5, h: h * 0.5 };
      case 'hexagon': return { x: w * 0.14, y: pad, w: w * 0.72, h: h - 2 * pad };
      case 'slant': return { x: w * 0.16, y: pad, w: w * 0.68, h: h - 2 * pad };
      case 'chevron': return { x: w * 0.2, y: pad, w: w * 0.6, h: h - 2 * pad };
      case 'star': return { x: w * 0.28, y: h * 0.34, w: w * 0.44, h: h * 0.36 };
      case 'drum': return { x: pad, y: h * 0.26, w: w - 2 * pad, h: h * 0.64 };
      case 'speech': return { x: pad, y: pad, w: w - 2 * pad, h: h * 0.8 - 2 * pad };
      default: return { x: pad, y: pad, w: w - 2 * pad, h: h - 2 * pad };
    }
  }
  return { x: 0, y: 0, w: it.w, h: it.h };
}

/** Can the words of this item be typed into? */
export const canType = (it: Item) => it.type !== 'ink' && it.type !== 'image' && it.type !== 'card';
export const hasFill = (it: Item): it is Note | Shape | Frame | TableItem => it.type === 'note' || it.type === 'shape' || it.type === 'frame' || it.type === 'table';
export const hasLine = (it: Item): it is Shape | Ink | Link => it.type === 'shape' || it.type === 'ink' || it.type === 'link';
export const isBox = (it: Item) => it.type !== 'link' && it.type !== 'ink';
export const canTurn = (it: Item) => it.type !== 'link' && it.type !== 'frame' && it.type !== 'table';
/** Everything a person wrote on an item, for the search and for screen readers. */
export function wordsOf(it: Item): string {
  switch (it.type) {
    case 'note': case 'text': case 'shape': case 'link': return it.text;
    case 'frame': return it.title;
    case 'table': return it.cells.map((r) => r.map((c) => c.t).join(' ')).join('\n').trim();
    case 'image': return it.name;
    case 'card': return it.ref.title;
    default: return '';
  }
}
export const NAMES: Record<ItemType, string> = { note: 'Note', text: 'Text', shape: 'Shape', ink: 'Drawing', link: 'Connector', image: 'Picture', frame: 'Frame', table: 'Table', card: 'Card' };

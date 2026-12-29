// What a deck is. Everything here is plain JSON; the file on disk is JSON.stringify(deck).
import { newId } from '@rt/sdk';

/* ---- text ---- */
export interface Run { t: string; b?: 1; i?: 1; u?: 1; s?: 1; code?: 1; c?: string; hl?: string; link?: string; z?: number }
export type ListKind = 'bullet' | 'number';
export interface Para { runs: Run[]; list?: ListKind; level?: number; align?: Align }
export type Rich = Para[];
export type Align = 'left' | 'center' | 'right';
export type VAlign = 'top' | 'middle' | 'bottom';

/** Colours are either '#RRGGBB' or the name of a theme colour, which follows the theme and the slide's ground. */
export type Colour = string;
export const TOKENS = ['ink', 'muted', 'accent', 'accent2', 'soft', 'paper', 'line'] as const;
export type Token = (typeof TOKENS)[number];
export const isToken = (c: string): c is Token => (TOKENS as readonly string[]).includes(c);
export const css = (c: Colour | undefined | null, fallback = 'transparent') => (!c || c === 'none' ? fallback : isToken(c) ? `var(--d-${c})` : c);

/* ---- elements ---- */
export type Role = 'title' | 'subtitle' | 'body' | 'body2' | 'body3' | 'head' | 'head2' | 'head3' | 'quote' | 'source' | 'number' | 'caption' | 'picture' | 'picture2' | 'chart' | 'table';
export type StyleName = 'title' | 'cover' | 'section' | 'subtitle' | 'body' | 'head' | 'quote' | 'source' | 'number' | 'caption' | 'free' | 'shape' | 'foot';
export type BuildKind = 'appear' | 'fade' | 'rise' | 'wipe' | 'grow';
export interface Build { kind: BuildKind; order: number; with?: boolean; byLine?: boolean }
export interface TextLook { size?: number; font?: 'display' | 'text' | 'mono'; weight?: number; colour?: Colour; align?: Align; valign?: VAlign; lh?: number; track?: number; italic?: boolean }
interface Base {
  id: string; x: number; y: number; w: number; h: number; rot?: number; opacity?: number; group?: string; locked?: boolean; build?: Build; link?: string; alt?: string;
  /** Same key on two slides: "Carry over" moves one into the other. */
  key?: string;
  /** A slot of the layout. Without `own` its place comes from the layout and changes with it. */
  role?: Role; own?: boolean;
}
export interface TextEl extends Base { type: 'text'; text: Rich; look?: TextLook; fill?: Colour; pad?: number; style?: StyleName }
export type ShapeKind = 'rect' | 'round' | 'pill' | 'ellipse' | 'triangle' | 'right-triangle' | 'diamond' | 'hexagon' | 'star' | 'half' | 'quarter' | 'ring' | 'arrow' | 'chevron' | 'bubble' | 'tab' | 'bracket' | 'cross';
export interface ShapeEl extends Base { type: 'shape'; shape: ShapeKind; fill?: Colour; stroke?: Colour; sw?: number; dash?: 'solid' | 'dash' | 'dot'; text?: Rich; look?: TextLook }
export type LineEnd = 'none' | 'arrow' | 'dot' | 'bar';
/** From corner to corner of its box; flip chooses the other diagonal. */
export interface LineEl extends Base { type: 'line'; flip?: boolean; stroke?: Colour; sw?: number; dash?: 'solid' | 'dash' | 'dot'; from?: LineEnd; to?: LineEnd; bend?: number }
export interface ImageEl extends Base { type: 'image'; src?: { fileId: string } | { data: string }; nw?: number; nh?: number; fit?: 'cover' | 'contain'; fx?: number; fy?: number; zoom?: number; mask?: 'none' | 'round' | 'circle' | 'arch'; tint?: 'none' | 'grey' | 'duo'; flipX?: boolean; caption?: string }
export interface TableEl extends Base { type: 'table'; rows: string[][]; head?: boolean; headCol?: boolean; look?: 'rules' | 'bands' | 'grid' | 'plain'; aligns?: Align[]; widths?: number[]; size?: number; bold?: number[] }
export type ChartKind = 'bar' | 'hbar' | 'stack' | 'line' | 'area' | 'pie' | 'donut' | 'scatter' | 'dots';
export interface ChartEl extends Base { type: 'chart'; kind: ChartKind; labels: string[]; series: { name: string; values: (number | null)[] }[]; mark?: number | null; values?: boolean; legend?: boolean; grid?: boolean; unit?: string; before?: boolean; size?: number }
export interface IconEl extends Base { type: 'icon'; icon: string; colour?: Colour; sw?: number; disc?: Colour }
export type El = TextEl | ShapeEl | LineEl | ImageEl | TableEl | ChartEl | IconEl;

/* ---- slides ---- */
export type LayoutId = 'cover' | 'section' | 'points' | 'columns' | 'compare' | 'three' | 'text-picture' | 'picture' | 'pictures' | 'quote' | 'number' | 'chart' | 'table' | 'statement' | 'headline' | 'blank' | 'end';
export type Ground = 'paper' | 'panel' | 'accent';
export type TransitionKind = 'none' | 'fade' | 'push' | 'wipe' | 'cover' | 'carry';
export interface Slide {
  id: string; layout: LayoutId; els: El[]; notes: string;
  /** Leave out for the ground that belongs to the layout. */
  ground?: Ground; bg?: Colour; bgImage?: { fileId: string } | { data: string }; bgDim?: number;
  transition?: TransitionKind; hidden?: boolean; noMaster?: boolean; noArt?: boolean; after?: number;
}
export interface Deck {
  v: 1; size: 'wide' | 'classic'; theme: string; colours: string;
  /** Changes to the theme's own colours and fonts. */
  custom?: { colours?: Partial<Record<Token, string>>; display?: string; text?: string };
  foot: { text: string; number: boolean; date: boolean; cover: boolean };
  /** Things drawn on every slide. */
  master: El[];
  transition: TransitionKind;
  slides: Slide[];
  /** The name was given by the app, so it may follow the title of the first slide. */
  autoName?: boolean;
}

export const H = 720;
export const widthOf = (deck: Pick<Deck, 'size'>) => (deck.size === 'classic' ? 960 : 1280);
export const uid = () => newId().slice(0, 10);

/* ---- text helpers ---- */
export const plain = (text: string): Rich => text.split('\n').map((t) => ({ runs: t ? [{ t }] : [] }));
export const bullets = (lines: string[], list: ListKind = 'bullet'): Rich => lines.map((t) => ({ runs: t ? [{ t }] : [], list }));
export const textOf = (r: Rich | undefined) => (r ?? []).map((p) => p.runs.map((x) => x.t).join('')).join('\n');
export const isBlank = (r: Rich | undefined) => !textOf(r).trim();
export const elText = (e: El): string => e.type === 'text' || e.type === 'shape' ? textOf(e.text) : e.type === 'table' ? e.rows.map((r) => r.join(' ')).join('\n') : e.type === 'chart' ? e.labels.join(' ') : e.type === 'image' ? e.caption ?? e.alt ?? '' : '';
export function slideTitle(s: Slide): string {
  const pick = s.els.find((e) => e.role === 'title' && elText(e).trim()) ?? s.els.find((e) => e.role && ['quote', 'number', 'head', 'body'].includes(e.role) && elText(e).trim()) ?? s.els.find((e) => (e.type === 'text' || e.type === 'shape') && elText(e).trim());
  return pick ? elText(pick).trim().split('\n')[0].slice(0, 90) : '';
}
export const isEmptyEl = (e: El) => (e.type === 'text' ? isBlank(e.text) : e.type === 'image' ? !e.src : e.type === 'chart' || e.type === 'table' ? false : false);

/* ---- changing a deck, always by copy ---- */
export const mapSlide = (d: Deck, id: string, f: (s: Slide) => Slide): Deck => { let hit = false; const slides = d.slides.map((s) => { if (s.id !== id) return s; const n = f(s); if (n !== s) hit = true; return n; }); return hit ? { ...d, slides } : d; };
export const mapEls = (els: El[], ids: Iterable<string>, f: (e: any) => El): El[] => { const set = ids instanceof Set ? ids : new Set(ids); return els.map((e) => (set.has(e.id) ? f(e) : e)); };
/** A copy of elements with new ids and groups. */
export function freshEls(els: El[], o: { dx?: number; dy?: number; keepKey?: boolean } = {}): El[] {
  const groups = new Map<string, string>();
  return els.map((e) => ({ ...e, id: uid(), key: o.keepKey ? e.key ?? e.id : undefined, x: e.x + (o.dx ?? 0), y: e.y + (o.dy ?? 0), group: e.group ? groups.get(e.group) ?? (groups.set(e.group, uid()), groups.get(e.group)) : undefined }));
}
export const copySlide = (s: Slide): Slide => ({ ...s, id: uid(), els: freshEls(s.els, { keepKey: true }) });

export function parseDeck(text: string): Deck {
  let d: any = {};
  try { d = JSON.parse(text || '{}'); } catch { throw new Error('This file is not a deck that Slides can read.'); }
  if (!d || typeof d !== 'object' || (text.trim() && text.trim() !== '{}' && !Array.isArray(d.slides))) throw new Error('This file is not a deck that Slides can read.');
  return {
    v: 1, size: d.size === 'classic' ? 'classic' : 'wide', theme: d.theme || 'blotter', colours: d.colours || '', custom: d.custom,
    foot: { text: '', number: true, date: false, cover: false, ...(d.foot || {}) }, master: Array.isArray(d.master) ? d.master : [], transition: d.transition || 'fade',
    slides: (d.slides || []).map((s: any) => ({ ...s, id: s.id || uid(), layout: s.layout || 'blank', els: s.els || [], notes: s.notes || '' })), autoName: d.autoName,
  };
}
export const serializeDeck = (d: Deck) => JSON.stringify(d);

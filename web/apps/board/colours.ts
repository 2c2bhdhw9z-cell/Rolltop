// Board colours by name, so that a board made by day can be read by lamplight. A colour of one's own is kept as #RRGGBB.
import { readableOn } from '@rt/kit';

export interface Look { dark: boolean; paper: string; paper2: string; ink: string; ink2: string; line: string; accent: string; onAccent: string; brass: string }
type Pair = readonly [day: string, lamp: string, name: string];

/** For lines and words. */
export const INKS: Record<string, Pair> = {
  ink: ['#1A2338', '#E9ECEF', 'Ink'], grey: ['#6B7588', '#9AA5B1', 'Grey'], red: ['#C0302A', '#FF8F85', 'Red'], rust: ['#B9552B', '#F0A081', 'Rust'], brass: ['#A06F0C', '#E0AE4B', 'Brass'], moss: ['#55752F', '#A9C67C', 'Moss'],
  teal: ['#17736F', '#7ACFCB', 'Teal'], sky: ['#2674A4', '#8CC4EC', 'Sky'], blue: ['#2F50AE', '#9DB5FF', 'Blue'], plum: ['#7B4180', '#D6A6DA', 'Plum'], rose: ['#B53D65', '#F29DB6', 'Rose'], white: ['#FFFFFF', '#FFFFFF', 'White'],
};
/** For notes, shapes and frames: coloured paper. By lamplight the same paper with less light on it. */
export const PAPERS: Record<string, Pair> = {
  'p-straw': ['#F8E49C', '#D3BA66', 'Straw'], 'p-peach': ['#F9CFB0', '#D3A181', 'Peach'], 'p-blush': ['#F5C2C8', '#CC949B', 'Blush'], 'p-lilac': ['#DECDEE', '#AE9CC3', 'Lilac'],
  'p-sky': ['#C0DFF3', '#90B5CC', 'Pale sky'], 'p-mint': ['#BFE6D5', '#8EBCA7', 'Mint'], 'p-moss': ['#D7E5B6', '#A9BA80', 'Pale moss'], 'p-white': ['#FFFFFF', '#CBD0D3', 'White'], 'p-grey': ['#DFE4E6', '#8C97A1', 'Pale grey'],
};
export const MARKERS: Record<string, Pair> = {
  'm-yellow': ['#FFD83A', '#E8C634', 'Yellow'], 'm-green': ['#8EE06A', '#7CC75C', 'Green'], 'm-pink': ['#FF8FBE', '#E37AA8', 'Pink'], 'm-blue': ['#79CDF5', '#5FB0D8', 'Blue'], 'm-orange': ['#FFB05A', '#E2994C', 'Orange'],
};
export const NOTE_FILLS = Object.keys(PAPERS);
export const SHAPE_FILLS = ['none', ...Object.keys(PAPERS), 'ink', 'red', 'rust', 'brass', 'moss', 'teal', 'sky', 'blue', 'plum', 'rose'];
export const LINE_INKS = Object.keys(INKS);
export const MARKER_INKS = Object.keys(MARKERS);
const ALL: Record<string, Pair> = { ...INKS, ...PAPERS, ...MARKERS };

export const paint = (key: string | undefined, look: Look, fallback = 'ink'): string => {
  if (!key) key = fallback;
  if (key === 'none') return 'transparent';
  if (key[0] === '#') return key;
  const p = ALL[key] ?? ALL[fallback] ?? INKS.ink;
  return p[look.dark ? 1 : 0];
};
export const colourName = (key: string) => (key === 'none' ? 'No fill' : ALL[key]?.[2] ?? key.toUpperCase());
/** The colour of words on this fill. */
export function inkOn(fill: string, ink: string | undefined, look: Look): string {
  if (ink && ink !== 'ink') return paint(ink, look);
  if (!fill || fill === 'none') return look.ink;
  const f = paint(fill, look);
  return readableOn(f) === '#FFFFFF' ? '#FFFFFF' : '#1A2338';
}
export const DAY: Look = { dark: false, paper: '#FCFCFA', paper2: '#F1F3F1', ink: '#1A2338', ink2: '#525C70', line: '#D3D9D6', accent: '#24418E', onAccent: '#FFFFFF', brass: '#B9811A' };
export function readLook(el: HTMLElement): Look {
  const s = getComputedStyle(el), v = (n: string, d: string) => s.getPropertyValue(n).trim() || d;
  const dark = document.documentElement.dataset.light === 'lamp';
  return { dark, paper: v('--paper', DAY.paper), paper2: v('--paper-2', DAY.paper2), ink: v('--ink', DAY.ink), ink2: v('--ink-2', DAY.ink2), line: v('--line', DAY.line), accent: v('--accent', DAY.accent), onAccent: v('--on-accent', DAY.onAccent), brass: v('--brass', DAY.brass) };
}

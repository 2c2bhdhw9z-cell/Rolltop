// Six themes. Each has its own type, its own grid and its own way of dividing a slide; the drawing behind it is in art.tsx.
import type { FontId } from './fonts';
import type { Align, Deck, Ground, LayoutId, Role, StyleName, Token, VAlign } from './model';

export interface Scheme extends Record<Token, string> { onAccent: string; /** The band some themes put behind titles. */ band?: string; bandInk?: string }
export interface Colourway { id: string; name: string; paper: Scheme; panel: Scheme; accent: Scheme }
export interface TextStyle { font: 'display' | 'text' | 'mono'; size: number; weight: number; lh: number; track?: number; colour?: string; align?: Align; valign?: VAlign; italic?: boolean; stretch?: number }
export type Slot = [x: number, y: number, w: number, h: number, style: StyleName, over?: Partial<TextStyle>];
export interface LayoutDef { ground: Ground; slots: Partial<Record<Role, Slot>> }
export type FootSpot = [x: number, y: number, w: number, align: Align];
export interface Theme {
  id: string; name: string; blurb: string; display: FontId; text: FontId; colourways: Colourway[]; styles: Record<StyleName, TextStyle>; layouts: Record<LayoutId, LayoutDef>;
  foot: { text: FootSpot; number: FootSpot; date: FootSpot }; radius: number; sw: number;
  /** What the first slide of a preview says. */
  sample: { title: string; subtitle: string };
}

const s = (paper: string, ink: string, muted: string, accent: string, accent2: string, soft: string, line: string, onAccent: string, more: Partial<Scheme> = {}): Scheme => ({ paper, ink, muted, accent, accent2, soft, line, onAccent, ...more });
type Rect = [number, number, number, number];
/** The layouts that follow from a title and an area, for one theme. */
function grid(title: Slot, a: Rect, gap: number, o: { head?: number; caption?: number; wideTitle?: Slot; wide?: Rect } = {}): Pick<Record<LayoutId, LayoutDef>, 'points' | 'columns' | 'compare' | 'three' | 'text-picture' | 'chart' | 'table' | 'headline' | 'pictures' | 'blank'> {
  const [x, y, w, h] = a; const half = (w - gap) / 2; const head = o.head ?? 52; const cap = o.caption ?? 44;
  const wt = o.wideTitle ?? title; const [wx, wy, ww, wh] = o.wide ?? a; const third = (ww - gap * 2) / 3; const whalf = (ww - gap) / 2;
  const col = (cx: number, cw: number): [Slot, Slot] => [[cx, wy, cw, head, 'head'], [cx, wy + head + 12, cw, wh - head - 12, 'body', { size: 24 }]];
  const [h1, b1] = col(wx, third), [h2, b2] = col(wx + third + gap, third), [h3, b3] = col(wx + 2 * (third + gap), third); const [c1, d1] = col(wx, whalf), [c2, d2] = col(wx + whalf + gap, whalf);
  return {
    points: { ground: 'paper', slots: { title, body: [x, y, w, h, 'body'] } },
    columns: { ground: 'paper', slots: { title: wt, body: [wx, wy, whalf, wh, 'body', { size: 26 }], body2: [wx + whalf + gap, wy, whalf, wh, 'body', { size: 26 }] } },
    compare: { ground: 'paper', slots: { title: wt, head: c1, body: d1, head2: c2, body2: d2 } },
    three: { ground: 'paper', slots: { title: wt, head: h1, body: b1, head2: h2, body2: b2, head3: h3, body3: b3 } },
    'text-picture': { ground: 'paper', slots: { title: wt, body: [wx, wy, whalf, wh, 'body', { size: 26 }], picture: [wx + whalf + gap, wy, whalf, wh, 'free'] } },
    chart: { ground: 'paper', slots: { title, chart: [x, y, w, h - cap, 'free'], caption: [x, y + h - cap + 10, w, cap - 10, 'caption'] } },
    table: { ground: 'paper', slots: { title, table: [x, y, w, h, 'free'] } },
    headline: { ground: 'paper', slots: { title: wt } },
    pictures: { ground: 'paper', slots: { title: wt, picture: [wx, wy, whalf, wh - cap, 'free'], picture2: [wx + whalf + gap, wy, whalf, wh - cap, 'free'], caption: [wx, wy + wh - cap + 10, ww, cap - 10, 'caption'] } },
    blank: { ground: 'paper', slots: {} },
  };
}
const st = (font: TextStyle['font'], size: number, weight: number, lh: number, o: Partial<TextStyle> = {}): TextStyle => ({ font, size, weight, lh, ...o });

/* ---- 1. Blotter: slab type on a desk pad, held by its corners ---- */
const green = s('#1F4A41', '#FBE9E4', '#BFD5CD', '#F3BDB6', '#EFC45C', '#2D6256', '#4E7F73', '#1B2440');
const blotter: Theme = {
  id: 'blotter', name: 'Blotter', blurb: 'Slab type on a desk pad', display: 'slab', text: 'next', radius: 3, sw: 3, sample: { title: 'The letter that came back', subtitle: 'Notes from thirty years at a sorting office' },
  colourways: [
    { id: 'pink', name: 'Blotting pink', paper: s('#F3D0CB', '#1B2440', '#61414F', '#1F4A41', '#A3232B', '#E8B7B2', '#CF9F9C', '#FBE9E4'), panel: green, accent: s('#A3232B', '#FFEDE8', '#F6CFC9', '#FFC9A8', '#F3D0CB', '#B8424A', '#C56168', '#4A1016') },
    { id: 'white', name: 'White sheet', paper: s('#FBFBF8', '#1B2440', '#566074', '#1F4A41', '#A3232B', '#E3EBE6', '#C9D3CD', '#FBE9E4'), panel: green, accent: s('#1B2440', '#F5F3EC', '#B9C1D4', '#F3BDB6', '#EFC45C', '#2C3860', '#4A5680', '#1B2440') },
    { id: 'blue', name: 'Airmail', paper: s('#DDE6F4', '#17224A', '#4B5877', '#24418E', '#B2341F', '#C3D1EA', '#A3B5D6', '#FFFFFF'), panel: s('#1D2F6B', '#EEF3FF', '#B5C3E8', '#FFB3A1', '#F4D27A', '#2E438A', '#4E63A8', '#1B1F3A'), accent: s('#B2341F', '#FFF1EC', '#FBD2C7', '#DDE6F4', '#FFE1A3', '#C5503C', '#D27462', '#17224A') },
  ],
  styles: {
    cover: st('display', 112, 700, 0.96, { track: -0.015, valign: 'bottom' }), section: st('display', 96, 700, 0.98, { track: -0.012, valign: 'middle' }), title: st('display', 56, 700, 1.02, { track: -0.006, valign: 'bottom' }),
    subtitle: st('text', 30, 420, 1.35, { colour: 'muted' }), body: st('text', 30, 400, 1.38), head: st('display', 32, 700, 1.1, { colour: 'accent', valign: 'bottom' }), quote: st('display', 62, 400, 1.14, { italic: true, valign: 'middle' }), source: st('text', 24, 500, 1.3, { colour: 'accent' }),
    number: st('display', 300, 700, 0.84, { colour: 'accent', track: -0.04, valign: 'bottom' }), caption: st('text', 20, 420, 1.35, { colour: 'muted' }), free: st('text', 28, 400, 1.35), shape: st('text', 24, 550, 1.2, { align: 'center', valign: 'middle' }), foot: st('text', 17, 450, 1.2, { colour: 'muted' }),
  },
  layouts: {
    ...grid([104, 56, 1072, 88, 'title'], [104, 184, 1072, 440], 56),
    cover: { ground: 'paper', slots: { title: [150, 150, 960, 330, 'cover'], subtitle: [154, 508, 760, 96, 'subtitle'] } },
    section: { ground: 'panel', slots: { title: [150, 170, 980, 300, 'section', { valign: 'bottom' }], subtitle: [154, 496, 760, 90, 'subtitle'] } },
    quote: { ground: 'paper', slots: { quote: [196, 120, 900, 380, 'quote'], source: [196, 526, 900, 60, 'source'] } },
    number: { ground: 'paper', slots: { number: [104, 110, 1072, 300, 'number'], caption: [112, 446, 800, 150, 'subtitle', { size: 34, colour: 'ink' }] } },
    statement: { ground: 'accent', slots: { title: [150, 120, 980, 480, 'section', { size: 84 }] } },
    picture: { ground: 'panel', slots: { picture: [0, 0, 1280, 640, 'free'], caption: [104, 658, 900, 40, 'caption'] } },
    end: { ground: 'panel', slots: { title: [150, 190, 980, 220, 'cover'], subtitle: [154, 440, 760, 130, 'subtitle'] } },
  },
  foot: { text: [104, 662, 700, 'left'], date: [820, 662, 240, 'right'], number: [1076, 662, 100, 'right'] },
};

/* ---- 2. Timetable: condensed type, a band and rules, as on a departures board ---- */
const timetable: Theme = {
  id: 'timetable', name: 'Timetable', blurb: 'Tall condensed type and ruled rows', display: 'big', text: 'next', radius: 0, sw: 6, sample: { title: 'Night buses for a city of islands', subtitle: 'A proposal in four stops' },
  colourways: [
    { id: 'yellow', name: 'Signal yellow', paper: s('#FFFFFF', '#17150F', '#5C574A', '#C42A1C', '#0B4EA2', '#FFE58A', '#17150F', '#FFFFFF', { band: '#17150F', bandInk: '#FFCB05' }), panel: s('#FFCB05', '#17150F', '#4D3F00', '#17150F', '#B3200F', '#FFE173', '#17150F', '#FFCB05'), accent: s('#17150F', '#FFCB05', '#D8CFAE', '#FFFFFF', '#FF7A5C', '#3A362A', '#FFCB05', '#17150F') },
    { id: 'blue', name: 'Express blue', paper: s('#FFFFFF', '#0A1F3D', '#4C5B72', '#0B4EA2', '#C42A1C', '#D3E3F8', '#0A1F3D', '#FFFFFF', { band: '#0B4EA2', bandInk: '#FFFFFF' }), panel: s('#0B4EA2', '#FFFFFF', '#CFE0F7', '#FFD84D', '#FFB3A4', '#2D68B5', '#FFFFFF', '#0A1F3D'), accent: s('#FFD84D', '#0A1F3D', '#4A4212', '#0B4EA2', '#B3200F', '#FFE88F', '#0A1F3D', '#FFFFFF') },
    { id: 'red', name: 'Tram red', paper: s('#FFFDF8', '#241012', '#6B5052', '#B81F2B', '#1E5B4F', '#FADAD6', '#241012', '#FFFFFF', { band: '#B81F2B', bandInk: '#FFF6E8' }), panel: s('#B81F2B', '#FFF6E8', '#FBD5D0', '#FFD9A0', '#FFFFFF', '#CC4650', '#FFF6E8', '#5B0D14'), accent: s('#F3DEB5', '#241012', '#5F4630', '#B81F2B', '#1E5B4F', '#E8CC95', '#241012', '#FFF6E8') },
  ],
  styles: {
    cover: st('display', 196, 850, 0.84, { track: -0.008, valign: 'top' }), section: st('display', 168, 850, 0.86, { track: -0.006, valign: 'bottom' }), title: st('display', 76, 800, 0.92, { colour: 'var(--d-band-ink)', valign: 'middle', track: 0.002 }),
    subtitle: st('text', 32, 500, 1.25), body: st('text', 31, 480, 1.28), head: st('display', 46, 800, 1, { valign: 'middle', colour: 'accent' }), quote: st('display', 104, 750, 0.95, { valign: 'top' }), source: st('text', 26, 600, 1.3, { colour: 'accent' }),
    number: st('display', 440, 850, 0.78, { track: -0.015, valign: 'bottom' }), caption: st('text', 20, 500, 1.3, { colour: 'muted' }), free: st('text', 28, 480, 1.3), shape: st('display', 34, 800, 1, { align: 'center', valign: 'middle' }), foot: st('text', 18, 600, 1.2, { colour: 'muted' }),
  },
  layouts: {
    ...grid([56, 0, 1168, 128, 'title'], [56, 160, 1168, 480], 48, { head: 60 }),
    cover: { ground: 'panel', slots: { title: [52, 44, 1176, 500, 'cover'], subtitle: [56, 600, 860, 72, 'subtitle', { valign: 'middle', colour: 'var(--d-paper)' }] } },
    section: { ground: 'accent', slots: { title: [52, 200, 900, 460, 'section'], subtitle: [56, 52, 700, 100, 'subtitle'] } },
    quote: { ground: 'panel', slots: { quote: [52, 60, 1176, 480, 'quote'], source: [56, 590, 1000, 60, 'source'] } },
    number: { ground: 'paper', slots: { title: [56, 0, 1168, 128, 'title'], number: [48, 170, 1180, 340, 'number'], caption: [56, 540, 900, 110, 'subtitle', { size: 34 }] } },
    statement: { ground: 'panel', slots: { title: [52, 56, 1176, 600, 'cover', { size: 176, colour: 'ink' }] } },
    picture: { ground: 'accent', slots: { picture: [0, 0, 1280, 616, 'free'], caption: [56, 632, 1000, 64, 'subtitle', { size: 26, valign: 'middle' }] } },
    end: { ground: 'panel', slots: { title: [52, 44, 1176, 500, 'cover'], subtitle: [56, 600, 860, 72, 'subtitle', { valign: 'middle', colour: 'var(--d-paper)' }] } },
  },
  foot: { text: [56, 672, 700, 'left'], date: [800, 672, 280, 'right'], number: [1104, 672, 120, 'right'] },
};

/* ---- 3. Herbarium: a pressed plant, a label, a light old-style serif ---- */
const herbarium: Theme = {
  id: 'herbarium', name: 'Herbarium', blurb: 'A light serif beside a pressed plant', display: 'news', text: 'news', radius: 0, sw: 1.5, sample: { title: 'What grows between the rails', subtitle: 'Forty-one species on a closed branch line' },
  colourways: [
    { id: 'moss', name: 'Moss', paper: s('#E2E8D8', '#1E2B1D', '#526049', '#7B2D4B', '#3F6B3A', '#CDD8BE', '#A7B796', '#FFFFFF'), panel: s('#26392A', '#EFF3E4', '#B9C8AD', '#EDB9CB', '#C9D68C', '#365040', '#55705A', '#26392A'), accent: s('#7B2D4B', '#FBECEF', '#E8C1CE', '#D8E3B4', '#F4C98B', '#93466A', '#A9647F', '#3A1022') },
    { id: 'frost', name: 'Hoar frost', paper: s('#E7EDF1', '#1B2A35', '#51626F', '#9A3B28', '#3A6479', '#D2DDE5', '#A9BAC6', '#FFFFFF'), panel: s('#1F3340', '#EDF4F8', '#B0C4D0', '#F5B79F', '#A9D3E2', '#2F4A5A', '#4F6C7C', '#1F3340'), accent: s('#3A6479', '#F1F8FB', '#C6DCE6', '#FFD7C2', '#E4EDB9', '#527E94', '#6F97AB', '#142B37') },
    { id: 'plate', name: 'White plate', paper: s('#FEFEFC', '#20241F', '#5B625A', '#2F6240', '#9C4A1C', '#EBEFE6', '#CBD2C5', '#FFFFFF'), panel: s('#2F6240', '#F3F8EE', '#C1D8C4', '#F6D58F', '#F3B99B', '#457A57', '#669677', '#14301D'), accent: s('#F0E3BE', '#2B2716', '#655C3A', '#2F6240', '#9C4A1C', '#E3D29D', '#C8B57C', '#FFFFFF') },
  ],
  styles: {
    cover: st('display', 92, 330, 1.02, { track: -0.018, valign: 'top' }), section: st('display', 96, 320, 1.02, { track: -0.02, valign: 'bottom' }), title: st('display', 46, 380, 1.1, { track: -0.012, valign: 'top' }),
    subtitle: st('text', 28, 400, 1.36, { colour: 'muted' }), body: st('text', 30, 400, 1.42), head: st('display', 32, 520, 1.15, { colour: 'accent', valign: 'bottom', track: -0.006 }), quote: st('display', 58, 320, 1.2, { italic: true, track: -0.012, valign: 'top' }), source: st('text', 25, 420, 1.35, { colour: 'accent' }),
    number: st('display', 300, 250, 0.86, { track: -0.05, colour: 'accent', valign: 'bottom' }), caption: st('text', 20, 420, 1.35, { colour: 'muted', italic: true }), free: st('text', 28, 400, 1.38), shape: st('text', 25, 480, 1.2, { align: 'center', valign: 'middle' }), foot: st('text', 17, 420, 1.2, { colour: 'muted', italic: true }),
  },
  layouts: {
    ...grid([72, 76, 316, 520, 'title'], [496, 76, 712, 548], 48, { wideTitle: [72, 60, 1136, 76, 'title'], wide: [72, 176, 1136, 448] }),
    cover: { ground: 'paper', slots: { title: [560, 72, 640, 400, 'cover'], subtitle: [792, 546, 392, 108, 'subtitle', { size: 24, valign: 'middle', colour: 'ink' }] } },
    section: { ground: 'panel', slots: { title: [72, 190, 760, 380, 'section'], subtitle: [76, 592, 700, 80, 'subtitle'] } },
    quote: { ground: 'paper', slots: { quote: [496, 110, 700, 420, 'quote'], source: [496, 556, 700, 70, 'source'] } },
    number: { ground: 'paper', slots: { number: [490, 90, 740, 300, 'number'], caption: [500, 430, 640, 190, 'subtitle', { size: 32, colour: 'ink' }], title: [72, 76, 316, 520, 'title'] } },
    statement: { ground: 'accent', slots: { title: [72, 90, 1000, 540, 'section', { size: 84, valign: 'middle' }] } },
    picture: { ground: 'paper', slots: { picture: [72, 60, 1136, 548, 'free'], caption: [72, 626, 900, 44, 'caption'] } },
    end: { ground: 'panel', slots: { title: [72, 190, 760, 380, 'section'], subtitle: [76, 592, 700, 80, 'subtitle'] } },
  },
  foot: { text: [72, 664, 700, 'left'], date: [800, 664, 280, 'right'], number: [1108, 664, 100, 'right'] },
};

/* ---- 4. Squared: monospace on an exercise book, everything on the squares ---- */
const squared: Theme = {
  id: 'squared', name: 'Squared', blurb: 'Monospace on exercise paper', display: 'mono', text: 'next', radius: 2, sw: 2.5, sample: { title: 'How a queue forgets', subtitle: 'Waiting times, worked out by hand' },
  colourways: [
    { id: 'blue', name: 'Blue ink', paper: s('#FDFEFF', '#1B2B5E', '#53638F', '#CB2C24', '#2A62C8', '#E2EBFA', '#C4D6F2', '#FFFFFF'), panel: s('#1C4494', '#F6FAFF', '#C2D4F7', '#FFD866', '#FFAA99', '#2C57AE', '#3A64B8', '#14295C'), accent: s('#CB2C24', '#FFF6F4', '#FFD3CD', '#FFE28A', '#FFFFFF', '#D74B43', '#DB5F57', '#5B0F0B') },
    { id: 'board', name: 'School board', paper: s('#23423A', '#F2F6EE', '#B5CCC0', '#FFD978', '#F7A5A0', '#30574D', '#31574D', '#23423A'), panel: s('#F2F6EE', '#1D352F', '#52695F', '#B8322B', '#2C6B5A', '#DCE7DB', '#CCDACC', '#FFFFFF'), accent: s('#FFD978', '#1D352F', '#54501F', '#9C2A24', '#23423A', '#FFE8AA', '#EFC75D', '#FFFFFF') },
    { id: 'pencil', name: 'Pencil', paper: s('#F7F7F5', '#26292E', '#5F646B', '#26292E', '#C24A1B', '#E6E7E5', '#DBDDDC', '#FFFFFF'), panel: s('#33383F', '#F5F6F4', '#BEC4CA', '#FFB27A', '#BFD7E8', '#454C55', '#474E57', '#26292E'), accent: s('#C24A1B', '#FFF5EF', '#FFD9C6', '#FFE6A8', '#FFFFFF', '#CE6439', '#D3744D', '#4E1B07') },
  ],
  styles: {
    cover: st('display', 80, 650, 1, { track: -0.045, valign: 'bottom' }), section: st('display', 80, 650, 1, { track: -0.045, valign: 'top' }), title: st('display', 48, 650, 1, { track: -0.04, valign: 'bottom', size: 46, lh: 40 / 46 }),
    subtitle: st('text', 28, 420, 40 / 28, { colour: 'muted' }), body: st('text', 28, 420, 40 / 28), head: st('display', 27, 700, 40 / 27, { colour: 'accent', valign: 'bottom', track: -0.03 }), quote: st('display', 48, 450, 60 / 48, { track: -0.04, valign: 'top' }), source: st('text', 25, 480, 40 / 25, { colour: 'accent' }),
    number: st('display', 260, 600, 240 / 260, { colour: 'accent', track: -0.08, valign: 'bottom' }), caption: st('text', 20, 440, 1.3, { colour: 'muted' }), free: st('text', 28, 420, 40 / 28), shape: st('display', 22, 600, 1.25, { align: 'center', valign: 'middle', track: -0.02 }), foot: st('display', 16, 450, 1.2, { colour: 'muted', track: -0.02 }),
  },
  layouts: {
    ...grid([160, 40, 1040, 80, 'title'], [160, 160, 1040, 480], 40, { head: 40 }),
    cover: { ground: 'paper', slots: { title: [160, 80, 760, 320, 'cover', { valign: 'top' }], subtitle: [160, 560, 560, 80, 'subtitle', { valign: 'bottom' }] } },
    section: { ground: 'panel', slots: { title: [160, 80, 640, 400, 'section'], subtitle: [160, 560, 560, 80, 'subtitle', { valign: 'bottom' }] } },
    quote: { ground: 'paper', slots: { quote: [160, 120, 960, 420, 'quote'], source: [160, 560, 960, 80, 'source'] } },
    number: { ground: 'paper', slots: { number: [148, 120, 1060, 240, 'number'], caption: [160, 400, 760, 160, 'subtitle', { size: 32, colour: 'ink', lh: 40 / 32 }] } },
    statement: { ground: 'accent', slots: { title: [160, 80, 1000, 560, 'section', { size: 72, lh: 80 / 72, valign: 'middle' }] } },
    picture: { ground: 'paper', slots: { picture: [160, 40, 1040, 560, 'free'], caption: [160, 610, 900, 44, 'caption'] } },
    end: { ground: 'panel', slots: { title: [160, 80, 640, 400, 'section'], subtitle: [160, 520, 560, 120, 'subtitle', { valign: 'bottom' }] } },
  },
  foot: { text: [160, 664, 640, 'left'], date: [820, 664, 260, 'right'], number: [1100, 664, 100, 'right'] },
};

/* ---- 5. Two inks: overprinted shapes, heavy grotesque ---- */
const twoInks: Theme = {
  id: 'two-inks', name: 'Two inks', blurb: 'Heavy type and overprinted shapes', display: 'brico', text: 'brico', radius: 0, sw: 4, sample: { title: 'Open your shop window', subtitle: 'Eleven streets, one weekend, no budget' },
  colourways: [
    { id: 'coral', name: 'Coral and blue', paper: s('#F1F2EE', '#1B2378', '#4F5796', '#E8412E', '#2B45CF', '#DADDEF', '#1B2378', '#FFFFFF'), panel: s('#2036B8', '#F6F7F3', '#C5CDF6', '#FF8A78', '#FFD3C9', '#3A50CC', '#7C8CE6', '#161D66'), accent: s('#FF6F5C', '#161D66', '#3B2464', '#161D66', '#1F34B0', '#FF9384', '#161D66', '#FFFFFF') },
    { id: 'pink', name: 'Pink and green', paper: s('#F4F3F1', '#07483A', '#456B60', '#D81F6E', '#0A8263', '#D6E8E0', '#07483A', '#FFFFFF'), panel: s('#07634C', '#F6FAF6', '#B6DDCF', '#FF9CC6', '#FFD6E6', '#1E7A62', '#5FA892', '#04382B'), accent: s('#FF8FC0', '#04382B', '#5A2347', '#04382B', '#07634C', '#FFB0D2', '#04382B', '#FFFFFF') },
    { id: 'orange', name: 'Orange and teal', paper: s('#F3F3EE', '#0B3F4D', '#48686F', '#D4530C', '#0E7F92', '#D5E6E8', '#0B3F4D', '#FFFFFF'), panel: s('#0A5A6B', '#F3F9F8', '#B4D8DE', '#FFB067', '#FFE0BD', '#22707F', '#5E9EAA', '#06303B'), accent: s('#FF9A3D', '#06303B', '#4F3A22', '#06303B', '#0A5A6B', '#FFB46D', '#06303B', '#FFFFFF') },
  ],
  styles: {
    cover: st('display', 132, 800, 0.86, { track: -0.05, valign: 'bottom', stretch: 82 }), section: st('display', 124, 800, 0.88, { track: -0.045, valign: 'bottom', stretch: 82 }), title: st('display', 62, 800, 0.95, { track: -0.035, valign: 'top', stretch: 86 }),
    subtitle: st('text', 30, 500, 1.22, { track: -0.01 }), body: st('text', 30, 430, 1.32, { track: -0.006 }), head: st('display', 34, 750, 1.05, { colour: 'accent2', valign: 'bottom', track: -0.025 }), quote: st('display', 76, 700, 1, { track: -0.035, valign: 'top', stretch: 88 }), source: st('text', 26, 600, 1.3, { colour: 'accent2' }),
    number: st('display', 400, 800, 0.78, { colour: 'accent', track: -0.075, valign: 'bottom', stretch: 78 }), caption: st('text', 20, 480, 1.3, { colour: 'muted' }), free: st('text', 28, 430, 1.3), shape: st('display', 26, 700, 1.1, { align: 'center', valign: 'middle', track: -0.01 }), foot: st('text', 17, 550, 1.2, { colour: 'muted' }),
  },
  layouts: {
    ...grid([64, 56, 1010, 112, 'title'], [64, 196, 1152, 436], 56),
    cover: { ground: 'paper', slots: { title: [60, 210, 800, 450, 'cover'], subtitle: [64, 56, 520, 110, 'subtitle'] } },
    section: { ground: 'accent', slots: { title: [60, 230, 900, 430, 'section'], subtitle: [64, 56, 560, 110, 'subtitle'] } },
    quote: { ground: 'paper', slots: { quote: [64, 150, 1100, 380, 'quote'], source: [64, 560, 900, 60, 'source'] } },
    number: { ground: 'paper', slots: { number: [44, 60, 1000, 330, 'number'], caption: [64, 440, 760, 180, 'subtitle', { size: 38, track: -0.02, lh: 1.15 }] } },
    statement: { ground: 'panel', slots: { title: [60, 60, 1130, 600, 'section', { size: 120 }] } },
    picture: { ground: 'panel', slots: { picture: [0, 0, 1280, 632, 'free'], caption: [64, 650, 900, 44, 'caption'] } },
    end: { ground: 'panel', slots: { title: [60, 230, 800, 430, 'cover'], subtitle: [64, 56, 520, 130, 'subtitle'] } },
  },
  foot: { text: [64, 664, 640, 'left'], date: [820, 664, 260, 'right'], number: [1116, 664, 100, 'right'] },
};

/* ---- 6. Night train: thin large type, lit windows that count the slides ---- */
const nightTrain: Theme = {
  id: 'night-train', name: 'Night train', blurb: 'Thin type; the windows light up as you go', display: 'next', text: 'next', radius: 14, sw: 3, sample: { title: 'Asleep in Vienna, awake in Venice', subtitle: 'Why sleeper cars are coming back' },
  colourways: [
    { id: 'petrol', name: 'Petrol', paper: s('#0F2F3C', '#EDF4F4', '#A8C3CA', '#FFCB52', '#F5A08A', '#1B4555', '#3A6474', '#0F2F3C'), panel: s('#FFCB52', '#10303D', '#574512', '#8A2E12', '#0F5A70', '#FFDC8A', '#D9A62E', '#FFFFFF'), accent: s('#1D5468', '#F2F8F8', '#B8D3DA', '#FFCB52', '#F9B4A2', '#2C6A80', '#4C8398', '#0F2F3C') },
    { id: 'plum', name: 'Dining car', paper: s('#33152B', '#FBEFF3', '#D3AFC2', '#FFB58A', '#F2D16B', '#4C2541', '#6E4460', '#33152B'), panel: s('#F7C6A6', '#33152B', '#6B3F45', '#8B1E46', '#5A3A78', '#FBDAC5', '#DDA27E', '#FFFFFF'), accent: s('#5E1F45', '#FFF0F4', '#E3B8CC', '#FFC49F', '#F2D16B', '#77325B', '#95527A', '#33152B') },
    { id: 'day', name: 'Morning', paper: s('#EEF3F4', '#12313D', '#4D6872', '#9A5406', '#0F6A84', '#DAE5E8', '#B4C7CD', '#FFFFFF'), panel: s('#12313D', '#EDF4F4', '#A8C3CA', '#FFCB52', '#F5A08A', '#1E4655', '#3A6474', '#12313D'), accent: s('#FFD673', '#12313D', '#564615', '#8A2E12', '#0F5A70', '#FFE39D', '#DDB044', '#FFFFFF') },
  ],
  styles: {
    cover: st('display', 104, 240, 1.02, { track: -0.035, valign: 'top' }), section: st('display', 116, 240, 1, { track: -0.04, valign: 'middle' }), title: st('display', 54, 280, 1.06, { track: -0.025, valign: 'top' }),
    subtitle: st('text', 30, 350, 1.35, { colour: 'muted' }), body: st('text', 30, 350, 1.42), head: st('text', 30, 600, 1.2, { colour: 'accent', valign: 'bottom', track: -0.005 }), quote: st('display', 66, 260, 1.16, { track: -0.025, valign: 'middle' }), source: st('text', 25, 450, 1.35, { colour: 'accent' }),
    number: st('display', 360, 200, 0.8, { colour: 'accent', track: -0.07, valign: 'bottom' }), caption: st('text', 20, 400, 1.35, { colour: 'muted' }), free: st('text', 28, 350, 1.38), shape: st('text', 24, 500, 1.2, { align: 'center', valign: 'middle' }), foot: st('text', 17, 420, 1.2, { colour: 'muted' }),
  },
  layouts: {
    ...grid([96, 72, 1088, 76, 'title'], [96, 188, 1088, 420], 64),
    cover: { ground: 'paper', slots: { title: [92, 72, 1010, 270, 'cover'], subtitle: [96, 362, 760, 70, 'subtitle'] } },
    section: { ground: 'panel', slots: { title: [92, 130, 1040, 330, 'section'], subtitle: [96, 480, 760, 90, 'subtitle'] } },
    quote: { ground: 'paper', slots: { quote: [92, 80, 1010, 400, 'quote'], source: [96, 510, 900, 70, 'source'] } },
    number: { ground: 'paper', slots: { number: [80, 70, 1080, 310, 'number'], caption: [96, 430, 760, 160, 'subtitle', { size: 34, colour: 'ink' }] } },
    statement: { ground: 'accent', slots: { title: [92, 80, 1060, 520, 'section', { size: 96 }] } },
    picture: { ground: 'paper', slots: { picture: [96, 48, 1088, 544, 'free'], caption: [96, 606, 900, 44, 'caption'] } },
    end: { ground: 'paper', slots: { title: [92, 72, 1010, 270, 'cover'], subtitle: [96, 362, 760, 80, 'subtitle'] } },
  },
  foot: { text: [96, 660, 400, 'left'], date: [820, 660, 240, 'right'], number: [1084, 660, 100, 'right'] },
};

export const THEMES: Theme[] = [blotter, timetable, herbarium, squared, twoInks, nightTrain];
export const themeById = (id: string) => THEMES.find((t) => t.id === id) ?? blotter;
export const colourwayOf = (d: Pick<Deck, 'theme' | 'colours'>) => { const t = themeById(d.theme); return t.colourways.find((c) => c.id === d.colours) ?? t.colourways[0]; };

export const LAYOUTS: { id: LayoutId; name: string; hint?: string }[] = [
  { id: 'cover', name: 'Cover' }, { id: 'section', name: 'Section' }, { id: 'points', name: 'Title and text' }, { id: 'columns', name: 'Two columns' }, { id: 'compare', name: 'Compare two' }, { id: 'three', name: 'Three points' },
  { id: 'text-picture', name: 'Text and picture' }, { id: 'picture', name: 'Full picture' }, { id: 'pictures', name: 'Two pictures' }, { id: 'chart', name: 'Chart' }, { id: 'table', name: 'Table' }, { id: 'number', name: 'Big number' },
  { id: 'quote', name: 'Quote' }, { id: 'statement', name: 'Statement' }, { id: 'headline', name: 'Title only' }, { id: 'blank', name: 'Blank' }, { id: 'end', name: 'End' },
];
export const layoutName = (id: LayoutId) => LAYOUTS.find((l) => l.id === id)?.name ?? 'Blank';
export const HINTS: Record<Role, string> = { title: 'Title', subtitle: 'A line under the title', body: 'Text', body2: 'Text', body3: 'Text', head: 'Heading', head2: 'Heading', head3: 'Heading', quote: 'The words you want to quote', source: 'Who said it', number: '42', caption: 'What it shows', picture: 'Picture', picture2: 'Picture', chart: 'Chart', table: 'Table' };
/** Text slots that start with bullets. */
export const LISTY: Role[] = ['body', 'body2', 'body3'];

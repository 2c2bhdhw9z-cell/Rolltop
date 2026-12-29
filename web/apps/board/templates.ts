// Starting points. Only structure and plain labels, no invented content.
import { makeTable } from './engine';
import { id, type Frame, type Item, type Link, type Note, type Shape, type ShapeKind, type TextItem } from './model';

type Made = Item[];
let z = 0;
const note = (x: number, y: number, text = '', fill = 'p-straw', w = 168, h = 168): Note => ({ id: id(), type: 'note', x, y, w, h, z: ++z, text, fill });
const shape = (kind: ShapeKind, x: number, y: number, w: number, h: number, text = '', fill = 'p-white', line = 'ink', more: Partial<Shape> = {}): Shape => ({ id: id(), type: 'shape', kind, x, y, w, h, z: ++z, text, fill, line, sw: 2, ...more });
const text = (x: number, y: number, t: string, size = 20, more: Partial<TextItem> = {}): TextItem => ({ id: id(), type: 'text', x, y, w: t.length * size * 0.52, h: size * 1.3, z: ++z, text: t, size, auto: true, ...more });
const frame = (x: number, y: number, w: number, h: number, title: string, n: number, fill = 'none'): Frame => ({ id: id(), type: 'frame', x, y, w, h, z: ++z, title, fill, n });
const link = (a: Item, b: Item, more: Partial<Link> = {}): Link => ({ id: id(), type: 'link', x: 0, y: 0, w: 1, h: 1, z: ++z, a: { id: a.id, x: 0, y: 0 }, b: { id: b.id, x: 0, y: 0 }, route: 'curve', line: 'ink', sw: 2, capA: 'none', capB: 'arrow', text: '', ...more });

export interface Template { id: string; name: string; hint: string; icon: string; make: () => Made }
export const TEMPLATES: Template[] = [
  {
    id: 'mindmap', name: 'Mind map', hint: 'One thought in the middle, branches around it', icon: 'connector', make: () => {
      const c = shape('round', -110, -36, 220, 72, 'Main thought', 'plum', 'none', { size: 20, bold: true, font: 'slab' });
      const out: Made = [c];
      const arms: [number, string, string, string][] = [[-1, 'First branch', 'p-sky', 'sky'], [1, 'Second branch', 'p-mint', 'teal'], [-1, 'Third branch', 'p-peach', 'rust'], [1, 'Fourth branch', 'p-blush', 'rose']];
      arms.forEach(([side, t, fill, line], i) => {
        const y = i < 2 ? -150 : 90, b = shape('round', side < 0 ? -430 : 270, y, 160, 56, t, fill, line);
        out.push(b, link(c, b, { capB: 'none', line, sw: 3 }));
        [0, 1].forEach((k) => { const leaf = shape('round', side < 0 ? -650 : 490, y - 22 + k * 62, 150, 44, 'Idea', 'p-white', line); out.push(leaf, link(b, leaf, { capB: 'none', line })); });
      });
      return out;
    },
  },
  { id: 'kanban', name: 'Kanban', hint: 'To do, doing, done', icon: 'columns', make: () => [['To do', 'p-straw'], ['Doing', 'p-sky'], ['Done', 'p-mint']].flatMap(([t, f], i) => { const x = -510 + i * 350; return [frame(x, -290, 320, 580, t, i + 1), note(x + 24, -262, i === 0 ? 'First task' : '', f, 272, 92), ...(i === 0 ? [note(x + 24, -156, 'Second task', f, 272, 92), note(x + 24, -50, 'Third task', f, 272, 92)] : [])] as Item[]; }) },
  {
    id: 'week', name: 'Week', hint: 'Seven days with room for notes', icon: 'calendar', make: () => {
      const days = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'long' }));
      return [text(-700, -330, 'This week', 34, { font: 'slab' }), ...days.flatMap((d, i) => [shape('rect', -700 + i * 200, -260, 188, 44, d, i > 4 ? 'p-lilac' : 'p-sky', 'none', { bold: true }), shape('rect', -700 + i * 200, -208, 188, 420, '', 'p-white', 'grey', { sw: 1, align: 'left', valign: 'top' })])];
    },
  },
  {
    id: 'story', name: 'Story map', hint: 'Steps along the top, stories below, releases across', icon: 'rows', make: () => {
      const out: Made = [];
      ['Release 1', 'Release 2'].forEach((t, r) => out.push(frame(-640, -90 + r * 330, 1280, 300, t, r + 1)));
      ['Find', 'Choose', 'Buy', 'Use', 'Come back'].forEach((t, i) => { const x = -616 + i * 250; out.push(shape('chevron', x, -260, 236, 76, t, 'plum', 'none', { bold: true })); for (let r = 0; r < 2; r++) out.push(note(x, -66 + r * 330, r || i > 1 ? '' : 'As a visitor I want to…', r ? 'p-peach' : 'p-straw', 228, 118)); });
      return out;
    },
  },
  {
    id: 'flow', name: 'Flow chart', hint: 'Steps, a decision, two ways on', icon: 'diamond', make: () => {
      const a = shape('round', -80, -300, 160, 60, 'Start', 'p-mint', 'teal'), b = shape('rect', -90, -180, 180, 80, 'Do something'), c = shape('diamond', -100, -30, 200, 130, 'Good enough?', 'p-straw', 'brass'), d = shape('round', -80, 180, 160, 60, 'Finished', 'p-mint', 'teal'), e = shape('rect', 220, -5, 180, 80, 'Change it');
      return [a, b, c, d, e, link(a, b, { route: 'elbow' }), link(b, c, { route: 'elbow' }), link(c, d, { route: 'elbow', text: 'Yes' }), link(c, e, { route: 'elbow', text: 'No' }), { ...link(e, b, { route: 'elbow' }), a: { id: e.id, side: 'n' as const, x: 0, y: 0 }, b: { id: b.id, side: 'e' as const, x: 0, y: 0 } }];
    },
  },
  { id: 'retro', name: 'Look back', hint: 'What went well, what did not, what to try', icon: 'history', make: () => [['Went well', 'p-mint'], ['Did not go well', 'p-blush'], ['Try next time', 'p-sky']].flatMap(([t, f], i) => { const x = -600 + i * 410; return [frame(x, -260, 390, 520, t, i + 1), note(x + 18, -240, '', f), note(x + 204, -240, '', f)] as Item[]; }) },
  {
    id: 'matrix', name: 'What first', hint: 'Sort ideas by use and effort', icon: 'grid', make: () => [
      ...([['Do now', 'p-mint', 0, 0], ['Plan it', 'p-sky', 1, 0], ['In between', 'p-straw', 0, 1], ['Leave it', 'p-grey', 1, 1]] as const).map(([t, f, c, r]) => shape('rect', -400 + c * 410, -330 + r * 330, 400, 320, t, f, 'none', { align: 'left', valign: 'top', bold: true, size: 18 })),
      { ...link(note(0, 0), note(0, 0), { route: 'straight', line: 'grey', text: 'More effort' }), a: { x: -400, y: 350 }, b: { x: 410, y: 350 } }, { ...link(note(0, 0), note(0, 0), { route: 'straight', line: 'grey', text: 'More use' }), a: { x: -430, y: 320 }, b: { x: -430, y: -330 } }],
  },
  { id: 'meeting', name: 'Meeting', hint: 'Agenda, notes and who does what', icon: 'users', make: () => [text(-520, -330, 'Meeting', 34, { font: 'slab' }), text(-520, -262, 'Agenda', 20, { bold: true }), shape('rect', -520, -226, 460, 200, '1. \n2. \n3. ', 'p-white', 'grey', { align: 'left', valign: 'top', sw: 1 }), text(-520, 0, 'What we decided', 20, { bold: true }), note(-520, 38), note(-340, 38), text(0, -262, 'Who does what', 20, { bold: true }), makeTable({ x: 0, y: -226 }, 5, 3, [['What', 'Who', 'Until']])] },
];

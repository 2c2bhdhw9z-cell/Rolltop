// Rolltop's own line icons. 20 x 20 grid, 1.6 stroke, round ends, corners of 1.5. Drawn for this project.
import type { CSSProperties, SVGProps } from 'react';

const n = (v: number) => String(Math.round(v * 100) / 100);
/** circle */
const c = (x: number, y: number, r: number) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(r * 2)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-r * 2)} 0z`;
/** box with rounded corners */
const b = (x: number, y: number, w: number, h: number, r = 1.5) =>
  `M${n(x + r)} ${n(y)}h${n(w - 2 * r)}a${r} ${r} 0 0 1 ${r} ${r}v${n(h - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${r}h${n(-(w - 2 * r))}a${r} ${r} 0 0 1 ${-r} ${-r}v${n(-(h - 2 * r))}a${r} ${r} 0 0 1 ${r} ${-r}z`;
/** spokes between two radii */
const spokes = (x: number, y: number, r1: number, r2: number, count: number, turn = 0) =>
  Array.from({ length: count }, (_, i) => {
    const a = ((i + turn) / count) * Math.PI * 2;
    return `M${n(x + Math.cos(a) * r1)} ${n(y + Math.sin(a) * r1)}L${n(x + Math.cos(a) * r2)} ${n(y + Math.sin(a) * r2)}`;
  }).join('');

/** a sheet with a turned corner, the family's recurring shape */
const SHEET = 'M5.5 2.5h6L15.5 6.5v9.5a1.5 1.5 0 0 1-1.5 1.5H5.5A1.5 1.5 0 0 1 4 16V4a1.5 1.5 0 0 1 1.5-1.5zM11.5 2.5v4h4';
const FOLDER = 'M2.5 5.5A1.5 1.5 0 0 1 4 4h3.6l2 2H16a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 16 16H4a1.5 1.5 0 0 1-1.5-1.5z';
const BUBBLE = 'M4 3.5h12A1.5 1.5 0 0 1 17.5 5v7.5A1.5 1.5 0 0 1 16 14H9.2L5.5 17.2V14H4a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 4 3.5z';
const BELL = 'M5 13.5V9a5 5 0 0 1 10 0v4.5l1.2 1.5H3.8zM8.3 17.2a2 2 0 0 0 3.4 0';
const SPEAKER = 'M3 7.8h2.7L9.5 4.5v11l-3.8-3.3H3z';
const CLOUD = 'M6 15.5a3.5 3.5 0 0 1-.5-7 4.8 4.8 0 0 1 9.2 1A3 3 0 0 1 14.5 15.5z';
const LENS = c(8.7, 8.7, 5.7) + 'M12.9 12.9l4.4 4.4';
const EYE = 'M2 10c1.9-3.4 4.7-5.2 8-5.2s6.1 1.8 8 5.2c-1.9 3.4-4.7 5.2-8 5.2S3.9 13.4 2 10z' + c(10, 10, 2.4);
const BOOK = 'M5.5 2.5H16v15H5.5A1.5 1.5 0 0 1 4 16V4a1.5 1.5 0 0 1 1.5-1.5z';
const BULB = 'M7.6 14.2c0-1.6-2.6-2.7-2.6-5.9a5 5 0 0 1 10 0c0 3.2-2.6 4.3-2.6 5.9zM8.2 17.3h3.6';

/** Each icon: the path drawn as a line, and optionally one that is filled. */
type Drawing = string | [line: string, fill: string];

const drawings = {
  /* ---- apps ---- */
  files: b(3, 2.8, 14, 14.4) + 'M3 10h14M8 6.4h4M8 13.6h4',
  notes: 'M4 3h12v9.2L11.2 17H4zM11.2 17v-4.8H16M7 6.6h6M7 9.6h3.4',
  write: ['M10 17.3L5.8 10.6 7.8 4.4h4.4l2 6.2zM10 17.3v-5.5M7 2.5h6', c(10, 10.6, 1.3)],
  sheets: b(3, 3, 14, 14) + 'M3 7.4h14M7.6 3v14M7.6 12.2H17M12.3 7.4V17',
  slides: b(2.5, 3.5, 15, 10.5) + 'M10 14v3.2M6.6 17.2h6.8M6 7.2h5.5M6 10.3h3.4',
  tasks: b(3.8, 3.8, 12.4, 13.4) + 'M7.4 5.2V2.5h5.2v2.7zM7 11.2l2.2 2.2 4-4.4',
  calendar: [b(3, 4, 14, 13) + 'M3 8.2h14M7 2.4v3.2M13 2.4v3.2', b(11, 11.2, 3.2, 3.2, 0.6)],
  mail: b(2.5, 4.5, 15, 11) + 'M3 5.6l7 5.4 7-5.4',
  chat: BUBBLE + 'M6.4 7.3h7.2M6.4 10.2h4.2',
  people: c(7.6, 6.6, 2.8) + 'M2.4 16.8c0-3 2.1-5 5.2-5s5.2 2 5.2 5M12.9 4a2.8 2.8 0 0 1 0 5.2M14.9 12.2c1.7.7 2.7 2.3 2.7 4.6',
  board: [b(2.5, 3, 15, 14) + b(5, 5.6, 4, 4, 0.6) + b(11, 10.4, 4, 4, 0.6) + 'M9 7.6h1.6c2.2 0 2.4.8 2.4 2.8', ''],
  paint: 'M4.2 9h11.6l-1.2 7a1.5 1.5 0 0 1-1.5 1.3H6.9A1.5 1.5 0 0 1 5.4 16zM8.4 9l4.2-6.4 2.4 1.5L12 9M4.8 12.2h10.4',
  photos: b(2.6, 6, 12.4, 11) + 'M6 3h9.5A1.5 1.5 0 0 1 17 4.5v9M3 15l3.3-3.7 2.7 2.7 1.7-1.6 3.8 3.6' + c(11, 9.2, .9),
  music: 'M7.9 14.9V5l8.6-1.9v10M7.9 8.2l8.6-1.9' + c(5.7, 14.9, 2.2) + c(14.3, 13.1, 2.2),
  studio: 'M5 2.8v3.4M5 10v7.2M10 2.8v7.4M10 14v3.2M15 2.8v2M15 8.6v8.6' + b(3.2, 6.2, 3.6, 3.8, .8) + b(8.2, 10.2, 3.6, 3.8, .8) + b(13.2, 4.8, 3.6, 3.8, .8),
  recorder: b(7.3, 2.5, 5.4, 9.5, 2.7) + 'M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5M7.2 17.5h5.6',
  video: b(2.4, 5, 10.6, 10) + 'M13 9l4.5-2.6v7.2L13 11',
  code: 'M6.6 5.6L2.3 10l4.3 4.4M13.4 5.6l4.3 4.4-4.3 4.4M11.3 4L8.7 16',
  terminal: b(2.5, 3.5, 15, 13) + 'M5.8 7.6l2.7 2.5-2.7 2.5M10.3 13h4',
  reader: 'M10 5.4C8.4 4 6 3.5 2.5 3.5v11.3c3.5 0 5.9.5 7.5 1.9 1.6-1.4 4-1.9 7.5-1.9V3.5c-3.5 0-5.9.5-7.5 1.9zM10 5.4v11.3',
  index: 'M3 9.2h14v6.8a1.3 1.3 0 0 1-1.3 1.3H4.3A1.3 1.3 0 0 1 3 16zM4.6 9.2V6.3h10.8v2.9M6.3 6.3V3h7.4v3.3M8.3 13h3.4',
  ledger: 'M5.5 2.7H16.5v14.6H5.5zM3.5 6h3.6M3.5 10h3.6M3.5 14h3.6M9.8 6.2h3.7M9.8 9.4h3.7M9.8 13.8h3.7',
  study: 'M10 3.8L1.9 7.8l8.1 4 8.1-4zM5.3 9.8v4c2.6 2.4 6.8 2.4 9.4 0v-4M18.1 7.8v5',
  clock: c(10, 10, 7.3) + 'M10 5.8V10l3 1.9',
  calculator: [b(4, 2.5, 12, 15) + b(6.7, 5.2, 6.6, 2.8, .5), c(7.5, 11.3, .95) + c(10, 11.3, .95) + c(12.5, 11.3, .95) + c(7.5, 14.3, .95) + c(10, 14.3, .95) + c(12.5, 14.3, .95)],
  almanac: 'M2.2 13.6h15.6M5.6 13.6a4.4 4.4 0 0 1 8.8 0M10 4v2.4M3.7 7.3l1.7 1.7M16.3 7.3l-1.7 1.7M6 16.8h8',
  daybook: BOOK + 'M4 14.3h12M10.8 2.5v6.3l1.6-1.3L14 8.8V2.5',
  monitor: b(2.5, 3.5, 15, 13) + 'M4.8 10.6h2.3l1.7-3.8 2.5 6.4 1.5-2.6h2.4',
  manual: [BOOK + 'M4 14.6h12M8.2 7a1.9 1.9 0 1 1 2.7 1.7c-.6.3-.9.6-.9 1.2', c(10, 12, .85)],
  settings: c(10, 10, 5) + c(10, 10, 1.9) + spokes(10, 10, 5.2, 7.5, 8, .5),
  vector: 'M4.2 13.4C4.7 8.4 8.4 4.9 13.4 4.7M4.8 4.7h8.6' + b(2.6, 13.4, 3.4, 3.4, .6) + b(13.4, 3, 3.4, 3.4, .6) + c(3.7, 4.7, 1.1),
  chess: c(10, 5.3, 2.6) + 'M7.2 8.6h5.6M8.6 8.6l-1.3 5h5.4l-1.3-5M5.6 17.3v-1.8a1.9 1.9 0 0 1 1.9-1.9h5a1.9 1.9 0 0 1 1.9 1.9v1.8z',
  patience: [b(6.5, 2.8, 10.3, 14.4) + 'M3.5 5.2v9.6', 'M11.65 6.6l2.5 3.4-2.5 3.4-2.5-3.4z'],
  sudoku: [b(3, 3, 14, 14) + 'M7.7 3v14M12.3 3v14M3 7.7h14M3 12.3h14', b(8.5, 8.5, 3, 3, .3)],
  mines: [c(10, 10, 4.6) + spokes(10, 10, 4.6, 7.5, 8), c(8.5, 8.6, 1.1)],
  nonogram: [b(3, 3, 14, 14) + 'M7.7 3v14M12.3 3v14M3 7.7h14M3 12.3h14', 'M8 3.5h4v4H8zM3.5 8h4v4h-4zM8 8h4v4H8zM12.5 12.5h4v4h-4z'],
  game: ['M6 5.6h8a4 4 0 0 1 4 4v2.6a2.6 2.6 0 0 1-4.9 1.2l-.3-.5H7.2l-.3.5A2.6 2.6 0 0 1 2 12.2V9.6a4 4 0 0 1 4-4zM6.5 7.9v3M5 9.4h3', c(12.5, 10.5, .95) + c(14.5, 8.5, .95)],
  standing: 'M5 2.7h7L16 6.7v4M12 2.7v4h4M8 17.3H5.5A1.5 1.5 0 0 1 4 15.8V4.2a1.5 1.5 0 0 1 1.5-1.5M17.2 13.4a3.3 3.3 0 1 0 .3 2.3M17.6 11.6v2.2h-2.2',
  carbon: b(3, 2.7, 9.4, 11.6) + 'M15.4 5.9h.6a1 1 0 0 1 1 1v9.4a1 1 0 0 1-1 1H8.6a1 1 0 0 1-1-1M5.6 6.3h4.2M5.6 9.3h2.9',

  /* ---- signs ---- */
  plus: 'M10 4v12M4 10h12',
  minus: 'M4 10h12',
  close: 'M5 5l10 10M15 5L5 15',
  check: 'M4 10.6l4 4 8-9',
  'chevron-up': 'M5 12.5l5-5 5 5',
  'chevron-down': 'M5 7.5l5 5 5-5',
  'chevron-left': 'M12.5 5l-5 5 5 5',
  'chevron-right': 'M7.5 5l5 5-5 5',
  'chevrons-left': 'M10 5l-5 5 5 5M15.5 5l-5 5 5 5',
  'chevrons-right': 'M4.5 5l5 5-5 5M10 5l5 5-5 5',
  'chevrons-up-down': 'M6 8l4-4 4 4M6 12l4 4 4-4',
  'arrow-up': 'M10 16.5v-13M4.8 8.7L10 3.5l5.2 5.2',
  'arrow-down': 'M10 3.5v13M4.8 11.3l5.2 5.2 5.2-5.2',
  'arrow-left': 'M16.5 10h-13M8.7 4.8L3.5 10l5.2 5.2',
  'arrow-right': 'M3.5 10h13M11.3 4.8l5.2 5.2-5.2 5.2',
  'arrow-up-right': 'M5.5 14.5l9-9M7.5 5.5h7v7',
  search: LENS,
  filter: 'M3 4.5h14l-5.4 6.3v5.7l-3.2-1.7v-4z',
  sort: 'M6 4v12M3 13l3 3 3-3M11.5 5h5.5M11.5 9.5h4M11.5 14h2.5',
  grid: b(3, 3, 5.7, 5.7, 1) + b(11.3, 3, 5.7, 5.7, 1) + b(3, 11.3, 5.7, 5.7, 1) + b(11.3, 11.3, 5.7, 5.7, 1),
  list: ['M7.5 5h9.5M7.5 10h9.5M7.5 15h9.5', c(3.9, 5, 1.05) + c(3.9, 10, 1.05) + c(3.9, 15, 1.05)],
  columns: b(2.5, 3.5, 15, 13) + 'M7.5 3.5v13M12.5 3.5v13',
  rows: b(2.5, 3.5, 15, 13) + 'M2.5 7.8h15M2.5 12.2h15',
  more: ['', c(4.5, 10, 1.4) + c(10, 10, 1.4) + c(15.5, 10, 1.4)],
  'more-vertical': ['', c(10, 4.5, 1.4) + c(10, 10, 1.4) + c(10, 15.5, 1.4)],
  menu: 'M3 5.5h14M3 10h14M3 14.5h14',
  pin: 'M7 2.8h6M8 2.8v5.4L5.2 11.5h9.6L12 8.2V2.8M10 11.5v5.9',
  'pin-off': 'M8 5v3.2L5.2 11.5h6.3M12 9V2.8H7.5M13.5 10l1.3 1.5M10 11.5v5.9M3 3l14 14',
  star: 'M10 2.7l2.2 4.7 5.1.6-3.8 3.5 1 5.1L10 14.1l-4.5 2.5 1-5.1L2.7 8l5.1-.6z',
  'star-filled': ['M10 2.7l2.2 4.7 5.1.6-3.8 3.5 1 5.1L10 14.1l-4.5 2.5 1-5.1L2.7 8l5.1-.6z', 'M10 2.7l2.2 4.7 5.1.6-3.8 3.5 1 5.1L10 14.1l-4.5 2.5 1-5.1L2.7 8l5.1-.6z'],
  tag: ['M3 4.5A1.5 1.5 0 0 1 4.5 3h5.3l7 7a1.5 1.5 0 0 1 0 2.1l-4.7 4.7a1.5 1.5 0 0 1-2.1 0l-7-7z', c(6.7, 6.7, 1.2)],
  link: 'M8.3 11.7a3 3 0 0 0 4.3 0l3.3-3.3a3 3 0 0 0-4.3-4.3L10.4 5.3M11.7 8.3a3 3 0 0 0-4.3 0l-3.3 3.3a3 3 0 0 0 4.3 4.3l1.2-1.2',
  unlink: 'M11.2 13.8l-2.8 2.1a3 3 0 0 1-4.3-4.3l1.4-1.4M8.8 6.2l2.8-2.1a3 3 0 0 1 4.3 4.3l-1.4 1.4M3 3l14 14',
  /* a bow of string: how two things are tied together on the desk */
  string: 'M10 9.3C8 5.3 3.2 4.2 3 7.2c-.2 2.5 4 3 7 2.1M10 9.3c2-4 6.8-5.1 7-2.1.2 2.5-4 3-7 2.1M9.6 9.5c-.4 3-2 5.5-4.6 7M10.4 9.5c.4 3 2 5.5 4.6 7',
  untie: 'M2.3 8.7c1.3-3 3.7-3 4.6-.5.6 1.7.8 2.5 1.6 3M17.7 11.3c-1.3 3-3.7 3-4.6.5-.6-1.7-.8-2.5-1.6-3M7.8 3.3l1.2 2M12.2 16.7l-1.2-2M12.3 3.3l-.8 2M7.7 16.7l.8-2',
  trash: 'M3.5 5.5h13M7.5 5.5V3h5v2.5M5 5.5l.8 10.6a1.5 1.5 0 0 0 1.5 1.4h5.4a1.5 1.5 0 0 0 1.5-1.4L15 5.5M8.5 9v5M11.5 9v5',
  restore: 'M3.5 5.5h13M5 5.5l.8 10.6a1.5 1.5 0 0 0 1.5 1.4h5.4a1.5 1.5 0 0 0 1.5-1.4L15 5.5M10 14.5V8.7M7.6 11L10 8.6l2.4 2.4M7.5 5.5V3h5v2.5',
  undo: 'M3.5 7.5h8.7a4.3 4.3 0 0 1 0 8.6H7M7 4L3.5 7.5 7 11',
  redo: 'M16.5 7.5H7.8a4.3 4.3 0 0 0 0 8.6H13M13 4l3.5 3.5L13 11',
  cut: c(5.3, 15, 2.2) + c(14.7, 15, 2.2) + 'M6.5 13.2L14 3M13.5 13.2L6 3',
  copy: b(7, 7, 10, 10) + 'M13 7V4.5A1.5 1.5 0 0 0 11.5 3h-7A1.5 1.5 0 0 0 3 4.5v7A1.5 1.5 0 0 0 4.5 13H7',
  paste: 'M7.5 4.5H5A1.5 1.5 0 0 0 3.5 6v9.5A1.5 1.5 0 0 0 5 17h3M12.5 4.5H15A1.5 1.5 0 0 1 16.5 6v1.5M7.5 5.8V2.8h5v3z' + b(9.5, 9.5, 7.5, 8, 1),
  'paste-plain': b(4, 4, 12, 13.2) + 'M7.5 5.5V2.6h5v2.9zM7.5 9.5h5M10 9.5V14',
  pencil: 'M13.3 3.7a1.5 1.5 0 0 1 2.1 0l.9.9a1.5 1.5 0 0 1 0 2.1L7 16l-4 1 1-4zM11.6 5.4l3 3',
  edit: 'M9 4H4.5A1.5 1.5 0 0 0 3 5.5v10A1.5 1.5 0 0 0 4.5 17h10a1.5 1.5 0 0 0 1.5-1.5V11M14.6 2.9l2.5 2.5-6.6 6.6-3.2.7.7-3.2z',
  eraser: 'M11.3 3.7a1.5 1.5 0 0 1 2.1 0l3 3a1.5 1.5 0 0 1 0 2.1L8.7 16.5H6l-3.3-3.3a1 1 0 0 1 0-1.4zM7.2 7.8l5.1 5.1M8.7 16.5H17',
  bucket: ['M8.2 3.2l7 7-5.5 5.5a1.5 1.5 0 0 1-2.1 0l-4.3-4.3a1.5 1.5 0 0 1 0-2.1l5.9-5.9M3 10.2h12.2M6 2.5l3 3', 'M17 12.2c.9 1.4 1.3 2.2 1.3 2.9a1.3 1.3 0 0 1-2.6 0c0-.7.4-1.5 1.3-2.9z'],
  text: 'M4 6V3.8h12V6M10 3.8v12.6M7.5 16.4h5',
  'heading-1': 'M3 4.5v11M10 4.5v11M3 10h7M13.5 8.2l2.5-1.7v9',
  'heading-2': 'M2.5 4.5v11M9 4.5v11M2.5 10H9M12.5 8.6a2.2 2.2 0 1 1 4 1.5l-4 5.4h4.7',
  'heading-3': 'M2.5 4.5v11M9 4.5v11M2.5 10H9M12.6 7.2a2.2 2.2 0 1 1 2 3.5 2.4 2.4 0 1 1-2.3 3.2',
  bold: 'M6 3.5h4.7a3.1 3.1 0 0 1 0 6.2H6zM6 9.7h5.5a3.4 3.4 0 0 1 0 6.8H6z',
  italic: 'M8.5 3.5h6M5.5 16.5h6M11.8 3.5l-3.6 13',
  underline: 'M5.5 3v6.2a4.5 4.5 0 0 0 9 0V3M4.5 17h11',
  strike: 'M14 6.2C13.6 4.4 12.2 3.3 10 3.3c-2.4 0-4 1.2-4 3 0 1.5 1 2.4 3 3M3 10h14M5.7 13.3c.3 2.1 1.9 3.4 4.4 3.4 2.5 0 4.2-1.3 4.2-3.3 0-.5-.1-.9-.3-1.3',
  highlight: 'M12.3 3.3l4.4 4.4-6.4 6.4H6.9L5.9 13V9.7zM5.9 13l-3 3.5h5M11 17.3h6',
  superscript: 'M3 6l7 9M10 6l-7 9M13 4.3a1.6 1.6 0 1 1 2.9 1L13 8.5h3.5',
  subscript: 'M3 4l7 9M10 4l-7 9M13 12.3a1.6 1.6 0 1 1 2.9 1L13 16.5h3.5',
  quote: 'M8 5.5C5 6.5 3.5 8.5 3.5 11.5V15H8v-4.5H5.6M16.5 5.5c-3 1-4.5 3-4.5 6V15h4.5v-4.5h-2.4',
  'code-block': b(2.5, 3.5, 15, 13) + 'M8 7.2L5.3 10 8 12.8M12 7.2l2.7 2.8-2.7 2.8',
  'code-inline': 'M6.6 5.6L2.3 10l4.3 4.4M13.4 5.6l4.3 4.4-4.3 4.4',
  'bullet-list': ['M8 5h9M8 10h9M8 15h9', c(4, 5, 1.3) + c(4, 10, 1.3) + c(4, 15, 1.3)],
  'number-list': 'M8.5 5h8.5M8.5 10h8.5M8.5 15h8.5M3 4.2l1.5-1v4M3 12.7a1.2 1.2 0 1 1 2.2.7L3 16.8h2.5',
  'check-list': 'M10 5.5h7M10 14h7M2.8 5.3l1.7 1.7L7.7 3.5M2.8 13.8l1.7 1.7 3.2-3.5',
  table: b(2.5, 3.5, 15, 13) + 'M2.5 8h15M2.5 12.2h15M8 8v8.5',
  'row-add': b(2.5, 3, 15, 6.5) + 'M7.5 3v6.5M12.5 3v6.5M10 12v5.5M7.2 14.7h5.6',
  'column-add': b(3, 2.5, 6.5, 15) + 'M3 7.5h6.5M3 12.5h6.5M14.7 7.2v5.6M12 10h5.5',
  'align-left': 'M3 4.5h14M3 8.2h8.5M3 11.8h14M3 15.5h8.5',
  'align-centre': 'M3 4.5h14M5.7 8.2h8.6M3 11.8h14M5.7 15.5h8.6',
  'align-right': 'M3 4.5h14M8.5 8.2H17M3 11.8h14M8.5 15.5H17',
  'align-justify': 'M3 4.5h14M3 8.2h14M3 11.8h14M3 15.5h14',
  'align-top': 'M3 3.5h14' + b(7, 6.5, 6, 10, 1),
  'align-middle': 'M2.5 10H6M14 10h3.5' + b(6, 5, 8, 10, 1),
  'align-bottom': 'M3 16.5h14' + b(7, 3.5, 6, 10, 1),
  indent: 'M3 4h14M9.5 8h7.5M9.5 12h7.5M3 16h14M3 7.7L5.8 10 3 12.3',
  outdent: 'M3 4h14M9.5 8h7.5M9.5 12h7.5M3 16h14M6 7.7L3.2 10 6 12.3',
  'line-height': 'M10 4.5h7M10 10h7M10 15.5h7M5 4v12M2.8 6.2L5 4l2.2 2.2M2.8 13.8L5 16l2.2-2.2',
  'clear-format': 'M5 6V3.8h11V6M10.5 3.8L8.2 12M6 16.4h4M12.5 12.5l4.5 4.5M17 12.5L12.5 17',
  divider: 'M3 10h14M5 5h10M5 15h10',

  /* ---- playing ---- */
  play: 'M6 3.8l10.5 6.2L6 16.2z',
  'play-filled': ['M6 3.8l10.5 6.2L6 16.2z', 'M6 3.8l10.5 6.2L6 16.2z'],
  pause: b(4.8, 3.7, 3.4, 12.6, .8) + b(11.8, 3.7, 3.4, 12.6, .8),
  stop: b(4.5, 4.5, 11, 11),
  next: 'M4 4l9.5 6L4 16zM16 4v12',
  previous: 'M16 4l-9.5 6 9.5 6zM4 4v12',
  'skip-forward': 'M15.8 7.5a6.5 6.5 0 1 0 .7 3.5M16.7 3.7v4h-4',
  shuffle: 'M2.5 6h2.8c4.5 0 4.5 8 9 8h2.7M2.5 14h2.8c1.5 0 2.5-.9 3.3-2M11 8c.8-1.1 1.8-2 3.3-2H17M14.8 3.5L17.3 6l-2.5 2.5M14.8 11.5l2.5 2.5-2.5 2.5',
  repeat: 'M3 9.5V8a2.5 2.5 0 0 1 2.5-2.5h11M14 3l2.5 2.5L14 8M17 10.5V12a2.5 2.5 0 0 1-2.5 2.5h-11M6 17l-2.5-2.5L6 12',
  'repeat-one': 'M3 9.5V8a2.5 2.5 0 0 1 2.5-2.5h11M14 3l2.5 2.5L14 8M17 10.5V12a2.5 2.5 0 0 1-2.5 2.5h-11M6 17l-2.5-2.5L6 12M9.3 9.2l1.2-.8v3.4',
  volume: SPEAKER + 'M12.3 7.3a4 4 0 0 1 0 5.4M14.7 5a7.2 7.2 0 0 1 0 10',
  'volume-low': SPEAKER + 'M12.3 7.3a4 4 0 0 1 0 5.4',
  mute: SPEAKER + 'M12.5 7.7l4.6 4.6M17.1 7.7l-4.6 4.6',
  record: [c(10, 10, 7.3), c(10, 10, 3.5)],
  mic: b(7.5, 2.5, 5, 9, 2.5) + 'M4.7 9.3a5.3 5.3 0 0 0 10.6 0M10 14.6v2.9',
  'mic-off': 'M7.5 7.5V9a2.5 2.5 0 0 0 4 2M12.5 8.5V5A2.5 2.5 0 0 0 7.7 4M4.7 9.3a5.3 5.3 0 0 0 8.3 4.4M15.3 9.3c0 .9-.2 1.7-.5 2.4M10 14.6v2.9M3 3l14 14',
  headphones: 'M3 12.5V10a7 7 0 0 1 14 0v2.5' + b(3, 11.5, 3.3, 5.3, 1) + b(13.7, 11.5, 3.3, 5.3, 1),
  metronome: 'M7.5 3h5l3 14h-11zM5.5 13h9M10 13l5.5-8.5',
  waveform: 'M2.5 9v2M5.5 6.5v7M8.5 3.5v13M11.5 7v6M14.5 5v10M17.5 9v2',
  piano: b(2.5, 4, 15, 12) + 'M7.5 11v5M12.5 11v5M6 4v7h3V4M11 4v7h3V4',

  /* ---- files ---- */
  upload: 'M10 13V3.5M6 7.3l4-4 4 4M3.5 13v2.5A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5V13',
  download: 'M10 3v9.5M6 8.7l4 4 4-4M3.5 13v2.5A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5V13',
  folder: FOLDER,
  'folder-open': 'M3 15V5.5A1.5 1.5 0 0 1 4.5 4h3l2 2H14a1.5 1.5 0 0 1 1.5 1.5V9M3 15.2L5.3 9.8A1.3 1.3 0 0 1 6.5 9h10.6a.8.8 0 0 1 .7 1.1l-2 5a1.5 1.5 0 0 1-1.4.9H4a1 1 0 0 1-1-.8z',
  'folder-plus': FOLDER + 'M10 8.5v5M7.5 11h5',
  file: SHEET,
  'file-plus': SHEET + 'M9.75 9.5v5M7.25 12h5',
  'file-text': SHEET + 'M7 10h5.5M7 13.5h5.5',
  'file-image': SHEET + 'M4.5 15.5l3-3.3 2.2 2.2 1.5-1.4 3.8 3.5' + c(8, 8.7, .9),
  'file-audio': SHEET + 'M9.2 14V9.8l3.3-.7' + c(7.9, 14, 1.3),
  'file-video': SHEET + 'M7.8 9.7l4.2 2.5-4.2 2.5z',
  'file-code': SHEET + 'M8.3 9.7L6.3 12l2 2.3M11.2 9.7l2 2.3-2 2.3',
  'file-zip': SHEET + 'M8 2.5v2M8 6.5v2M8 10.5v1.3' + b(6.9, 11.8, 2.2, 3, .6),
  'file-sheet': SHEET + 'M6.7 9.7h6v5h-6zM6.7 12.2h6M9.7 9.7v5',
  'file-slides': SHEET + 'M6.5 9.7h6.5v4H6.5zM9.75 13.7v1.5',
  'file-pdf': SHEET + 'M6.7 14.8c2.5-1.3 3.6-3.7 3.4-5.7-1 1.7.7 4.7 2.9 4.4-1.7-.9-4.3-.3-6.3 1.3z',
  'file-font': SHEET + 'M7 14.8l2.75-6 2.75 6M8 12.9h3.5',
  'file-book': 'M5.5 2.5H16v15H5.5A1.5 1.5 0 0 1 4 16V4a1.5 1.5 0 0 1 1.5-1.5zM4 14.5h12M7.5 6h5',
  archive: b(2.5, 3.5, 15, 4, 1) + 'M4 7.5V15a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 16 15V7.5M8 10.8h4',
  drive: 'M3 11l2.3-6.2A1.3 1.3 0 0 1 6.5 4h7a1.3 1.3 0 0 1 1.2.8L17 11' + b(2.5, 10.7, 15, 5.8) + 'M13.5 13.6h1',
  move: 'M10 2.5v15M2.5 10h15M7.8 4.7L10 2.5l2.2 2.2M7.8 15.3l2.2 2.2 2.2-2.2M4.7 7.8L2.5 10l2.2 2.2M15.3 7.8l2.2 2.2-2.2 2.2',
  'move-to': FOLDER + 'M7 11h6M10.7 8.7L13 11l-2.3 2.3',

  /* ---- people and safety ---- */
  lock: b(4, 9, 12, 8.5) + 'M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9M10 12.3v2',
  unlock: b(4, 9, 12, 8.5) + 'M6.5 9V6.3a3.5 3.5 0 0 1 6.8-1.2M10 12.3v2',
  key: c(6.5, 13.5, 3.6) + 'M9.1 10.9L16.5 3.5M13 7l2.5 2.5M15.3 4.7l1.9 1.9',
  user: c(10, 6.5, 3.3) + 'M3.8 17c0-3.5 2.5-5.5 6.2-5.5s6.2 2 6.2 5.5',
  'user-plus': c(8, 6.5, 3.2) + 'M2.3 17c0-3.5 2.2-5.5 5.7-5.5 1.3 0 2.4.3 3.3.8M14.7 11.5v5.5M12 14.2h5.5',
  users: c(7.6, 6.6, 2.8) + 'M2.4 16.8c0-3 2.1-5 5.2-5s5.2 2 5.2 5M12.9 4a2.8 2.8 0 0 1 0 5.2M14.9 12.2c1.7.7 2.7 2.3 2.7 4.6',
  shield: 'M10 2.5l6.5 2.3v4.7c0 3.8-2.5 6.6-6.5 8-4-1.4-6.5-4.2-6.5-8V4.8z',
  'sign-out': 'M12 3.5H5.5A1.5 1.5 0 0 0 4 5v10a1.5 1.5 0 0 0 1.5 1.5H12M8.5 10h9M14.5 7l3 3-3 3',
  power: 'M10 2.8v6.7M6 5.2a6.7 6.7 0 1 0 8 0',
  bell: BELL,
  'bell-off': 'M5 13.5V9c0-.9.2-1.7.6-2.4M8 4.4A5 5 0 0 1 15 9v2.5M12.5 15H3.8L5 13.5M8.3 17.2a2 2 0 0 0 3.4 0M3 3l14 14',
  sun: c(10, 10, 3.5) + spokes(10, 10, 5.8, 7.8, 8),
  moon: 'M16.7 11.8A7 7 0 0 1 8.2 3.3a7 7 0 1 0 8.5 8.5z',
  /* the desk lamp, for lamplight */
  lamp: 'M4.5 17.3h7M8 17.3V13L4.3 8.7l5.5-4.5M8.3 2.7l6 4.8-5 .7M14.3 7.5a2 2 0 0 1-3.3 1.9',
  eye: EYE,
  'eye-off': 'M7.7 5.1A8 8 0 0 1 10 4.8c3.3 0 6.1 1.8 8 5.2-.7 1.3-1.5 2.3-2.4 3.1M13 14.7c-.9.3-1.9.5-3 .5-3.3 0-6.1-1.8-8-5.2.9-1.6 2-2.9 3.3-3.7M8.4 8.2a2.4 2.4 0 0 0 3.4 3.4M3 3l14 14',

  /* ---- sending ---- */
  share: c(15, 4.8, 2.2) + c(5, 10, 2.2) + c(15, 15.2, 2.2) + 'M7 9l6-3.2M7 11l6 3.2',
  send: 'M17.3 2.7L2.7 8.2l6 3.1 3.1 6zM17.3 2.7l-8.6 8.6',
  reply: 'M8 4.5L3 9.5l5 5M3 9.5h8.5a5 5 0 0 1 5 5V16',
  'reply-all': 'M6 4.5l-4 5 4 5M10 4.5l-4 5 4 5M6 9.5h6.5a5 5 0 0 1 5 5V16',
  forward: 'M12 4.5l5 5-5 5M17 9.5H8.5a5 5 0 0 0-5 5V16',
  inbox: 'M2.5 11.5l2.3-6.7A1.2 1.2 0 0 1 5.9 4h8.2a1.2 1.2 0 0 1 1.1.8l2.3 6.7V15a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 15zM2.5 11.5h4.3l1 2h4.4l1-2h4.3',
  outbox: 'M3 12v3a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 17 15v-3h-4l-1 1.8H8L7 12zM10 10V3M7 5.8L10 2.8l3 3',
  draft: 'M9 17.5H5.5A1.5 1.5 0 0 1 4 16V4a1.5 1.5 0 0 1 1.5-1.5h6L15.5 6.5v2M11.5 2.5v4h4M16.2 10.7l1.6 1.6-5 5-2.2.6.6-2.2z',
  paperclip: 'M15.5 9.3l-5.8 5.8a3.6 3.6 0 0 1-5.1-5.1l6.3-6.3a2.4 2.4 0 0 1 3.4 3.4L8.2 13.2a1.2 1.2 0 0 1-1.7-1.7l5.3-5.3',
  at: c(10, 10, 2.9) + 'M12.9 7v3.8a2.2 2.2 0 0 0 4.4 0V10a7.3 7.3 0 1 0-3 5.9',
  hash: 'M8 3L6.5 17M13.5 3L12 17M3.5 7.3h13.5M3 12.7h13.5',
  phone: 'M4 3h3l1.5 4-2 1.5a10 10 0 0 0 5 5l1.5-2 4 1.5v3a1.3 1.3 0 0 1-1.3 1.3C8.7 17 3 11.3 2.7 4.3A1.3 1.3 0 0 1 4 3z',
  'chat-plus': BUBBLE + 'M10 6v5.5M7.25 8.75h5.5',

  /* ---- time and place ---- */
  flag: 'M4.5 17.5V3M4.5 4c3.5-2 6 1.5 11.5 0v7.5c-5.5 1.5-8-2-11.5 0',
  history: 'M3.3 7.3a7.2 7.2 0 1 1-.5 3.2M3 3.3v4h4M10 6v4.2l2.9 1.8',
  alarm: c(10, 11, 6) + 'M10 7.8V11l2.2 1.5M2.8 5.3l2.7-2.3M17.2 5.3l-2.7-2.3',
  timer: c(10, 11.3, 6) + 'M10 8v3.3M8 2.5h4M10 2.5v2.8M15 5.8l1.2 1.2',
  hourglass: 'M5 2.8h10M5 17.2h10M6.2 2.8v2.7c0 2.2 3.8 3 3.8 4.5s-3.8 2.3-3.8 4.5v2.7M13.8 2.8v2.7c0 2.2-3.8 3-3.8 4.5s3.8 2.3 3.8 4.5v2.7',
  today: [b(3, 4, 14, 13) + 'M3 8.2h14M7 2.4v3.2M13 2.4v3.2', c(10, 12.6, 1.8)],
  'calendar-plus': b(3, 4, 14, 13) + 'M3 8.2h14M7 2.4v3.2M13 2.4v3.2M10 10.3v4.6M7.7 12.6h4.6',
  'map-pin': 'M10 17.5c-3.7-4-5.5-6.9-5.5-9.5a5.5 5.5 0 0 1 11 0c0 2.6-1.8 5.5-5.5 9.5z' + c(10, 8, 2),
  globe: c(10, 10, 7.3) + 'M2.7 10h14.6M10 2.7c4.3 4.5 4.3 10.1 0 14.6M10 2.7c-4.3 4.5-4.3 10.1 0 14.6',
  compass: c(10, 10, 7.3) + 'M13.3 6.7l-1.9 4.7-4.7 1.9 1.9-4.7z',
  sunrise: 'M2.5 16.5h15M5.5 13a4.5 4.5 0 0 1 9 0M2.5 13h.5M17 13h.5M4.7 7.7l.7.7M15.3 7.7l-.7.7M10 7V2.7M7.8 4.7L10 2.5l2.2 2.2',
  sunset: 'M2.5 16.5h15M5.5 13a4.5 4.5 0 0 1 9 0M2.5 13h.5M17 13h.5M4.7 7.7l.7.7M15.3 7.7l-.7.7M10 2.5V6.7M7.8 4.7L10 6.9l2.2-2.2',
  planet: c(10, 10, 4.6) + 'M6 12.3c-2.7 2-4 3.6-3.5 4.3.9 1.2 5.2-1.2 9.5-5.1 4.3-3.9 6.3-7 5.4-8.2-.5-.7-2.5 0-4.9 1.5',
  thermometer: 'M8 11.3V4.5a2 2 0 0 1 4 0v6.8a3.5 3.5 0 1 1-4 0zM10 8v5.5',

  /* ---- views and windows ---- */
  'zoom-in': LENS + 'M8.7 6.2v5M6.2 8.7h5',
  'zoom-out': LENS + 'M6.2 8.7h5',
  fit: 'M3 7V4.5A1.5 1.5 0 0 1 4.5 3H7M13 3h2.5A1.5 1.5 0 0 1 17 4.5V7M17 13v2.5a1.5 1.5 0 0 1-1.5 1.5H13M7 17H4.5A1.5 1.5 0 0 1 3 15.5V13' + b(6.5, 6.5, 7, 7, .8),
  fullscreen: 'M3 7V4.5A1.5 1.5 0 0 1 4.5 3H7M13 3h2.5A1.5 1.5 0 0 1 17 4.5V7M17 13v2.5a1.5 1.5 0 0 1-1.5 1.5H13M7 17H4.5A1.5 1.5 0 0 1 3 15.5V13',
  'fullscreen-exit': 'M7 3v2.5A1.5 1.5 0 0 1 5.5 7H3M17 7h-2.5A1.5 1.5 0 0 1 13 5.5V3M13 17v-2.5a1.5 1.5 0 0 1 1.5-1.5H17M3 13h2.5A1.5 1.5 0 0 1 7 14.5V17',
  minimise: 'M4 14.5h12',
  maximise: b(3.5, 3.5, 13, 13) + 'M3.5 7h13',
  unmaximise: b(3, 6.5, 10.5, 10.5) + 'M7 6.5V4.5A1.5 1.5 0 0 1 8.5 3h7A1.5 1.5 0 0 1 17 4.5v7a1.5 1.5 0 0 1-1.5 1.5h-2',
  /* put a window away into a pigeonhole */
  tuck: 'M3 8.5V4.5A1.5 1.5 0 0 1 4.5 3h11A1.5 1.5 0 0 1 17 4.5v4M3 8.5h14M10 17.3V11.5M7.3 14L10 11.3l2.7 2.7',
  untuck: 'M3 8.5V4.5A1.5 1.5 0 0 1 4.5 3h11A1.5 1.5 0 0 1 17 4.5v4M3 8.5h14M10 11.3v5.9M7.3 14.6l2.7 2.7 2.7-2.7',
  /* the slatted lid */
  lid: 'M3 16.5V9a6 6 0 0 1 6-6h8v13.5M3.3 7.8H17M3 11h14M3 14.2h14M8.5 17.3h3',
  drawer: b(2.5, 5, 15, 10.5) + 'M7.5 9v1.5h5V9M2.5 8h2',
  pigeonhole: b(2.5, 3, 15, 14) + 'M2.5 10h15M7.5 3v14M12.5 3v14',
  sidebar: b(2.5, 3.5, 15, 13) + 'M7.7 3.5v13M4.6 6.7h1.2M4.6 9.3h1.2',
  'sidebar-right': b(2.5, 3.5, 15, 13) + 'M12.3 3.5v13M14.2 6.7h1.2M14.2 9.3h1.2',
  'split-left': [b(2.5, 3.5, 15, 13) + 'M10 3.5v13', 'M4 4h6v12H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z'],
  'split-right': [b(2.5, 3.5, 15, 13) + 'M10 3.5v13', 'M16 4h-6v12h6a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1z'],
  window: b(2.5, 3.5, 15, 13) + 'M2.5 7.2h15',
  windows: b(2.5, 6.5, 11, 10) + 'M6 6.5V5a1.5 1.5 0 0 1 1.5-1.5H16A1.5 1.5 0 0 1 17.5 5v6.5A1.5 1.5 0 0 1 16 13h-2.5M2.5 9.7h11',
  desktop: b(2.5, 3.5, 15, 10) + 'M10 13.5v3.5M6.5 17h7',
  external: 'M8.5 4H4.5A1.5 1.5 0 0 0 3 5.5v10A1.5 1.5 0 0 0 4.5 17h10a1.5 1.5 0 0 0 1.5-1.5v-4M11.5 3H17v5.5M17 3l-7.5 7.5',

  /* ---- drawing ---- */
  layers: 'M10 3L2.5 7l7.5 4 7.5-4zM2.5 10.3l7.5 4 7.5-4M2.5 13.5l7.5 4 7.5-4',
  'layer-up': 'M10 9.5L2.5 13.3l7.5 3.9 7.5-3.9zM10 9.5V2.5M7.5 5L10 2.5 12.5 5',
  'layer-down': 'M10 2.8L2.5 6.7l7.5 3.8 7.5-3.8zM10 10.5v7M7.5 15l2.5 2.5 2.5-2.5',
  select: 'M4 3l12 6.2-5.2 1.6L8.5 16z',
  marquee: 'M3 6V4.5A1.5 1.5 0 0 1 4.5 3H6M9 3h2M14 3h1.5A1.5 1.5 0 0 1 17 4.5V6M17 9v2M17 14v1.5a1.5 1.5 0 0 1-1.5 1.5H14M11 17H9M6 17H4.5A1.5 1.5 0 0 1 3 15.5V14M3 11V9',
  lasso: 'M6 12.7C4 11.9 2.7 10.5 2.7 8.8 2.7 5.8 6 3.5 10 3.5s7.3 2.3 7.3 5.3-3.3 5.3-7.3 5.3c-.5 0-1 0-1.5-.1' + c(7, 13.5, 1.7) + 'M7 15.2c0 1.2-.7 2-2 2.3',
  hand: 'M6.5 11V5a1.25 1.25 0 0 1 2.5 0v4.5V3.7a1.25 1.25 0 0 1 2.5 0V9.5 4.7a1.25 1.25 0 0 1 2.5 0V10.5 7.5a1.25 1.25 0 0 1 2.5 0v5c0 3-2 5-5 5-2.7 0-4-1-5.3-3.2L3.7 10.7a1.3 1.3 0 0 1 2.1-1.5z',
  pen: 'M3 17l1.2-5.5 5.3-6.2 5.2 5.2-6.2 5.3zM9.5 5.3L12 2.8l5.2 5.2-2.5 2.5M3 17l4.5-4.5',
  'node-edit': 'M3 14.5C5.5 5.5 14.5 5.5 17 14.5' + b(8.3, 5.9, 3.4, 3.4, .5) + 'M3 7.6h5.3M11.7 7.6H17',
  brush: 'M17.2 2.8c-3.7 1.3-7.3 4.7-8.9 7.6l1.9 1.9c2.9-1.6 6.2-5.8 7-9.5zM7.7 11.5c-1.9 0-2.9 1.2-2.9 2.9 0 1.2-.7 2-2 2.1 1.7 1.1 6.5.9 6.9-2.2',
  spray: b(3.5, 7.5, 7, 10) + 'M5.5 7.5V5h3v2.5M3.5 11h7M12.5 4h.01M15 2.7h.01M15 5.3h.01M17.3 4h.01M17.3 6.7h.01',
  line: 'M4 16L16 4',
  rect: b(3, 4.5, 14, 11, 1),
  ellipse: 'M2.5 10a7.5 5.5 0 1 0 15 0a7.5 5.5 0 1 0-15 0z',
  'arrow-line': 'M4 16L15.5 4.5M9 4.5h6.5V11',
  polygon: 'M10 2.8l7 5.1-2.7 8.3H5.7L3 7.9z',
  triangle: 'M10 3.5l7.5 13h-15z',
  diamond: 'M10 2.5l6.5 7.5-6.5 7.5L3.5 10z',
  connector: b(2.5, 3, 5, 5, .8) + b(12.5, 12, 5, 5, .8) + 'M5 8v5.5a1 1 0 0 0 1 1h6.5',
  'sticky-note': 'M3.5 3.5h13v8.3l-4.7 4.7H3.5zM11.8 16.5v-4.7h4.7',
  crop: 'M5.5 2v12.5H18M2 5.5h12.5V18',
  rotate: 'M15.8 7.2a6.6 6.6 0 1 0 .8 3.8M16.5 3.3v4h-4',
  'rotate-left': 'M4.2 7.2a6.6 6.6 0 1 1-.8 3.8M3.5 3.3v4h4',
  flip: 'M10 2.5v15M7 5v10H2.5zM13 5v10h4.5z',
  'flip-vertical': 'M2.5 10h15M5 7h10V2.5zM5 13h10v4.5z',
  resize: 'M8 3H4.5A1.5 1.5 0 0 0 3 4.5v11A1.5 1.5 0 0 0 4.5 17h11a1.5 1.5 0 0 0 1.5-1.5V12M12 3h5v5M17 3l-7 7',
  ruler: 'M2.7 13.3L13.3 2.7l4 4L6.7 17.3zM5.7 10.3l1.7 1.7M8.3 7.7l2.3 2.3M11 5l1.7 1.7',
  palette: ['M10 2.8a7.2 7.2 0 1 0 0 14.4c1.5 0 1.9-1 1.4-2-.6-1.3.2-2.4 1.6-2.4h2a2.2 2.2 0 0 0 2.2-2.4c-.4-4.3-3.5-7.6-7.2-7.6z', c(6.2, 9.7, 1.1) + c(8.7, 6.3, 1.1) + c(12.7, 6.8, 1.1)],
  dropper: 'M11.5 5.5l3 3M10 7l3 3-6.3 6.3-3 .7.7-3zM12 5l1.7-1.7a1.8 1.8 0 0 1 2.6 0l.4.4a1.8 1.8 0 0 1 0 2.6L15 8',
  sliders: 'M3 5.5h7M14.5 5.5H17M3 14.5h2.5M10 14.5h7' + c(12.3, 5.5, 2.2) + c(7.7, 14.5, 2.2),
  contrast: [c(10, 10, 7.3), 'M10 2.7a7.3 7.3 0 0 1 0 14.6z'],
  opacity: ['M10 2.7c3.5 4 5.3 6.7 5.3 9.2a5.3 5.3 0 0 1-10.6 0c0-2.5 1.8-5.2 5.3-9.2z', 'M10 9.5h5a5.3 5.3 0 0 1-5 7.7z'],
  wand: 'M3 17l8.5-8.5M11 6l3 3M14.5 2.5v3M13 4h3M17 8v2.5M15.7 9.2h2.6M7 3v2.5M5.7 4.2h2.6',
  image: b(2.5, 3.5, 15, 13) + 'M3 14.5l4-4.5 3.3 3.3 2.2-2 4.5 4.2' + c(12.7, 7.3, 1.2),
  camera: 'M3 6.5h3l1.3-2h5.4l1.3 2h3A.8.8 0 0 1 17.5 7.3V15a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1V7a.5.5 0 0 1 .5-.5z' + c(10, 11, 2.9),
  film: b(2.5, 3.5, 15, 13) + 'M6 3.5v13M14 3.5v13M2.5 7.8H6M2.5 12.2H6M14 7.8h3.5M14 12.2h3.5',

  /* ---- telling ---- */
  info: [c(10, 10, 7.3) + 'M10 9.2v4.6', c(10, 6.4, 1)],
  warning: ['M10 3l7.7 13.5H2.3zM10 8v4', c(10, 14.2, .95)],
  help: [c(10, 10, 7.3) + 'M7.8 8a2.2 2.2 0 1 1 3.3 1.9c-.8.4-1.1.8-1.1 1.6', c(10, 13.9, 1)],
  error: 'M6.9 2.7h6.2l4.2 4.2v6.2l-4.2 4.2H6.9l-4.2-4.2V6.9zM7.5 7.5l5 5M12.5 7.5l-5 5',
  done: c(10, 10, 7.3) + 'M6.5 10.3l2.4 2.4 4.6-5',
  circle: c(10, 10, 7.3),
  'half-done': [c(10, 10, 7.3), 'M10 5.5a4.5 4.5 0 0 1 0 9z'],
  idea: BULB,
  print: 'M6 7V2.8h8V7M6 14H4a1.5 1.5 0 0 1-1.5-1.5v-4A1.5 1.5 0 0 1 4 7h12a1.5 1.5 0 0 1 1.5 1.5v4A1.5 1.5 0 0 1 16 14h-2M6 11.7h8v5.6H6z',
  refresh: 'M16.5 8A6.8 6.8 0 0 0 4.2 6.7M3.5 12a6.8 6.8 0 0 0 12.3 1.3M16.9 3.7V8h-4.3M3.1 16.3V12h4.3',
  sync: 'M16.5 8A6.8 6.8 0 0 0 4.2 6.7M3.5 12a6.8 6.8 0 0 0 12.3 1.3M16.9 3.7V8h-4.3M3.1 16.3V12h4.3',
  cloud: CLOUD,
  'cloud-off': 'M8 5.6a4.8 4.8 0 0 1 6.7 3.9 3 3 0 0 1 2 4.9M13 15.5H6a3.5 3.5 0 0 1-.5-7M3 3l14 14',
  wifi: ['M2.5 8a11 11 0 0 1 15 0M5.2 11a7 7 0 0 1 9.6 0', c(10, 14.7, 1.4)],
  'wifi-off': ['M2.5 8A11 11 0 0 1 6 5.7M9.5 5a11 11 0 0 1 8 3M5.2 11a7 7 0 0 1 4-1.9M3 3l14 14', c(10, 14.7, 1.4)],
  battery: ['M4 6.5h10A1.5 1.5 0 0 1 15.5 8v4a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 12V8A1.5 1.5 0 0 1 4 6.5zM17.7 8.9v2.2', b(4.3, 8.3, 6, 3.4, .5)],
  plug: 'M7 2.5V7M13 2.5V7M5 7h10v2.5a5 5 0 0 1-10 0zM10 14.5v3',
  cpu: b(5, 5, 10, 10) + b(8, 8, 4, 4, .6) + 'M7.5 2.5V5M12.5 2.5V5M7.5 15v2.5M12.5 15v2.5M2.5 7.5H5M2.5 12.5H5M15 7.5h2.5M15 12.5h2.5',
  database: 'M3.5 5a6.5 2.5 0 1 0 13 0a6.5 2.5 0 1 0-13 0zM3.5 5v10c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5V5M3.5 10c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5',
  server: b(3, 3, 14, 6) + b(3, 11, 14, 6) + 'M6 6h.5M6 14h.5M9.5 6H14M9.5 14H14',
  bug: 'M7 7.5a3 3 0 0 1 6 0' + b(6, 7.5, 8, 9.5, 4) + 'M10 11v6M6 11H3M14 11h3M6.3 14.5l-2.5 1.7M13.7 14.5l2.5 1.7M6.7 8.2L4 6.5M13.3 8.2L16 6.5',
  'chart-bar': 'M3 3v14h14M6.7 14v-4M10.3 14V6.5M14 14V9',
  'chart-line': 'M3 3v14h14M5.5 12.5l3.5-4 3 2.5 4.5-6',
  'chart-pie': 'M9 3.8A6.8 6.8 0 1 0 16.2 11H9zM12 2.7a6 6 0 0 1 5.3 5.3H12z',
  'chart-scatter': ['M3 3v14h14', c(7, 12.5, 1.3) + c(9.5, 8.5, 1.3) + c(13, 10.5, 1.3) + c(15, 5.5, 1.3)],
  function: 'M12.5 3.5c-2.2-.9-3.7.2-4.1 2.5L6.8 14c-.4 2.3-1.7 3.2-3.8 2.5M5.5 8.5H11M11.5 11.5l5 5M16.5 11.5l-5 5',
  sum: 'M15 6V3.5H5L10.5 10 5 16.5h10V14',
  percent: 'M15.5 4.5l-11 11' + c(6, 6, 2.3) + c(14, 14, 2.3),
  equals: 'M4 7.5h12M4 12.5h12',
  divide: ['M4 10h12', c(10, 5.3, 1.3) + c(10, 14.7, 1.3)],
  coin: c(10, 10, 7.3) + 'M12.3 7.3c-.6-.8-1.4-1.1-2.3-1.1-1.4 0-2.4.7-2.4 1.8 0 2.6 4.9 1.3 4.9 4 0 1.1-1.1 1.9-2.5 1.9-1.1 0-2-.4-2.6-1.3M10 4.8v1.4M10 13.9v1.4',
  receipt: 'M4.5 2.7h11v14.6l-1.85-1.3-1.8 1.3L10 16l-1.85 1.3-1.8-1.3-1.85 1.3zM7.5 6.5h5M7.5 10h5',
  cart: ['M2.3 3.5h2.2l2 9h8.8l1.7-6.5H5.3', c(7.5, 15.7, 1.5) + c(14, 15.7, 1.5)],
  gift: b(3, 7, 14, 3.7, .8) + 'M4.3 10.7v6.5h11.4v-6.5M10 7v10.2M10 7C8.7 3.5 5.5 2.7 5.5 5c0 1.3 1.5 2 4.5 2zM10 7c1.3-3.5 4.5-4.3 4.5-2 0 1.3-1.5 2-4.5 2z',
  card: b(2.5, 4.5, 15, 11) + 'M2.5 8.2h15M5.5 12.2h3.5',
  cards: b(2.7, 5.5, 11.3, 11.5) + 'M6 3h9.5A1.5 1.5 0 0 1 17 4.5V13.5M5.7 9h5.3M5.7 12h3',
  dice: [b(3, 3, 14, 14, 2), c(7, 7, 1.2) + c(13, 7, 1.2) + c(10, 10, 1.2) + c(7, 13, 1.2) + c(13, 13, 1.2)],
  trophy: 'M6 3h8v5a4 4 0 0 1-8 0zM6 4.5H3c0 3 1 4.5 3.4 4.7M14 4.5h3c0 3-1 4.5-3.4 4.7M10 12v3M6.5 17.3c0-1.5 1.3-2.3 3.5-2.3s3.5.8 3.5 2.3z',
  heart: 'M10 16.7C5 13.3 2.5 10.6 2.5 7.5A3.8 3.8 0 0 1 10 6.3a3.8 3.8 0 0 1 7.5 1.2c0 3.1-2.5 5.8-7.5 9.2z',
  'heart-filled': ['M10 16.7C5 13.3 2.5 10.6 2.5 7.5A3.8 3.8 0 0 1 10 6.3a3.8 3.8 0 0 1 7.5 1.2c0 3.1-2.5 5.8-7.5 9.2z', 'M10 16.7C5 13.3 2.5 10.6 2.5 7.5A3.8 3.8 0 0 1 10 6.3a3.8 3.8 0 0 1 7.5 1.2c0 3.1-2.5 5.8-7.5 9.2z'],
  smile: [c(10, 10, 7.3) + 'M6.7 11.8c1.5 2.5 5.1 2.5 6.6 0', c(7.6, 8, 1) + c(12.4, 8, 1)],
  'thumb-up': 'M3 9h3v8H3zM6 9.5l3.3-6.3c1.5 0 2.2 1 1.9 2.5L10.7 8H15a1.7 1.7 0 0 1 1.7 2.1l-1.2 5.4A2 2 0 0 1 13.5 17H6',
  bookmark: 'M5 4a1.3 1.3 0 0 1 1.3-1.3h7.4A1.3 1.3 0 0 1 15 4v13.3l-5-3.8-5 3.8z',
  book: BOOK + 'M4 14.5h12M7.5 6h5',
  graph: c(4.7, 14.3, 2.2) + c(10, 5, 2.2) + c(15.5, 12.5, 2.2) + 'M5.8 12.4L8.9 6.9M11.5 6.6l2.8 4M6.9 14l6.5-1.1',
  tree: b(2.5, 3, 6, 4, .8) + b(11.5, 8, 6, 4, .8) + b(11.5, 13.5, 6, 4, .8) + 'M5 7v7.5a1 1 0 0 0 1 1h5.5M5 10h6.5',
  branch: c(5.5, 4.7, 2) + c(5.5, 15.3, 2) + c(14.5, 6.7, 2) + 'M5.5 6.7v6.6M14.5 8.7c0 3-9 1.5-9 4.6',
  wrap: 'M3 4.5h14M3 10h10.7a2.75 2.75 0 0 1 0 5.5H10M12 13.4l-2.1 2.1 2.1 2.1M3 15.5h3.5',
  scales: 'M10 3v13.5M6.5 16.5h7M4 5.5h12M4.2 5.5l-2.4 5.6a2.45 2.45 0 0 0 4.8 0zM15.8 5.5l-2.4 5.6a2.45 2.45 0 0 0 4.8 0z',
  'join-cells': 'M3 4h14v12H3zM10 4v2.2M10 13.8V16M5.5 10h2.8M11.7 10h2.8M7 8.3L8.7 10 7 11.7M13 8.3L11.3 10l1.7 1.7',
  merge: c(5.5, 4.7, 2) + c(5.5, 15.3, 2) + c(14.5, 12.3, 2) + 'M5.5 6.7v6.6M5.5 6.7c0 4 3.5 5.6 7 5.6',
  commit: c(10, 10, 3) + 'M2.5 10H7M13 10h4.5',
  'terminal-prompt': 'M4 5l5 5-5 5M11 15.5h6',
  braces: 'M7.5 3C5 3 5.5 5 5.5 7S4.8 10 3 10c1.8 0 2.5 1 2.5 3s-.5 4 2 4M12.5 3c2.5 0 2 2 2 4s.7 3 2.5 3c-1.8 0-2.5 1-2.5 3s.5 4-2 4',
  regex: ['M13 3.5v7M10 5.2l6 3.6M16 5.2l-6 3.6', b(4, 12.7, 3.2, 3.2, .5)],
  replace: 'M3 7V5.5A1.5 1.5 0 0 1 4.5 4H9M7 2l2 2-2 2M17 13v1.5a1.5 1.5 0 0 1-1.5 1.5H11M13 14l-2 2 2 2' + b(11.5, 3, 5.5, 5.5, 1) + b(3, 11.5, 5.5, 5.5, 1),
  keyboard: b(2, 5, 16, 10.5) + 'M5 8.3h.5M8 8.3h.5M11.5 8.3h.5M14.5 8.3h.5M5 10.7h.5M14.5 10.7h.5M7 12.8h6',
  mouse: b(5.5, 2.5, 9, 15, 4.5) + 'M10 5.5V8.5',
  'phone-device': b(5, 2.5, 10, 15) + 'M9 15h2',
  drag: ['', c(7.3, 4.8, 1.2) + c(12.7, 4.8, 1.2) + c(7.3, 10, 1.2) + c(12.7, 10, 1.2) + c(7.3, 15.2, 1.2) + c(12.7, 15.2, 1.2)],
  stamp: 'M8 11V8.7C7 8 6.7 7 6.7 5.8a3.3 3.3 0 0 1 6.6 0C13.3 7 13 8 12 8.7V11M3.5 14v-1.5A1.5 1.5 0 0 1 5 11h10a1.5 1.5 0 0 1 1.5 1.5V14zM4 17h12',
  inkwell: 'M7.5 7.5V5h5v2.5M4 16.5v-3a6 6 0 0 1 12 0v3zM4.3 12.5h11.4M12 5l4-3',
  bolt: 'M11.3 2.5L4.7 11.3h4.6l-.9 6.2 6.9-9.3h-4.8z',
  target: [c(10, 10, 7.3) + c(10, 10, 4), c(10, 10, 1.3)],
  puzzle: 'M8 4.5a1.7 1.7 0 0 1 3.4 0v1H15A1 1 0 0 1 16 6.5v3h-1a1.7 1.7 0 0 0 0 3.4h1v3a1 1 0 0 1-1 1h-3v-1a1.7 1.7 0 0 0-3.4 0v1h-4a1 1 0 0 1-1-1v-3.5h1a1.5 1.5 0 0 0 0-3h-1V6.5a1 1 0 0 1 1-1H8z',
  language: 'M2.7 5h9M7.2 3v2M4.5 5c.7 3 3 5.5 6 6.7M10 5c-.7 3.3-3.3 6-7 7.3M10.3 17l3.5-8 3.5 8M11.5 14.3h4.7',
  accessibility: [c(10, 10, 7.3) + 'M6.2 8.2l3.8.9 3.8-.9M10 9.1v2.4l-2 3.4M10 11.5l2 3.4', c(10, 6, 1.1)],
  leaf: 'M4 16.5c0-8 4-12.5 13-13 .5 8.5-3.5 13-9.5 13-1 0-2-.3-2.8-.9M4 16.5c1.5-3.5 4-6 7.5-7.5',
  flame: 'M10 17.3a5 5 0 0 1-5-5c0-3.3 3.3-4.8 3.7-9.6 2.8 1.3 3.8 3.8 3.5 6 .8-.3 1.3-1 1.5-1.9 1 1.7 1.3 3.5 1.3 5.5a5 5 0 0 1-5 5z',
  cup: 'M4 6h10v6.5A3.5 3.5 0 0 1 10.5 16h-3A3.5 3.5 0 0 1 4 12.5zM14 7.5h1.3a2.2 2.2 0 0 1 0 4.5H14M3.5 17.7h11',
  home: 'M3 9.5L10 3l7 6.5M5 8v8.5h3.7v-4.7h2.6v4.7H15V8',
  briefcase: b(2.5, 6, 15, 10.5) + 'M7 6V4.5A1.5 1.5 0 0 1 8.5 3h3A1.5 1.5 0 0 1 13 4.5V6M2.5 10.5h15M10 9.7v1.7',
} satisfies Record<string, Drawing>;

/** Other names people reach for, pointing at the same drawings. */
const aliases = {
  x: 'close', cross: 'close', add: 'plus', remove: 'minus', cancel: 'close', tick: 'check',
  up: 'chevron-up', down: 'chevron-down', left: 'chevron-left', right: 'chevron-right', back: 'arrow-left',
  'align-center': 'align-centre', center: 'align-centre', h1: 'heading-1', h2: 'heading-2', h3: 'heading-3',
  minimize: 'minimise', maximize: 'maximise', delete: 'trash', bin: 'trash', rename: 'pencil', adjust: 'sliders',
  numbered: 'number-list', 'list-check': 'check-list', checklist: 'check-list', album: 'photos', email: 'mail', letter: 'mail',
  'add-user': 'user-plus', logout: 'sign-out', dark: 'moon', light: 'sun', gear: 'settings', picture: 'image', photo: 'image',
  comment: 'chat', message: 'chat', event: 'calendar', task: 'tasks', note: 'notes', person: 'user', contact: 'user',
  attach: 'paperclip', attachment: 'paperclip', tie: 'string', ties: 'string', versions: 'history', copies: 'history',
  location: 'map-pin', speaker: 'volume', 'volume-high': 'volume', 'volume-off': 'mute', skip: 'next', rewind: 'previous',
  'dots': 'more', ellipsis: 'more', 'open-external': 'external', cog: 'settings', 'put-back': 'restore', square: 'rect', oval: 'ellipse',
  lightbulb: 'idea', money: 'coin', chart: 'chart-bar', calculate: 'calculator', printer: 'print', reload: 'refresh', favourite: 'star',
  'redo-2': 'redo', 'eye-closed': 'eye-off', fill: 'bucket', shape: 'polygon', type: 'text', 'check-circle': 'done', 'cloud-sync': 'sync',
} satisfies Record<string, keyof typeof drawings>;

export type IconName = keyof typeof drawings | keyof typeof aliases;
/** Every icon that is drawn, without the aliases. */
export const iconNames = Object.keys(drawings) as IconName[];
export const isIcon = (name: string): name is IconName => name in drawings || name in aliases;

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name' | 'children'> {
  /** Any IconName. Other text is allowed for names that come from data, and draws a visible stand-in. */
  name: IconName | (string & {});
  size?: number;
  /** Gives the icon a spoken name. Leave out when text next to it says the same. */
  title?: string;
  className?: string;
  style?: CSSProperties;
}

const reported = new Set<string>();

export function Icon({ name, size = 20, title, className, style, ...rest }: IconProps) {
  const key = (name in aliases ? aliases[name as keyof typeof aliases] : name) as keyof typeof drawings;
  let drawing: Drawing | undefined = Object.hasOwn(drawings, key) ? drawings[key] : undefined;
  if (drawing === undefined) {
    if (!reported.has(name)) { reported.add(name); console.error(`Rolltop has no icon called "${name}"`); }
    drawing = 'M3.5 3.5h13v13h-13zM3.5 3.5l13 13M16.5 3.5l-13 13';
  }
  const line = typeof drawing === 'string' ? drawing : drawing[0];
  const fill = typeof drawing === 'string' ? '' : drawing[1];
  // Large icons keep a fine pen line, small ones do not vanish.
  const stroke = size > 24 ? 1.6 * Math.sqrt(22 / size) : size < 16 ? 1.8 : 1.6;
  return (
    <svg
      {...rest}
      className={className ? `rk-icon ${className}` : 'rk-icon'} style={style}
      width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={stroke}
      strokeLinecap="round" strokeLinejoin="round" focusable="false"
      role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} data-icon={name}
    >
      {line ? <path d={line} /> : null}
      {fill ? <path d={fill} fill="currentColor" stroke="none" /> : null}
    </svg>
  );
}

const byEnding: Record<string, IconName> = {
  md: 'notes', txt: 'file-text', rtf: 'write', doc: 'write', docx: 'write', rtdoc: 'write',
  csv: 'file-sheet', tsv: 'file-sheet', xlsx: 'file-sheet', sheet: 'file-sheet', slides: 'file-slides', pptx: 'file-slides',
  pdf: 'file-pdf', epub: 'file-book', zip: 'file-zip', gz: 'file-zip', tar: 'file-zip',
  js: 'file-code', ts: 'file-code', tsx: 'file-code', jsx: 'file-code', json: 'file-code', css: 'file-code', html: 'file-code', xml: 'file-code', py: 'file-code', sh: 'file-code', sql: 'file-code', yml: 'file-code', yaml: 'file-code',
  svg: 'vector', ttf: 'file-font', otf: 'file-font', woff: 'file-font', woff2: 'file-font', ics: 'calendar', vcf: 'user',
};

/** The icon for a file or folder, from its name and type. */
export function fileIcon(node: { name: string; kind?: string; mime?: string | null }): IconName {
  if (node.kind === 'folder') return 'folder';
  const ending = node.name.includes('.') ? node.name.slice(node.name.lastIndexOf('.') + 1).toLowerCase() : '';
  if (byEnding[ending]) return byEnding[ending];
  const mime = node.mime ?? '';
  if (mime.startsWith('image/')) return 'file-image';
  if (mime.startsWith('audio/')) return 'file-audio';
  if (mime.startsWith('video/')) return 'file-video';
  if (mime.startsWith('text/')) return 'file-text';
  return 'file';
}

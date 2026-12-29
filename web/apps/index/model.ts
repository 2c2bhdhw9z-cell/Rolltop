// What a box, a field, a view and a card are, and everything that can be worked out from them without a screen.
import { compute, renameInFormula, type FormulaValue } from './formula.ts';

export type FieldType = 'text' | 'long' | 'number' | 'date' | 'choice' | 'choices' | 'check' | 'rating' | 'link' | 'file' | 'relation' | 'formula';
export type ViewKind = 'cards' | 'table' | 'board' | 'gallery' | 'calendar' | 'form';
export interface Option { name: string; tone: string }
export interface Field {
  id: string; name: string; type: FieldType; hint?: string;
  options?: Option[]; unit?: string; decimals?: number; target?: string; formula?: string;
}
export interface Filter { field: string; op: string; value?: any }
export interface Sort { field: string; dir: 'asc' | 'desc' }
export interface FormSetup { intro?: string; fields: string[]; required: string[]; done?: string }
export interface View {
  id: string; name: string; kind: ViewKind; filters: Filter[]; match: 'all' | 'any'; sort: Sort[]; group?: string; hidden: string[];
  /** The choice field of a board, the date field of a calendar, the file field of a gallery. */
  by?: string; widths?: Record<string, number>; folded?: string[]; sums?: Record<string, string>; form?: FormSetup; fit?: 'cover' | 'contain';
}
export interface Box { name: string; tone: string; order: number; titleName: string; one: string; fields: Field[]; views: View[] }
export interface FileLink { id: string; name: string }
/** `values` holds what a person can read (so that Find sees it), `links` holds ids of files and cards. */
export interface Card { box: string; title: string; values: Record<string, any>; links: Record<string, any[]>; body?: string; order: number; example?: boolean; remind?: Record<string, string> }
export type Rec<T> = T & { id: string; createdAt: number; updatedAt: number };
export type BoxRec = Rec<Box>;
export type CardRec = Rec<Card>;
/** Everything needed to work out relations and formulas. */
export interface World { boxes: Map<string, BoxRec>; cards: Map<string, CardRec>; today: string }

export const TONES = ['plum', 'sky', 'moss', 'rust', 'brass', 'rose', 'teal', 'ink'];
export const TYPES: { type: FieldType; label: string; icon: string; hint: string }[] = [
  { type: 'text', label: 'Text', icon: 'text', hint: 'One line' },
  { type: 'long', label: 'Long text', icon: 'align-left', hint: 'As many lines as you like' },
  { type: 'number', label: 'Number', icon: 'hash', hint: 'With a unit if you want one' },
  { type: 'date', label: 'Date', icon: 'calendar', hint: 'A day' },
  { type: 'choice', label: 'Choice', icon: 'circle', hint: 'One of a list' },
  { type: 'choices', label: 'Several choices', icon: 'check-list', hint: 'Any number of a list' },
  { type: 'check', label: 'Checkbox', icon: 'check', hint: 'Yes or no' },
  { type: 'rating', label: 'Rating', icon: 'star', hint: 'One to five stars' },
  { type: 'link', label: 'Link', icon: 'link', hint: 'A web address' },
  { type: 'file', label: 'Files', icon: 'paperclip', hint: 'Pictures and other files' },
  { type: 'relation', label: 'Cards of a box', icon: 'string', hint: 'Points to other cards' },
  { type: 'formula', label: 'Formula', icon: 'function', hint: 'Worked out from other fields' },
];
export const typeOf = (t: FieldType) => TYPES.find((x) => x.type === t)!;
export const KINDS: { kind: ViewKind; label: string; icon: string }[] = [
  { kind: 'cards', label: 'Cards', icon: 'index' }, { kind: 'table', label: 'Table', icon: 'table' }, { kind: 'board', label: 'Board', icon: 'columns' },
  { kind: 'gallery', label: 'Gallery', icon: 'image' }, { kind: 'calendar', label: 'Calendar', icon: 'calendar' }, { kind: 'form', label: 'Form', icon: 'pencil' },
];
export const kindOf = (k: ViewKind) => KINDS.find((x) => x.kind === k) ?? KINDS[0];

export const uid = () => { const a = new Uint8Array(6); crypto.getRandomValues(a); return [...a].map((b) => (b % 36).toString(36)).join('') + (Date.now() % 1679616).toString(36); };
export const newView = (kind: ViewKind, name = kindOf(kind).label, more: Partial<View> = {}): View => ({ id: uid(), name, kind, filters: [], match: 'all', sort: [], hidden: [], ...more });

/* ---- fields ---- */

export const titleField = (box: Box): Field => ({ id: 'title', name: box.titleName || 'Name', type: 'text' });
/** The heading and all fields, in order. */
export const allFields = (box: Box): Field[] => [titleField(box), ...box.fields];
const EXTRA: Field[] = [{ id: 'createdAt', name: 'Added on', type: 'date' }, { id: 'updatedAt', name: 'Changed on', type: 'date' }];
export const sortableFields = (box: Box): Field[] => [...allFields(box).filter((f) => f.type !== 'file'), ...EXTRA];
export const fieldOf = (box: Box, id: string | undefined): Field | undefined => (id === undefined ? undefined : id === 'title' ? titleField(box) : box.fields.find((f) => f.id === id) ?? EXTRA.find((f) => f.id === id));
export const groupable = (box: Box) => allFields(box).filter((f) => !['long', 'file', 'link'].includes(f.type));
export const visibleFields = (box: Box, view: View) => box.fields.filter((f) => !view.hidden.includes(f.id));

const pad = (n: number, l = 2) => String(n).padStart(l, '0');
export const dayOf = (t: number | Date) => { const d = new Date(t); return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
export const toDate = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const shiftDay = (k: string, n: number) => { const d = toDate(k); d.setDate(d.getDate() + n); return dayOf(d); };

/** The value of a field, in the shape of its type; `null` when there is none. */
export function valueOf(card: CardRec, f: Field, w: World): any {
  if (f.id === 'title') return card.title || null;
  if (f.id === 'createdAt' || f.id === 'updatedAt') return dayOf((card as any)[f.id]);
  if (f.type === 'relation') { const l = (card.links?.[f.id] ?? []).filter((id) => w.cards.has(id)); return l.length ? l : null; }
  if (f.type === 'file') { const l = card.links?.[f.id] ?? []; return l.length ? l : null; }
  if (f.type === 'formula') { const r = formulaOf(card, f, w); return r.error ? null : r.value; }
  const v = card.values?.[f.id];
  if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return null;
  if (f.type === 'check') return v === true; if (f.type === 'rating') return Number(v) || null;
  return v;
}
export function formulaOf(card: CardRec, f: Field, w: World): { value: FormulaValue; error?: string } {
  const box = w.boxes.get(card.box); if (!box) return { value: null };
  try { return { value: compute(f.formula || '', card, box, w, [f.id]) }; } catch (e: any) { return { value: null, error: e?.message || 'This formula does not work.' }; }
}
/** A new card with one value set; used by every editor. */
export function withValue(card: CardRec, f: Field, v: any): CardRec {
  if (f.id === 'title') return { ...card, title: String(v ?? '') };
  if (f.type === 'relation' || f.type === 'file') { const links = { ...card.links }; if (v?.length) links[f.id] = v; else delete links[f.id]; return { ...card, links }; }
  const values = { ...card.values }; if (v === null || v === undefined || v === '' || v === false || (Array.isArray(v) && !v.length)) delete values[f.id]; else values[f.id] = v; return { ...card, values };
}

/* ---- words for values ---- */

const nf = new Map<string, Intl.NumberFormat>();
export function formatNumber(n: number, decimals?: number) { const k = String(decimals ?? ''); let f = nf.get(k); if (!f) nf.set(k, (f = new Intl.NumberFormat(undefined, decimals === undefined ? { maximumFractionDigits: 6 } : { minimumFractionDigits: decimals, maximumFractionDigits: decimals }))); return f.format(n === 0 ? 0 : n); }
const df = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
export const formatDayKey = (k: string) => (isDay(k) ? df.format(toDate(k)) : k);
const UNIT_FIRST = /^[$£€¥₹]$/;
export const withUnit = (text: string, unit?: string) => (!unit ? text : UNIT_FIRST.test(unit) ? (text.startsWith('-') ? `-${unit}${text.slice(1)}` : `${unit}${text}`) : `${text}${unit === '%' ? '' : ' '}${unit}`);
export const cardTitle = (c: Pick<Card, 'title'> | undefined) => c?.title?.trim() || 'No heading yet';

/** A value as text a person reads: for cells, search, export and print. */
export function textOf(card: CardRec, f: Field, w: World): string {
  const v = valueOf(card, f, w); if (v === null) return '';
  return wordsFor(v, f, w);
}
export function wordsFor(v: any, f: Field, w: World): string {
  if (v === null || v === undefined) return '';
  switch (f.type) {
    case 'number': return withUnit(formatNumber(v, f.decimals), f.unit);
    case 'date': return formatDayKey(v);
    case 'choices': return v.join(', ');
    case 'check': return v ? 'Yes' : '';
    case 'rating': return `${v} of 5`;
    case 'file': return v.map((x: FileLink) => x.name).join(', ');
    case 'relation': return v.map((id: string) => cardTitle(w.cards.get(id))).join(', ');
    case 'formula': return typeof v === 'number' ? withUnit(formatNumber(v, f.decimals ?? (Number.isInteger(v) ? 0 : 2)), f.unit) : v === true ? 'Yes' : v === false ? 'No' : Array.isArray(v) ? v.map((x) => wordsFor(x, f, w)).join(', ') : isDay(v) ? formatDayKey(v) : String(v);
    default: return String(v);
  }
}

/* ---- search, filter ---- */

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function finds(card: CardRec, box: Box, words: string[], w: World) {
  if (!words.length) return true;
  const all = fold([card.title, ...box.fields.map((f) => textOf(card, f, w)), card.body ?? ''].join('\n')); return words.every((x) => all.includes(x));
}
export const wordsIn = (q: string) => fold(q).split(/\s+/).filter(Boolean);

export interface Op { op: string; label: string; needs?: 'text' | 'number' | 'day' | 'count' | 'option' | 'card' }
const EMPTY: Op[] = [{ op: 'empty', label: 'is empty' }, { op: 'filled', label: 'is filled in' }];
const TEXT: Op[] = [{ op: 'has', label: 'contains', needs: 'text' }, { op: 'hasnt', label: 'does not contain', needs: 'text' }, { op: 'is', label: 'is exactly', needs: 'text' }, { op: 'starts', label: 'starts with', needs: 'text' }, ...EMPTY];
const NUM = (needs: 'number'): Op[] => [{ op: 'eq', label: 'is', needs }, { op: 'ne', label: 'is not', needs }, { op: 'gt', label: 'is more than', needs }, { op: 'ge', label: 'is at least', needs }, { op: 'lt', label: 'is less than', needs }, { op: 'le', label: 'is at most', needs }, ...EMPTY];
const DAY: Op[] = [{ op: 'on', label: 'is on', needs: 'day' }, { op: 'before', label: 'is before', needs: 'day' }, { op: 'after', label: 'is after', needs: 'day' }, { op: 'next', label: 'is in the next days', needs: 'count' }, { op: 'last', label: 'was in the last days', needs: 'count' }, { op: 'past', label: 'is in the past' }, { op: 'future', label: 'is today or later' }, { op: 'month', label: 'is in this month' }, { op: 'year', label: 'is in this year' }, ...EMPTY];
export const opsFor = (f: Field): Op[] => {
  switch (f.type) {
    case 'number': case 'rating': return NUM('number'); case 'date': return DAY;
    case 'choice': return [{ op: 'any', label: 'is one of', needs: 'option' }, { op: 'none', label: 'is none of', needs: 'option' }, ...EMPTY];
    case 'choices': return [{ op: 'any', label: 'has one of', needs: 'option' }, { op: 'all', label: 'has all of', needs: 'option' }, { op: 'none', label: 'has none of', needs: 'option' }, ...EMPTY];
    case 'check': return [{ op: 'yes', label: 'is ticked' }, { op: 'no', label: 'is not ticked' }];
    case 'relation': return [{ op: 'points', label: 'points to', needs: 'card' }, ...EMPTY]; case 'file': return EMPTY;
    case 'formula': return [...TEXT.slice(0, 2), ...NUM('number')]; default: return TEXT;
  }
};
export const opOf = (f: Field, op: string) => opsFor(f).find((o) => o.op === op);
export const usable = (x: Filter, f: Field | undefined) => { if (!f) return false; const o = opOf(f, x.op); return !!o && (!o.needs || (Array.isArray(x.value) ? x.value.length > 0 : x.value !== undefined && x.value !== null && x.value !== '')); };

export function matches(card: CardRec, x: Filter, box: Box, w: World): boolean {
  const f = fieldOf(box, x.field); if (!f || !usable(x, f)) return true; // half-made filters do not hide anything
  const v = valueOf(card, f, w); const q = x.value; const none = v === null || v === false;
  switch (x.op) {
    case 'empty': return none; case 'filled': return !none; case 'yes': return v === true; case 'no': return v !== true;
    case 'has': return !none && fold(wordsFor(v, f, w)).includes(fold(q)); case 'hasnt': return none || !fold(wordsFor(v, f, w)).includes(fold(q));
    case 'is': return !none && fold(String(v).trim()) === fold(String(q).trim()); case 'starts': return !none && fold(String(v)).startsWith(fold(q));
    case 'eq': return typeof v === 'number' && Math.abs(v - q) < 1e-9; case 'ne': return !(typeof v === 'number' && Math.abs(v - q) < 1e-9);
    case 'gt': return typeof v === 'number' && v > q; case 'ge': return typeof v === 'number' && v >= q; case 'lt': return typeof v === 'number' && v < q; case 'le': return typeof v === 'number' && v <= q;
    case 'on': return v === q; case 'before': return !none && v < q; case 'after': return !none && v > q;
    case 'next': return !none && v >= w.today && v <= shiftDay(w.today, Number(q)); case 'last': return !none && v <= w.today && v >= shiftDay(w.today, -Number(q));
    case 'past': return !none && v < w.today; case 'future': return !none && v >= w.today; case 'month': return !none && v.slice(0, 7) === w.today.slice(0, 7); case 'year': return !none && v.slice(0, 4) === w.today.slice(0, 4);
    case 'any': return !none && (Array.isArray(v) ? v.some((o) => q.includes(o)) : q.includes(v)); case 'all': return Array.isArray(v) && q.every((o: string) => v.includes(o)); case 'none': return none || !(Array.isArray(v) ? v.some((o) => q.includes(o)) : q.includes(v));
    case 'points': return Array.isArray(v) && v.includes(q);
  }
  return true;
}
export function passes(card: CardRec, view: Pick<View, 'filters' | 'match'>, box: Box, w: World) {
  const live = view.filters.filter((x) => usable(x, fieldOf(box, x.field))); if (!live.length) return true;
  return view.match === 'any' ? live.some((x) => matches(card, x, box, w)) : live.every((x) => matches(card, x, box, w));
}
/** What a new card needs so that it does not vanish behind the filter at once. */
export function fromFilters(view: View, box: Box, w: World): { f: Field; v: any }[] {
  if (view.match === 'any') return [];
  const out: { f: Field; v: any }[] = [];
  for (const x of view.filters) {
    const f = fieldOf(box, x.field); if (!f || !usable(x, f) || ['title', 'createdAt', 'updatedAt'].includes(f.id)) continue;
    if (x.op === 'any') out.push({ f, v: f.type === 'choices' ? [x.value[0]] : x.value[0] }); else if (x.op === 'all') out.push({ f, v: x.value });
    else if (x.op === 'yes') out.push({ f, v: true }); else if (x.op === 'is' && f.type !== 'formula') out.push({ f, v: x.value }); else if (['eq', 'ge', 'le'].includes(x.op) && f.type !== 'formula') out.push({ f, v: x.value });
    else if (x.op === 'on') out.push({ f, v: x.value }); else if (['next', 'last', 'future', 'month', 'year'].includes(x.op)) out.push({ f, v: w.today }); else if (x.op === 'points') out.push({ f, v: [x.value] });
  }
  return out;
}

/* ---- order ---- */

const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export const compareText = (a: string, b: string) => coll.compare(a, b);
/** For headings "The Dispossessed" stands under D, as in a library. */
export const filing = (t: string) => t.trim().replace(/^["'“‘(\[]+/, '').replace(/^(the|a|an)\s+(?=\S)/i, '');
function compareBy(a: CardRec, b: CardRec, f: Field, dir: 1 | -1, w: World) {
  const x = valueOf(a, f, w), y = valueOf(b, f, w);
  if (f.type === 'check') return dir * (Number(x === true) - Number(y === true));
  if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1; // nothing always goes last
  if (f.id === 'title') return dir * coll.compare(filing(x), filing(y));
  if (typeof x === 'number' && typeof y === 'number') return dir * (x - y);
  if (f.type === 'choice') { const o = (v: string) => { const i = f.options?.findIndex((p) => p.name === v) ?? -1; return i < 0 ? 999 : i; }; return dir * (o(x) - o(y) || coll.compare(x, y)); }
  if (typeof x === 'boolean' || typeof y === 'boolean') return dir * (Number(x) - Number(y));
  return dir * coll.compare(wordsFor2(x, f, w), wordsFor2(y, f, w));
}
const wordsFor2 = (v: any, f: Field, w: World) => (isDay(v) ? v : wordsFor(v, f, w));
export function sortCards(cards: CardRec[], sort: Sort[], box: Box, w: World): CardRec[] {
  const keys = sort.map((s) => ({ f: fieldOf(box, s.field), dir: (s.dir === 'desc' ? -1 : 1) as 1 | -1 })).filter((s) => s.f);
  return [...cards].sort((a, b) => { for (const k of keys) { const c = compareBy(a, b, k.f!, k.dir, w); if (c) return c; } return a.order - b.order || a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1); });
}
/** The cards of a view, filtered, searched and in order. */
export function pick(cards: CardRec[], box: BoxRec, view: View, words: string[], w: World) {
  return sortCards(cards.filter((c) => c.box === box.id && passes(c, view, box, w) && finds(c, box, words, w)), view.sort, box, w);
}

/* ---- groups ---- */

export interface Group { key: string; label: string; tone?: string; cards: CardRec[]; /** What a card gets when it is made in or dropped into this group. */ value?: any; canSet: boolean }
const NONE = '\u0000none';
export const initial = (t: string) => { const c = fold(filing(t)).match(/[\p{L}\p{N}]/u)?.[0]?.toUpperCase() ?? ''; return /\p{L}/u.test(c) ? c : c ? '0-9' : ''; };
const monthName = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
export function groupCards(cards: CardRec[], f: Field, box: Box, w: World, allOptions = false): Group[] {
  const map = new Map<string, Group>(); const put = (key: string, make: () => Omit<Group, 'cards' | 'key'>, c?: CardRec) => { let g = map.get(key); if (!g) map.set(key, (g = { key, cards: [], ...make() })); if (c) g.cards.push(c); };
  const no = (c?: CardRec) => put(NONE, () => ({ label: f.type === 'date' ? 'No date' : f.type === 'rating' ? 'Not rated' : `No ${f.name.toLowerCase()}`, value: null, canSet: f.type !== 'formula' && f.id !== 'title' }), c);
  if (f.type === 'choice' || f.type === 'choices') for (const o of f.options ?? []) put(o.name, () => ({ label: o.name, tone: o.tone, value: f.type === 'choices' ? [o.name] : o.name, canSet: true }));
  if (allOptions) no();
  for (const c of cards) {
    const v = valueOf(c, f, w);
    if (f.type === 'check') { put(v ? 'yes' : 'no', () => ({ label: v ? f.name : `Not ${f.name.toLowerCase()}`, value: v === true, canSet: true }), c); continue; }
    if (v === null) { no(c); continue; }
    if (f.id === 'title') { const l = initial(v); put(l || NONE, () => ({ label: l || 'Other signs', canSet: false }), c); continue; }
    switch (f.type) {
      case 'date': put(v.slice(0, 7), () => ({ label: monthName.format(toDate(v)), canSet: false }), c); break;
      case 'choices': case 'relation': for (const o of v as string[]) put(o, () => ({ label: f.type === 'relation' ? cardTitle(w.cards.get(o)) : o, tone: f.options?.find((p) => p.name === o)?.tone, value: [o], canSet: true }), c); break;
      case 'rating': put(String(v), () => ({ label: v === 1 ? '1 star' : `${v} stars`, value: v, canSet: true }), c); break;
      case 'text': put(fold(String(v)), () => ({ label: String(v), value: v, canSet: true }), c); break;
      default: put(String(v), () => ({ label: wordsFor(v, f, w), value: v, canSet: f.type !== 'formula' }), c);
    }
  }
  const list = [...map.values()].filter((g) => allOptions || g.cards.length);
  if (f.type !== 'choice' && f.type !== 'choices') list.sort((a, b) => (a.key === NONE ? 1 : b.key === NONE ? -1 : f.type === 'rating' ? Number(b.key) - Number(a.key) : f.type === 'check' ? (a.key === 'yes' ? -1 : 1) : f.type === 'date' ? (a.key < b.key ? -1 : 1) : a.key === '0-9' ? 1 : b.key === '0-9' ? -1 : coll.compare(f.type === 'relation' || f.type === 'text' ? a.label : a.key, f.type === 'relation' || f.type === 'text' ? b.label : b.key)));
  else list.sort((a, b) => Number(a.key === NONE) - Number(b.key === NONE)); // stable: options keep their order
  return list;
}

/* ---- column sums ---- */

export const SUMS: { id: string; label: string; short: string; nums?: boolean }[] = [
  { id: 'filled', label: 'Filled in', short: 'filled' }, { id: 'empty', label: 'Empty', short: 'empty' }, { id: 'different', label: 'Different values', short: 'different' },
  { id: 'sum', label: 'Sum', short: 'sum', nums: true }, { id: 'average', label: 'Average', short: 'average', nums: true }, { id: 'min', label: 'Smallest', short: 'smallest', nums: true }, { id: 'max', label: 'Largest', short: 'largest', nums: true },
];
export function summarise(cards: CardRec[], f: Field, how: string, w: World): string {
  const vals = cards.map((c) => valueOf(c, f, w)); const full = vals.filter((v) => v !== null && v !== false);
  if (how === 'filled') return formatNumber(full.length); if (how === 'empty') return formatNumber(vals.length - full.length); if (how === 'different') return formatNumber(new Set(full.flatMap((v) => (Array.isArray(v) ? v.map((x) => JSON.stringify(x)) : [JSON.stringify(v)]))).size);
  const days = full.filter(isDay).sort(); if (days.length && (how === 'min' || how === 'max')) return formatDayKey(how === 'min' ? days[0] : days[days.length - 1]);
  const n = full.filter((v): v is number => typeof v === 'number'); if (!n.length) return '';
  const r = how === 'sum' ? n.reduce((a, b) => a + b, 0) : how === 'average' ? n.reduce((a, b) => a + b, 0) / n.length : how === 'min' ? n.reduce((a, b) => Math.min(a, b)) : n.reduce((a, b) => Math.max(a, b));
  const tidy = Number(r.toFixed(6)); return withUnit(formatNumber(tidy, f.decimals ?? (Number.isInteger(tidy) ? 0 : 2)), f.type === 'rating' ? undefined : f.unit);
}

/* ---- changing what a box is ---- */

/** Turns a value of one type into another. `null` when it does not fit. */
export function convert(v: any, from: Field, to: Field, w: World): any {
  if (v === null || v === undefined) return null; if (from.type === to.type) return v;
  const text = from.type === 'date' || from.type === 'number' || from.type === 'rating' ? String(v) : from.type === 'check' ? (v ? 'Yes' : '') : wordsFor(v, from, w);
  if (to.type === 'choices') return from.type === 'choice' ? [v] : from.type === 'relation' ? v.map((id: string) => cardTitle(w.cards.get(id))) : from.type === 'file' ? null : splitList(text);
  if (to.type === 'choice' && from.type === 'choices') return v[0] ?? null;
  return readValue(text, to);
}
export const splitList = (t: string) => [...new Set(t.split(/[;,\n|]/).map((x) => x.trim()).filter(Boolean))];

const LANG_DAY_FIRST = (() => { try { const p = new Intl.DateTimeFormat(undefined).formatToParts(new Date(2001, 11, 30)); return p.findIndex((x) => x.type === 'day') < p.findIndex((x) => x.type === 'month'); } catch { return true; } })();
/** "1.234,50", "1,234.50", "12 kg" and "€ 5" as numbers; `null` when it is something else. */
export function readNumber(text: string): number | null {
  let t = text.trim().replace(/[\s\u00a0\u202f']/g, '').replace('−', '-').replace(/^([-+]?)[$£€¥₹]/, '$1').replace(/^[$£€¥₹]([-+]?)/, '$1').replace(/(?:[$£€¥₹%]|[a-z]{1,5})$/i, '');
  if (!/^[-+]?[\d.,]*\d[\d.,]*$/.test(t)) return null;
  const c = t.lastIndexOf(','), d = t.lastIndexOf('.');
  if (c >= 0 && d >= 0) t = c > d ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (c >= 0) t = /^[-+]?\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
  else if (/^[-+]?\d{1,3}(\.\d{3}){2,}$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t); return Number.isFinite(n) ? n : null;
}
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export function readDay(text: string, dayFirst = LANG_DAY_FIRST): string | null {
  const t = text.trim(); let y = 0, m = 0, d = 0; let x = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(t);
  if (x) [y, m, d] = [+x[1], +x[2], +x[3]];
  else if ((x = /^(\d{1,2})([-/. ])(\d{1,2})\2(\d{2}|\d{4})$/.exec(t))) { const a = +x[1], b = +x[3]; y = +x[4]; const first = x[2] === '.' ? true : a > 12 ? true : b > 12 ? false : dayFirst; [d, m] = first ? [a, b] : [b, a]; }
  else if ((x = /^(\d{1,2})\.?\s+([a-z]{3,9})\.?,?\s+(\d{4})$/i.exec(t))) { d = +x[1]; m = MONTHS.indexOf(x[2].slice(0, 3).toLowerCase()) + 1; y = +x[3]; }
  else if ((x = /^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/i.exec(t))) { d = +x[2]; m = MONTHS.indexOf(x[1].slice(0, 3).toLowerCase()) + 1; y = +x[3]; }
  else return null;
  if (y < 100) y += y < 50 ? 2000 : 1900; const at = new Date(y, m - 1, d, 12); at.setFullYear(y);
  return m >= 1 && m <= 12 && at.getDate() === d && at.getMonth() === m - 1 && y >= 1000 ? `${pad(y, 4)}-${pad(m)}-${pad(d)}` : null;
}
const YES = /^(yes|y|true|x|1|ja|oui|sí|si|done|✓|✔)$/i, NO = /^(no|n|false|0|nein|non|-|)$/i;
/** What a person typed or a CSV holds, as a value of this field; `null` when it does not fit. */
export function readValue(text: string, f: Field, o: { dayFirst?: boolean } = {}): any {
  const t = text.trim(); if (!t) return null;
  switch (f.type) {
    case 'number': return readNumber(t); case 'date': return readDay(t, o.dayFirst);
    case 'rating': { const s = [...t].filter((c) => c === '★' || c === '*').length; const n = s || readNumber(t.replace(/\s*(of|\/)\s*5$/i, '')); return n && n >= 1 ? Math.min(5, Math.round(n)) : null; }
    case 'check': return YES.test(t) ? true : null; case 'choices': return splitList(t); case 'choice': return t.replace(/\s+/g, ' ').slice(0, 80);
    case 'link': return t; case 'long': return text.replace(/\r\n?/g, '\n').trimEnd(); case 'text': return t.replace(/\s*\n\s*/g, ' ');
  }
  return null;
}
/** The options a list of values needs that the field does not have yet. */
export function missingOptions(f: Field, values: any[]): Option[] {
  const have = new Set((f.options ?? []).map((o) => o.name)); const out: Option[] = [];
  for (const v of values) for (const n of Array.isArray(v) ? v : [v]) if (typeof n === 'string' && n && !have.has(n)) { have.add(n); out.push({ name: n, tone: TONES[((f.options?.length ?? 0) + out.length) % TONES.length] }); }
  return out;
}
export interface Guess { type: FieldType; dayFirst?: boolean }
/** The type that fits a column of a CSV best. */
export function guessType(cells: string[]): Guess {
  const v = cells.map((c) => c.trim()).filter(Boolean); if (!v.length) return { type: 'text' };
  if (v.some((x) => x.includes('\n')) || v.some((x) => x.length > 120)) return { type: 'long' };
  if (v.every((x) => /^https?:\/\/\S+$/i.test(x))) return { type: 'link' };
  if (v.every((x) => /^[★*]{1,5}[☆]*$/.test(x))) return { type: 'rating' };
  const parts = v.map((x) => /^(\d{1,2})[/-](\d{1,2})[/-]\d{2,4}$/.exec(x)); const dayFirst = parts.some((p) => p && +p[1] > 12) ? true : parts.some((p) => p && +p[2] > 12) ? false : undefined;
  if (v.every((x) => readDay(x, dayFirst ?? LANG_DAY_FIRST) !== null)) return { type: 'date', dayFirst };
  if (v.every((x) => /^(yes|no|true|false|x|✓|✔)$/i.test(x)) && v.some((x) => YES.test(x))) return { type: 'check' };
  if (v.every((x) => readNumber(x) !== null && !/^0\d/.test(x))) return { type: 'number' };
  const kinds = new Set(v); if (v.length >= 4 && kinds.size <= Math.min(20, v.length / 2) && v.every((x) => x.length <= 40)) return { type: 'choice' };
  const lists = v.filter((x) => /[;|]/.test(x)); if (lists.length >= v.length / 3 && new Set(v.flatMap(splitList)).size <= 40) return { type: 'choices' };
  return { type: 'text' };
}

/** Renames a field in the box itself and in every formula, also those of boxes that point here. */
export function renameField(boxes: BoxRec[], boxId: string, fieldId: string, name: string): BoxRec[] {
  const box = boxes.find((b) => b.id === boxId); if (!box) return []; const old = fieldOf(box, fieldId)?.name; if (!old || old === name) return []; const out: BoxRec[] = [];
  for (const b of boxes) {
    const own = b.id === boxId; const ways = b.fields.filter((f) => f.type === 'relation' && f.target === boxId).map((f) => f.name);
    let next: BoxRec = own ? (fieldId === 'title' ? { ...b, titleName: name } : { ...b, fields: b.fields.map((f) => (f.id === fieldId ? { ...f, name } : f)) }) : b;
    const fields = next.fields.map((f) => { if (f.type !== 'formula' || !f.formula) return f; const formula = renameInFormula(f.formula, (ref) => { if (own && ref === old) return name; if (own && ref.startsWith(`${old}.`)) ref = name + ref.slice(old.length); for (const way of ways) { const w2 = own && way === old ? name : way; if (ref === `${w2}.${old}`) return `${w2}.${name}`; } return ref; }); return formula === f.formula ? f : { ...f, formula }; });
    if (fields.some((f, i) => f !== next.fields[i])) next = { ...next, fields }; if (next !== b) out.push(next);
  }
  return out;
}
/** Views without what no longer exists. */
export function cleanViews(box: Box): View[] {
  const has = (id?: string) => !!fieldOf(box, id);
  return box.views.map((v) => ({ ...v, filters: v.filters.filter((x) => has(x.field) && opOf(fieldOf(box, x.field)!, x.op)), sort: v.sort.filter((s) => has(s.field)), group: has(v.group) ? v.group : undefined, hidden: v.hidden.filter(has), by: has(v.by) ? v.by : undefined, ...(v.form ? { form: { ...v.form, fields: v.form.fields.filter(has), required: v.form.required.filter(has) } } : {}) }));
}
export const boardField = (box: Box, view: View) => { const f = fieldOf(box, view.by); return f && ['choice', 'check'].includes(f.type) ? f : box.fields.find((x) => x.type === 'choice'); };
export const dateField = (box: Box, view: View) => { const f = fieldOf(box, view.by); return f && (f.type === 'date' || f.type === 'formula') ? f : box.fields.find((x) => x.type === 'date'); };
export const pictureField = (box: Box, view: View) => { const f = fieldOf(box, view.by); return f?.type === 'file' ? f : box.fields.find((x) => x.type === 'file'); };
/** Every card that points to this one, by box and field. */
export function pointingAt(id: string, w: World): { box: BoxRec; field: Field; cards: CardRec[] }[] {
  const out: { box: BoxRec; field: Field; cards: CardRec[] }[] = []; const card = w.cards.get(id); if (!card) return out;
  for (const box of w.boxes.values()) for (const field of box.fields) if (field.type === 'relation' && field.target === card.box) { const cards = [...w.cards.values()].filter((c) => c.box === box.id && c.links?.[field.id]?.includes(id)); if (cards.length) out.push({ box, field, cards: sortCards(cards, [{ field: 'title', dir: 'asc' }], box, w) }); }
  return out;
}
/** Where a card must stand to come between two others. */
export const between = (a: number | undefined, b: number | undefined) => (a === undefined ? (b === undefined ? 1 : b - 1) : b === undefined ? a + 1 : (a + b) / 2);

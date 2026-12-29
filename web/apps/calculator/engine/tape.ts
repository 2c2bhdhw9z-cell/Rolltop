// The tape: lines of text, each with a result. Lines can use the line above, names, #line numbers and totals; when one changes the rest follows.
import * as N from './num.ts';
import type { Num, NumStyle } from './num.ts';
import { showUnit, single, factorOf, dimsOf } from './units.ts';
import { lex, CalcError, type Tok, type LexOptions } from './lex.ts';
import { parseTokens, parseAlone, type Node } from './parse.ts';
import { evaluate, showClock, type Ctx, type Value } from './evaluate.ts';

export interface TapeOptions { decimal: '.' | ','; group: 'comma' | 'space' | 'none' | 'point'; places: number | null; rad: boolean; dayFirst?: boolean; now?: Date }
export const DEFAULTS: TapeOptions = { decimal: '.', group: 'comma', places: null, rad: false };
export type LineKind = 'blank' | 'heading' | 'note' | 'calc' | 'rate';
export interface Line { text: string; kind: LineKind; label: [number, number] | null; name: string | null; from: number; toks: Tok[]; value: Value | null; show: string; error: string | null; chain: boolean; chainShow: string }
interface Read { kind: LineKind; label: [number, number] | null; name: string | null; from: number; toks: Tok[]; node: Node | null; alone?: Node | null; error: string | null; words: boolean }

const NAME = /^\s*([\p{L}_][\p{L}\p{N}_' ]*?)\s*=(?!=)/u; const LABEL = /^\s*((?:[^:=/]|\/(?!\/))*\p{L}(?:[^:=/]|\/(?!\/))*):(?=\s|$)/u; const RATE = /^\s*(?:1\s*)?([A-Za-z]{3}|[€$£¥₹₩₺₫₪₴])\s*(?:1\s*)?=\s*(.+)$/;
const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
const nameOf = (text: string): { name: string | null; label: boolean } => { const m = NAME.exec(text); if (m) return { name: norm(m[1]), label: false }; const l = LABEL.exec(text); return l && /^[\p{L}_][\p{L}\p{N}_' ]*$/u.test(l[1].trim()) && text.slice(l[0].length).trim() ? { name: norm(l[1]), label: true } : { name: null, label: false }; };
/** Things that look like words of the language are no names. */
const TAKEN = new Set(['total', 'sum', 'subtotal', 'average', 'count', 'today', 'now', 'tomorrow', 'yesterday', 'ans', 'in', 'to', 'as', 'of', 'off', 'on', 'and', 'or', 'pi', 'days', 'mod', 'min', 'max']);

const cache = new Map<string, Read>(); let cacheKey = '';
function read(text: string, o: LexOptions): Read {
  const blank: Read = { kind: 'blank', label: null, name: null, from: 0, toks: [], node: null, error: null, words: false }; if (!text.trim()) return blank;
  if (/^\s*#+\s/.test(text)) return { ...blank, kind: 'heading' }; if (/^\s*\/\//.test(text)) return { ...blank, kind: 'note' };
  const rate = RATE.exec(text); if (rate && /\d/.test(rate[2])) { try { const a = lex(`1 ${rate[1]}`, o)[1] as any; const node = parseTokens(lex(text, o, text.indexOf('=') + 1), o); if ((a?.t === 'unit' && a.u.money) || (a?.t === 'word' && /^[A-Z]{3}$/.test(rate[1]))) if (node.t === 'q' && node.u.length === 1 && node.u[0].u.money) return { ...blank, kind: 'rate', from: text.indexOf('=') + 1, toks: [], node }; } catch { /* an ordinary line */ } }
  let from = 0; let label: [number, number] | null = null; let name: string | null = null; const n = NAME.exec(text);
  if (n) { name = norm(n[1]); from = n[0].length; label = [0, n[0].length]; } else { const l = LABEL.exec(text); if (l) { from = l[0].length; label = [0, from]; name = nameOf(text).name; if (!text.slice(from).trim()) return { ...blank, kind: 'heading', label }; } }
  const base = { ...blank, label, name, from }; const rest = text.slice(from); const words = !/\d/.test(rest);
  if (n && name && TAKEN.has(name)) return { ...base, kind: 'calc', error: `“${n[1].trim()}” already means something. Choose another name` };
  let toks: Tok[] = [];
  try { toks = lex(text, o, from); const live = toks.filter((t) => t.t !== 'comment'); if (!live.length) return { ...base, kind: 'note' }; return { ...base, kind: 'calc', toks, node: parseTokens(toks, o), alone: parseAlone(toks, o), words }; }
  catch (e: any) { if (words && !n && !(o.names || []).some((x) => rest.toLowerCase().includes(x) && /[-+*/×÷%^(]/.test(rest)) && !/^\s*[-+*/×÷^%(]/.test(rest)) return { ...base, kind: 'note', label: null, name: null }; return { ...base, kind: 'calc', toks, error: e.message || 'This cannot be read' }; }
}

const GROUP = { comma: ',', space: '\u202f', none: '', point: '.' };
export const styleOf = (o: TapeOptions): NumStyle => ({ decimal: o.decimal, group: o.decimal === ',' && o.group === 'comma' ? '.' : GROUP[o.group], places: o.places });
const pad = (n: number) => String(n).padStart(2, '0'); const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function showBase(v: Num, base: number) { const b = N.toBig(v); const s = (b < 0n ? -b : b).toString(base).toUpperCase(); const g = base === 2 ? s.padStart(Math.ceil(s.length / 4) * 4, '0').replace(/\B(?=(\d{4})+$)/g, '\u202f') : s; return `${b < 0n ? '−' : ''}${base === 16 ? '0x' : base === 2 ? '0b' : '0o'}${g}`; }
export function show(v: Value, o: TapeOptions = DEFAULTS): string {
  if (v.k === 'text') return v.text;
  if (v.k === 'time') return `${pad(Math.floor(v.sec / 3600))}:${pad(Math.floor((v.sec % 3600) / 60))}${v.sec % 60 ? `:${pad(v.sec % 60)}` : ''}${v.plus ? ` ${v.plus > 0 ? '+' : '−'}${Math.abs(v.plus)} day${Math.abs(v.plus) === 1 ? '' : 's'}` : ''}`;
  if (v.k === 'date') { const d = new Date(v.ms); return `${WD[d.getUTCDay()]} ${d.getUTCDate()} ${MO[d.getUTCMonth()]} ${d.getUTCFullYear()}${v.time ? ` ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : ''}`; }
  const st = styleOf(o); if (v.pct) return `${N.showNum(v.v, st)}%`;
  if (v.fmt === 'clock' && v.u) return showClock(N.toNumber(N.mul(v.v, factorOf(v.u))));
  if (v.parts && v.parts.length > 1) { const us = [...v.parts].sort((a, b) => N.cmp(b.f, a.f)); let rest = N.mul(N.absNum(v.v), factorOf(v.u!)); const out: string[] = []; us.forEach((u, i) => { const last = i === us.length - 1; const q = N.div(rest, u.f); const k = last ? N.round(q, 6) : N.floor(q); rest = N.sub(rest, N.mul(k, u.f)); if (!N.isZero(k) || (last && !out.length)) out.push(`${N.showNum(k, { ...st, places: null, digits: 6 })} ${showUnit([{ u, p: 1 }], k)}`); }); return (N.sign(v.v) < 0 ? '−' : '') + out.join(' '); }
  let n: string; const m = single(v.u);
  if (v.base && v.base !== 10 && N.isInt(v.v)) n = showBase(v.v, v.base); else if (v.fmt === 'frac' && N.isExact(v.v) && v.v.d !== 1n) { const s = v.v.n < 0n; const a = s ? -v.v.n : v.v.n; const w = a / v.v.d; n = `${s ? '−' : ''}${w ? `${w} ` : ''}${a % v.v.d}/${v.v.d}`; }
  else if (v.fmt === 'sci' && !N.isZero(v.v)) { const x = N.isExact(v.v) ? v.v : N.fromFloat(v.v); n = N.isExact(x) ? (N.sign(x) < 0 ? '−' : '') + N.sci(N.absNum(x) as any, 10, st) : String(x); }
  else n = N.showNum(v.v, m?.money && st.places === null ? { ...st, places: ['JPY', 'KRW', 'VND'].includes(m.id) ? 0 : 2 } : st);
  if (!v.u) return n; const front = v.u.find((x) => x.p === 1 && x.u.front); if (front && v.u[0] === front) { const rest = v.u.slice(1); const minus = n[0] === '−'; const amount = `${minus ? '−' : ''}${front.u.short}${minus ? n.slice(1) : n}`; return rest.length ? `${amount}${showUnit(v.u).replace(front.u.short, '')}` : amount; }
  const u = showUnit(v.u, v.v); return /^[°″′](?![CF])/.test(u) ? n + u : `${n} ${u}`;
}
/** For the clipboard and for other lines: something this calculator (and a spreadsheet) can read again. */
export function plainShow(v: Value, o: TapeOptions = DEFAULTS): string { if (v.k === 'num' && !v.u && !v.base && !v.fmt) { const s = N.plainNum(v.v); return (o.decimal === ',' ? s.replace('.', ',') : s) + (v.pct ? '%' : ''); } return show(v, { ...o, group: 'none' }).replace(/−/g, '-').replace(/\u202f/g, ''); }

export function run(lines: string[], opts: Partial<TapeOptions> = {}): Line[] {
  const o = { ...DEFAULTS, ...opts }; const d = o.now || new Date(); const now = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds());
  const own = lines.map(nameOf); const names = [...new Set(own.map((x) => x.name).filter((x): x is string => !!x && !TAKEN.has(x)))].sort((a, b) => b.length - a.length);
  const lo: LexOptions = { decimal: o.decimal, names, dayFirst: o.dayFirst }; const key = JSON.stringify([names, o.decimal, o.dayFirst]); if (key !== cacheKey || cache.size > 5000) { cache.clear(); cacheKey = key; }
  const reads = lines.map((t) => { let r = cache.get(t); if (!r) cache.set(t, (r = read(t, lo))); return r; });
  const done: (Value | null)[] = lines.map(() => null); const wrong: (string | null)[] = reads.map((r) => r.error); const state = lines.map(() => 0);
  const rates = new Map<string, Map<string, Num>>(); const setRate = (a: string, b: string, r: Num) => { if (!rates.has(a)) rates.set(a, new Map()); rates.get(a)!.set(b, r); };
  const isBreak = (i: number) => reads[i].kind === 'blank' || reads[i].kind === 'heading'; const isAgg = (i: number, sub = false) => { let n = reads[i].node; while (n?.t === 'conv') n = n.a; return n?.t === 'agg' && (sub ? n.fn === 'subtotal' : true); }; const isChain = (i: number) => { let n: any = reads[i].node; while (n && (n.t === 'bin' || n.t === 'conv' || n.t === 'fact' || n.t === 'pct')) n = n.a; return n?.t === 'chain'; };
  const get = (i: number): Value => {
    if (i < 0 || i >= lines.length) throw new CalcError('The line this used is gone'); if (reads[i].kind !== 'calc') throw new CalcError(`Line ${i + 1} has no result`);
    if (state[i] === 1) throw new CalcError('This goes round in a circle'); if (!state[i]) work(i); const v = done[i]; if (!v) throw new CalcError(wrong[i] === 'This goes round in a circle' ? wrong[i]! : `Line ${i + 1} has a mistake`); return v;
  };
  const above = (i: number, far: boolean) => { for (let j = i - 1; j >= 0; j--) { if (reads[j].kind === 'calc') return j; if (isBreak(j) && !far) return -1; } return -1; };
  const block = (i: number, sub: boolean) => { const out: number[] = []; let gone = -1; for (let j = i - 1; j >= 0 && !isBreak(j); j--) { if (reads[j].kind !== 'calc') continue; if (isAgg(j)) { if (sub && isAgg(j, true)) break; continue; } if (gone !== j) out.unshift(j); if (isChain(j)) { let k = above(j, false); gone = k; } else if (gone === j) gone = -1; } return out.map(get).filter((v) => v.k === 'num' && !v.pct); };
  function work(i: number) {
    state[i] = 1; const r = reads[i]; const c: Ctx = {
      now, rad: o.rad, line: (n) => get(n - 1), range: (a, b) => { const [x, y] = a < b ? [a, b] : [b, a]; if (x < 1 || y > lines.length) throw new CalcError('A line this used is gone'); const l: Value[] = []; for (let j = x - 1; j < y; j++) if (reads[j].kind === 'calc') l.push(get(j)); return l; },
      name: (n) => { let at = -1; for (let j = i - 1; j >= 0 && at < 0; j--) if (own[j].name === n && reads[j].kind === 'calc') at = j; for (let j = i; j < lines.length && at < 0; j++) if (own[j].name === n && reads[j].kind === 'calc') at = j; if (at < 0) throw new CalcError(`“${n}” has no value`); return get(at); },
      prev: () => { const j = above(i, true); if (j < 0) throw new CalcError('There is no result above'); return get(j); }, chain: () => { const j = above(i, false); return j < 0 ? { k: 'num', v: N.ZERO, u: null } : get(j); }, block: (sub) => block(i, sub),
      rate: (a, b) => { const seen = new Set([a]); const q: [string, Num][] = [[a, N.ONE]]; while (q.length) { const [x, f] = q.shift()!; if (x === b) return f; for (const [y, g] of rates.get(x) || []) if (!seen.has(y)) { seen.add(y); q.push([y, N.mul(f, g)]); } } return null; },
    };
    try { if (r.error) throw new CalcError(r.error); done[i] = evaluate(r.alone && above(i, false) < 0 ? r.alone : r.node!, c); wrong[i] = null; } catch (e: any) { wrong[i] = e instanceof RangeError ? 'This is too large to work out' : e.message; }
    state[i] = 2;
  }
  reads.forEach((r, i) => { if (r.kind !== 'rate' || r.node?.t !== 'q') return; try { const code = RATE.exec(lines[i])![1]; const t = lex(`1 ${code}`, { decimal: o.decimal })[1] as any; const a = t.t === 'unit' ? t.u.id : code.toUpperCase(); const v = evaluate(r.node.a, {} as any) as any; const b = r.node.u[0].u.id; if (a !== b && N.sign(v.v) > 0) { setRate(a, b, v.v); setRate(b, a, N.div(N.ONE, v.v)); } } catch { /* no rate */ } });
  reads.forEach((r, i) => { if (r.kind === 'calc' && !state[i]) work(i); });
  return reads.map((r, i) => { const chain = r.kind === 'calc' && isChain(i) && above(i, false) >= 0; const v = done[i]; return { text: lines[i], kind: r.kind, label: r.label, name: r.name, from: r.from, toks: r.toks, value: v, show: v ? show(v, o) : r.kind === 'rate' ? 'rate' : '', error: wrong[i], chain, chainShow: chain && done[above(i, false)] ? show(done[above(i, false)]!, o) : '' }; });
}

// ---- editing: line numbers inside other lines follow when lines come, go or move
const renumber = (lines: string[], map: (n: number) => number) => lines.map((l) => (/#\d/.test(l) && !/^\s*(#+\s|\/\/)/.test(l) ? l.replace(/#(\d+)/g, (_, n) => { const m = map(+n); return m ? `#${m}` : '#?'; }) : l));
export const insertAt = (lines: string[], i: number, add: string[]) => { const l = renumber(lines, (n) => (n > i ? n + add.length : n)); return [...l.slice(0, i), ...add, ...l.slice(i)]; };
export const removeAt = (lines: string[], at: number[]) => { const gone = new Set(at); const l = lines.filter((_, i) => !gone.has(i)); return renumber(l, (n) => (gone.has(n - 1) ? 0 : n - at.filter((x) => x < n - 1).length)); };
export function move(lines: string[], from: number, to: number) { const order = lines.map((_, i) => i); const [x] = order.splice(from, 1); order.splice(to, 0, x); return renumber(order.map((i) => lines[i]), (n) => order.indexOf(n - 1) + 1); }
export const toText = (lines: string[]) => `${lines.join('\n').replace(/\n+$/, '')}\n`; export const fromText = (t: string) => { const l = t.replace(/\r/g, '').replace(/\n+$/, '').split('\n'); return l.length === 1 && !l[0] ? [''] : l; };
export { dimsOf };

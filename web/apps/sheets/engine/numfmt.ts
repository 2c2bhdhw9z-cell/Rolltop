// Number formats, in the notation other spreadsheets use: #,##0.00  0%  yyyy-mm-dd  [Red]-0  "kg"
import { CellError, parts, tidy, type Scalar } from './core';

type Part = { t: 'lit'; v: string } | { t: 'num'; v: string } | { t: 'date'; v: string } | { t: 'text' } | { t: 'general' } | { t: 'pct' } | { t: 'fill'; v: string };
interface Section { parts: Part[]; colour?: string; cond?: [string, number]; kind: 'num' | 'date' | 'text' | 'general' | 'none'; int: string; dec: string; exp?: string; frac?: { num: string; den: string; fixed?: number }; commas: number; group: boolean; pct: number; half: boolean; subsec: number }
const COLOURS: Record<string, string> = { black: '#1A2338', red: '#B3261E', green: '#1E7A4C', blue: '#24418E', yellow: '#9A6200', magenta: '#A8385C', cyan: '#17696A', white: '#FFFFFF' };
const memo = new Map<string, Section[]>();

function splitSections(f: string): string[] { const o = ['']; for (let i = 0; i < f.length; i++) { const c = f[i]; if (c === '"') { const e = f.indexOf('"', i + 1); const end = e < 0 ? f.length : e + 1; o[o.length - 1] += f.slice(i, end); i = end - 1; } else if (c === '\\') { o[o.length - 1] += c + (f[++i] ?? ''); } else if (c === '[') { const e = f.indexOf(']', i); const end = e < 0 ? f.length : e + 1; o[o.length - 1] += f.slice(i, end); i = end - 1; } else if (c === ';') o.push(''); else o[o.length - 1] += c; } return o; }

function section(src: string): Section {
  const s: Section = { parts: [], kind: 'none', int: '', dec: '', commas: 0, group: false, pct: 0, half: false, subsec: 0 }; const lit = (v: string) => { const l = s.parts[s.parts.length - 1]; if (l?.t === 'lit') l.v += v; else s.parts.push({ t: 'lit', v }); };
  let numAt = -1, body = src;
  const isDate = /(^|[^\\])[ymdhs]/i.test(src.replace(/"[^"]*"/g, '').replace(/\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, '').replace(/general/gi, '').replace(/\\./g, '')) ;
  if (/^general$/i.test(src.trim())) { s.kind = 'general'; s.parts.push({ t: 'general' }); return s; }
  for (let i = 0; i < body.length; i++) {
    const c = body[i], rest = body.slice(i);
    if (c === '"') { const e = body.indexOf('"', i + 1); lit(body.slice(i + 1, e < 0 ? undefined : e)); i = e < 0 ? body.length : e; continue; }
    if (c === '\\') { lit(body[++i] ?? ''); continue; }
    if (c === '_') { lit(' '); i++; continue; }
    if (c === '*') { s.parts.push({ t: 'fill', v: body[++i] ?? ' ' }); continue; }
    if (c === '[') {
      const e = body.indexOf(']', i), x = body.slice(i + 1, e < 0 ? undefined : e); i = e < 0 ? body.length : e; let m;
      if (/^(h+|m+|s+)$/i.test(x)) { s.kind = 'date'; s.parts.push({ t: 'date', v: `[${x.toLowerCase()[0]}${x.length > 1 ? '2' : '1'}]` }); }
      else if (COLOURS[x.toLowerCase()]) s.colour = COLOURS[x.toLowerCase()]; else if (/^#[0-9a-f]{6}$/i.test(x)) s.colour = x;
      else if ((m = /^(<=|>=|<>|<|>|=)\s*(-?[\d.]+)$/.exec(x))) s.cond = [m[1], +m[2]]; else if (x[0] === '$') lit(x.slice(1).split('-')[0]); continue;
    }
    let m;
    if (c === '@') { s.parts.push({ t: 'text' }); if (s.kind === 'none') s.kind = 'text'; continue; }
    if ((m = /^general/i.exec(rest))) { s.kind = 'general'; s.parts.push({ t: 'general' }); i += 6; continue; }
    if (isDate) {
      if ((m = /^(am\/pm|a\/p)/i.exec(rest))) { s.half = true; s.parts.push({ t: 'date', v: m[1].length > 3 ? 'AMPM' : 'AP' }); s.kind = 'date'; i += m[0].length - 1; continue; }
      if ((m = /^(y+|m+|d+|h+|s+)/i.exec(rest))) { s.kind = 'date'; s.parts.push({ t: 'date', v: m[1].toLowerCase() }); i += m[1].length - 1; continue; }
      if ((m = /^\.(0+)/.exec(rest)) && s.kind === 'date') { s.subsec = m[1].length; s.parts.push({ t: 'date', v: '.' + m[1] }); i += m[0].length - 1; continue; }
      lit(c); continue;
    }
    if (/[0#?.]/.test(c) && numAt < 0 && (c !== '.' || /[0#?]/.test(body[i + 1] ?? ''))) {
      if ((m = /^([#0?,]*\s+)?([#0?]+)\/([#0?]+|\d+)/.exec(rest))) { s.kind = 'num'; s.int = m[1]?.trim() ?? ''; s.frac = { num: m[2], den: m[3], ...(/^[1-9]\d*$/.test(m[3]) ? { fixed: +m[3] } : {}) }; numAt = s.parts.length; s.parts.push({ t: 'num', v: m[0] }); i += m[0].length - 1; continue; }
      m = /^([0#?,]*)(\.[0#?]*)?(,*)(e[+-]0+)?/i.exec(rest)!; s.kind = 'num'; let int = m[1]; const trail = /,+$/.exec(int); if (trail && !m[2]) { s.commas = trail[0].length; int = int.slice(0, -trail[0].length); } s.commas += m[3].length; s.group = int.includes(','); s.int = int.replace(/,/g, ''); s.dec = (m[2] ?? '').slice(1); s.exp = m[4]; numAt = s.parts.length; s.parts.push({ t: 'num', v: m[0] }); i += m[0].length - 1; continue;
    }
    if (c === '%') { s.pct++; s.parts.push({ t: 'pct' }); if (s.kind === 'none') s.kind = 'num'; continue; }
    lit(c);
  }
  if (s.kind === 'date') { // m after h, or before s, is minutes
    const d = s.parts.filter((p) => p.t === 'date') as { t: 'date'; v: string }[]; d.forEach((p, i) => { if (/^m{1,2}$/.test(p.v)) { const a = d[i - 1]?.v, b = d[i + 1]?.v; if ((a && /^h|^\[h/.test(a)) || (b && /^s|^\[s/.test(b))) p.v = p.v.replace(/m/g, 'n'); } });
  }
  return s;
}
const sections = (f: string) => { let s = memo.get(f); if (!s) { if (memo.size > 500) memo.clear(); memo.set(f, (s = splitSections(f).map(section))); } return s; };
const group = (s: string) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
function fixed(n: number, d: number): string { // rounds 1.005 to 1.01 as a person expects
  if (n >= 1e21) return BigInt(Math.round(n)).toString() + (d ? '.' + '0'.repeat(d) : ''); const t = Number(`${tidy(n)}e${d}`); return Number.isFinite(t) ? Number(`${Math.round(t)}e-${d}`).toFixed(d) : n.toFixed(d);
}
/** Shows a number as is, with at most 11 characters or so. */
export function general(n: number): string {
  if (!Number.isFinite(n)) return '#NUM!'; if (Number.isInteger(n) && Math.abs(n) < 1e12) return String(n === 0 ? 0 : n); const a = Math.abs(n);
  if (a >= 1e12 || a < 1e-7) { const [m, e] = n.toExponential(5).split('e'); return `${m.replace(/\.?0+$/, '')}E${e[0]}${e.slice(1).padStart(2, '0')}`; }
  const int = Math.trunc(a).toString().length; return String(Number(n.toFixed(Math.max(0, Math.min(9, 11 - int)))));
}
function digits(mask: string, text: string): string { let need = 0, pad = ''; for (let i = 0; i < mask.length; i++) if (mask[i] === '0') { need = mask.length - i; break; } const q = mask.length - (mask.indexOf('?') < 0 ? mask.length : mask.indexOf('?')); if (/^0*$/.test(text)) text = ''; text = text.padStart(need, '0'); if (text.length < q) pad = ' '.repeat(q - text.length); return pad + text; }
function number(s: Section, n: number): string {
  let v = Math.abs(n) * 100 ** s.pct / 1000 ** s.commas;
  if (s.frac) {
    const whole = s.int ? Math.floor(v + 1e-12) : 0, x = v - whole; let a = 0, b = 1;
    if (s.frac.fixed) { b = s.frac.fixed; a = Math.round(x * b); } else { const max = 10 ** s.frac.den.length - 1; let best = Infinity; for (let q = 1; q <= max; q++) { const p = Math.round(x * q), e = Math.abs(x - p / q); if (e < best - 1e-12) { best = e; a = p; b = q; if (e < 1e-12) break; } } }
    const w = s.int && a === b ? whole + 1 : whole; if (a === b && s.int) a = 0; if (!a && s.int) return String(w); return `${s.int && w ? w + ' ' : ''}${a}/${b}`;
  }
  if (s.exp) { const e = v === 0 ? 0 : Math.floor(Math.log10(v)); let [m, x] = (v === 0 ? '0e+0' : v.toExponential(s.dec.length)).split('e'); void e; return `${m}E${x[0] === '-' ? '-' : s.exp[1] === '+' ? '+' : ''}${x.slice(1).padStart(s.exp.length - 2, '0')}`; }
  const [i, d = ''] = fixed(v, s.dec.length).split('.'); let int = digits(s.int, i); if (s.group) int = group(int); let dec = d; for (let k = s.dec.length - 1; k >= 0 && dec[k] === '0' && s.dec[k] !== '0'; k--) dec = dec.slice(0, k) + (s.dec[k] === '?' ? ' ' + dec.slice(k + 1) : ''); return int + (s.dec ? '.' + dec : '');
}
let names: { days: string[]; months: string[] } = { days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] };
function date(s: Section, n: number): string | null {
  if (n < 0 || n > 2958466) return null; const sec = s.subsec ? n * 86400 : Math.round(n * 86400); const p = parts(s.subsec ? n : sec / 86400); let o = '';
  const two = (x: number) => String(x).padStart(2, '0'); const h = s.half ? p.h % 12 || 12 : p.h;
  for (const x of s.parts) {
    if (x.t === 'lit') o += x.v; else if (x.t === 'fill') o += ' ';
    else if (x.t === 'date') {
      const v = x.v;
      o += v === 'yy' || v === 'y' ? two(p.y % 100) : v[0] === 'y' ? String(p.y).padStart(4, '0') : v === 'm' ? p.m : v === 'mm' ? two(p.m) : v === 'mmm' ? names.months[p.m - 1].slice(0, 3) : v === 'mmmmm' ? names.months[p.m - 1][0] : v[0] === 'm' ? names.months[p.m - 1]
        : v === 'd' ? p.d : v === 'dd' ? two(p.d) : v === 'ddd' ? names.days[p.wd].slice(0, 3) : v[0] === 'd' ? names.days[p.wd] : v === 'h' ? h : v[0] === 'h' ? two(h) : v === 'n' ? p.mi : v === 'nn' ? two(p.mi) : v === 's' ? p.s : v[0] === 's' ? two(p.s)
        : v === 'AMPM' ? (p.h < 12 ? 'AM' : 'PM') : v === 'AP' ? (p.h < 12 ? 'A' : 'P') : v[0] === '.' ? '.' + String(p.ms).padStart(3, '0').slice(0, s.subsec) : v === '[h1]' ? Math.floor(sec / 3600 + 1e-9) : v === '[h2]' ? two(Math.floor(sec / 3600 + 1e-9)) : v[1] === 'm' ? Math.floor(sec / 60 + 1e-9) : v[1] === 's' ? Math.floor(sec + 1e-9) : '';
    }
  }
  return o;
}
export interface Shown { text: string; colour?: string; /** a number that may not be cut off, only shown as #### */ num?: boolean; bad?: boolean }
export function show(v: Scalar | undefined, f?: string): Shown {
  if (v === null || v === undefined) return { text: '' };
  if (v instanceof CellError) return { text: v.code, bad: true };
  if (typeof v === 'boolean') return { text: v ? 'TRUE' : 'FALSE' };
  const g = !f || f === 'General';
  if (typeof v === 'string') { if (g || !f!.includes('@')) return { text: v }; const s = sections(f!); const x = s.length > 3 ? s[3] : s.find((q) => q.kind === 'text'); return x ? { text: x.parts.map((p) => (p.t === 'text' ? v : p.t === 'lit' ? p.v : '')).join(''), colour: x.colour } : { text: v }; }
  if (g) return { text: general(v), num: true };
  const all = sections(f!); let s = all[0], n = v;
  if (all.some((x) => x.cond)) { const hit = all.find((x) => x.cond && test(v, x.cond)); s = hit ?? all.find((x) => !x.cond && x.kind !== 'text') ?? all[0]; if (v < 0 && (!hit || hit === s) && !(s.cond && (s.cond[0][0] === '<'))) return out(s, v, '-'); return out(s, Math.abs(v), ''); }
  if (v < 0 && all.length > 1 && all[1].kind !== 'text' && (all[1].parts.length || all.length > 2)) { s = all[1]; n = -v; } else if (v === 0 && all.length > 2) s = all[2];
  return out(s, n, n < 0 ? '-' : '');
}
const test = (v: number, [op, n]: [string, number]) => (op === '<' ? v < n : op === '>' ? v > n : op === '<=' ? v <= n : op === '>=' ? v >= n : op === '=' ? v === n : v !== n);
function out(s: Section, n: number, sign: string): Shown {
  if (s.kind === 'text') return { text: s.parts.map((p) => (p.t === 'text' ? general(n) : p.t === 'lit' ? p.v : '')).join(''), colour: s.colour, num: true };
  if (s.kind === 'date') { const t = date(s, n); return t === null ? { text: '########', num: true } : { text: t, colour: s.colour, num: true }; }
  let t = ''; for (const p of s.parts) t += p.t === 'lit' ? p.v : p.t === 'num' ? number(s, n) : p.t === 'general' ? general(Math.abs(n)) : p.t === 'pct' ? '%' : p.t === 'fill' ? '' : '';
  if (sign && s.kind !== 'none' && !/[1-9]/.test(t) && s.kind === 'num' && !s.frac) sign = ''; return { text: sign + t, colour: s.colour, num: true };
}
export const isDateFormat = (f?: string) => !!f && f !== 'General' && sections(f)[0].kind === 'date';
export const isPercent = (f?: string) => !!f && sections(f)[0]?.pct > 0;
/** One decimal more or less. */
export function changeDecimals(f: string | undefined, by: number, sample = 0): string {
  if (!f || f === 'General') { const d = (general(sample).split('.')[1] ?? '').length; const n = Math.max(0, Math.min(15, d + by)); return n ? `0.${'0'.repeat(n)}` : '0'; }
  if (isDateFormat(f)) return f;
  return splitSections(f).map((s) => { let done = false; return s.replace(/"[^"]*"|\\.|\[[^\]]*\]|([0#?][0#?,]*)(\.([0#?]+))?/g, (m, i, _d, d) => { if (!i || done) return m; done = true; const n = Math.max(0, Math.min(15, (d?.length ?? 0) + by)); return i + (n ? '.' + (d && by < 0 ? d.slice(0, n) : (d ?? '') + '0'.repeat(Math.max(0, n - (d?.length ?? 0)))) : ''); }); }).join(';');
}
/** What stands in the cell editor for a value: exact, not rounded. */
export function editText(v: Scalar | undefined, f: string | undefined, dayFirst: boolean): string {
  if (v === null || v === undefined) return ''; if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'; if (typeof v === 'string') return v; if (v instanceof CellError) return v.code;
  if (isDateFormat(f) && v >= 0 && v < 2958466) {
    const whole = Math.floor(v), time = Math.round((v - whole) * 86400); const t = time ? show(v - whole, time % 60 ? 'hh:mm:ss' : 'hh:mm').text : ''; if (!whole && f && !/[yd]/i.test(f.replace(/"[^"]*"/g, ''))) return v >= 1 ? show(v, f).text : t || '00:00'; if (whole === 0) return t || '00:00';
    if (/^\[h/i.test(f!)) return show(v, '[h]:mm:ss').text;
    const p = parts(whole); const d = /^yyyy-/.test(f!) ? show(whole, 'yyyy-mm-dd').text : /^dd\.mm/.test(f!) ? show(whole, 'dd.mm.yyyy').text : p.y >= 1900 ? show(whole, dayFirst ? 'dd/mm/yyyy' : 'mm/dd/yyyy').text : show(whole, 'yyyy-mm-dd').text; return t ? `${d} ${t}` : d;
  }
  if (isPercent(f)) return `${tidy(v * 100)}%`; return String(tidy(v)).replace('e', 'E');
}

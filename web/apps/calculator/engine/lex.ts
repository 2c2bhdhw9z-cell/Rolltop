// A line of the tape cut into tokens. Positions are kept, so the paper can colour and scrub what was typed.
import { type Num, parseNum, int } from './num.ts';
import { findUnit, phrases, type UnitDef } from './units.ts';

export type Tok = { s: number; e: number; text: string } & (
  | { t: 'num'; v: Num; base?: number } | { t: 'op'; op: string } | { t: 'word'; w: string } | { t: 'unit'; u: UnitDef } | { t: 'name'; name: string } | { t: 'ref'; n: number }
  | { t: 'date'; y: number | null; m: number; d: number } | { t: 'time'; sec: number } | { t: 'comment' });
export interface LexOptions { decimal?: '.' | ','; names?: string[]; dayFirst?: boolean }
export class CalcError extends Error { s?: number; e?: number; constructor(m: string, s?: number, e?: number) { super(m); this.s = s; this.e = e; } }

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const monthOf = (w: string) => { const l = w.toLowerCase(); if (l === 'sept') return 9; const i = MONTHS.findIndex((m) => m === l || (l.length === 3 && m.startsWith(l))); return i + 1; };
const MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const at = (r: string, f = 'iyu') => new RegExp(r, f);
const DMY = at(`(\\d{1,2})(?:st|nd|rd|th)?\\.?\\s+${MON}\\b\\.?(?:,?\\s+(\\d{4})(?![\\d:.,]))?`);
const MDY = at(`${MON}\\b\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?![\\d:.])(?:,?\\s+(\\d{4})(?![\\d:.,]))?`);
const MY = at(`${MON}\\b\\.?\\s+(\\d{4})(?![\\d:.,])`);
const ISO = /(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/y; const DOTS = /(\d{1,2})\.(\d{1,2})\.(\d{4})(?!\d)/y; const SLASH = /(\d{1,2})\/(\d{1,2})\/(\d{4})(?!\d)/y;
const TIME = /(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s?([ap])\.?m\b\.?)?(?![\d:])/iy; const TIME12 = /(\d{1,2})\s?([ap])\.?m\b\.?/iy;
const RADIX = /0(x[0-9a-f_]+|b[01_]+|o[0-7_]+)(?![0-9a-z])/iy;
const NUMP = /(?:\d{1,3}(?:[ \u00a0\u202f\u2009']\d{3})+(?!\d)|\d+)(?:\.\d+)?|\.\d+|\d+\./y;
const NUMP_G = /\d{1,3}(?:,\d{3})+(?!\d)(?:\.\d+)?/y;
const NUMC = /(?:\d{1,3}(?:[.\u00a0\u202f\u2009' ]\d{3})+(?!\d)|\d+)(?:,\d+)?/y;
const EXP = /[eE][+-]?\d+(?![\p{L}\d])/uy;
const WORD = /[\p{L}_][\p{L}\p{Nd}_]*/uy;
const OPS: Record<string, string> = { '−': '-', '–': '-', '×': '*', '·': '*', '⋅': '*', '∙': '*', '÷': '/', '²': '^2', '³': '^3', '**': '^', '&': 'and', '|': 'or', '~': 'not' };
const isWordChar = (c: string | undefined) => !!c && /[\p{L}\p{Nd}_]/u.test(c);

export function days(y: number, m: number) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

export function lex(src: string, o: LexOptions = {}, from = 0): Tok[] {
  const out: Tok[] = []; let i = from; let depth = 0; const comma = o.decimal === ',';
  const names = o.names || []; const low = src.toLowerCase();
  const m = (r: RegExp) => { r.lastIndex = i; return r.exec(src); };
  const put = (e: number, x: any) => { out.push({ s: i, e, text: src.slice(i, e), ...x }); i = e; };
  const date = (len: number, y: string | undefined, mo: number, d: number) => {
    if (mo < 1 || mo > 12 || d < 1 || d > (y ? days(+y, mo) : days(2024, mo))) throw new CalcError('There is no such day', i, i + len);
    put(i + len, { t: 'date', y: y ? +y : null, m: mo, d }); return true;
  };
  while (i < src.length) {
    const c = src[i]; if (/\s/.test(c)) { i++; continue; }
    if (src.startsWith('//', i)) { put(src.length, { t: 'comment' }); break; }
    // names a person gave win over everything else
    const nm = names.find((n) => low.startsWith(n, i) && !isWordChar(src[i + n.length]) && !isWordChar(src[i - 1])); if (nm) { put(i + nm.length, { t: 'name', name: nm }); continue; }
    let r: RegExpExecArray | null;
    if (/\d/.test(c)) {
      if ((r = m(ISO))) { date(r[0].length, r[1], +r[2], +r[3]); continue; }
      if ((r = m(DOTS))) { date(r[0].length, r[3], +r[2], +r[1]); continue; }
      if ((r = m(SLASH))) { const a = +r[1], b = +r[2]; const df = o.dayFirst !== false; date(r[0].length, r[3], df && b <= 12 ? b : a > 12 ? b : a, df && b <= 12 ? a : a > 12 ? a : b); continue; }
      if ((r = m(DMY))) { date(r[0].length, r[3], monthOf(r[2]), +r[1]); continue; }
      if ((r = m(TIME))) { let h = +r[1]; if (r[4]) h = (h % 12) + (/p/i.test(r[4]) ? 12 : 0); if (h > 24 || +r[2] > 59) throw new CalcError('There is no such time', i, i + r[0].length); put(i + r[0].length, { t: 'time', sec: h * 3600 + +r[2] * 60 + +(r[3] || 0) }); continue; }
      if ((r = m(TIME12)) && +r[1] >= 1 && +r[1] <= 12) { put(i + r[0].length, { t: 'time', sec: ((+r[1] % 12) + (/p/i.test(r[2]) ? 12 : 0)) * 3600 }); continue; }
      if ((r = m(RADIX))) { const k = r[1][0].toLowerCase(); put(i + r[0].length, { t: 'num', v: int(BigInt(`0${k}${r[1].slice(1).replace(/_/g, '') || '0'}`)), base: k === 'x' ? 16 : k === 'b' ? 2 : 8 }); continue; }
    }
    if (/\d/.test(c) || ((c === '.' && !comma || c === ',' && comma) && /\d/.test(src[i + 1] || ''))) {
      r = comma ? (c === ',' ? /,\d+/y : NUMC) && ((c === ',' ? m(/,\d+/y) : m(NUMC))) : (!depth && m(NUMP_G)) || m(NUMP);
      let t = r![0]; const clean = comma ? t.replace(/[.\s\u00a0\u202f\u2009']/g, '').replace(',', '.') : t.replace(/[,\s\u00a0\u202f\u2009']/g, '');
      let e = i + t.length; EXP.lastIndex = e; const x = EXP.exec(src); let v = clean; if (x) { v += x[0]; e += x[0].length; }
      put(e, { t: 'num', v: parseNum(v) }); continue;
    }
    if (c === '#' && (r = m(/#(\d+|\?)/y))) { put(i + r[0].length, { t: 'ref', n: r[1] === '?' ? 0 : +r[1] }); continue; }
    if ((r = m(MDY)) && !isWordChar(src[i - 1])) { date(r[0].length, r[3], monthOf(r[1]), +r[2]); continue; }
    if ((r = m(MY)) && !isWordChar(src[i - 1])) { date(r[0].length, r[2], monthOf(r[1]), 1); continue; }
    const ph = phrases.find((p) => src.startsWith(p, i) && !isWordChar(src[i + p.length])); if (ph && !(ph === 'km/h' && false)) { put(i + ph.length, { t: 'unit', u: findUnit(ph)! }); continue; }
    if ((r = m(/°\s?[CFcf](?![\p{L}])/uy))) { put(i + r[0].length, { t: 'unit', u: findUnit(/c/i.test(r[0]) ? '°C' : '°F')! }); continue; }
    if ((r = m(/US\$|[€$£¥₹₩₺₫₪₴°″′]/y))) { put(i + r[0].length, { t: 'unit', u: findUnit(r[0] === 'US$' ? '$' : r[0])! }); continue; }
    if ((c === '"' || c === "'") && out[out.length - 1]?.t === 'num') { put(i + 1, { t: 'unit', u: findUnit(c === '"' ? 'in' : 'ft')! }); continue; }
    if ((r = m(WORD))) { put(i + r[0].length, { t: 'word', w: r[0] }); continue; }
    if (c === 'π' || c === '∞') { put(i + 1, { t: 'word', w: c }); continue; }
    if ((r = m(/\*\*|<<|>>|\.\.|[-+*/^%‰!(),;:=√∛²³−–×·⋅∙÷&|~]/y))) { const op = OPS[r[0]] || r[0]; if (op === '(') depth++; if (op === ')') depth--; put(i + r[0].length, { t: 'op', op }); continue; }
    throw new CalcError(`“${c}” does not belong here`, i, i + 1);
  }
  return out;
}

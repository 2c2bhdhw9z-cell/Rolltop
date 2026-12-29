// What a person types: "12,5%"? "3 Mar"? "€ 4.50"? Turns it into a value and, where it says one, a number format.
import { daysIn, serial, today } from './core';

export interface Typed { v: number | string | boolean; nf?: string }
export interface Locale { /** day before month in 3/4/2026 */ dayFirst: boolean; currency: string }
export const localeFrom = (tag: string): Locale => ({ dayFirst: !/^en-(US|PH|BZ)$/i.test(tag) && tag !== 'en', currency: /-(US|CA|AU|NZ)$/i.test(tag) || tag === 'en' ? '$' : /-GB$/i.test(tag) ? '£' : /-JP$|^ja/i.test(tag) ? '¥' : /-CH$/i.test(tag) ? 'CHF' : '€' });
export const DEFAULT_LOCALE: Locale = { dayFirst: true, currency: '€' };

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const month = (s: string) => { const t = s.toLowerCase().replace(/\.$/, ''); if (t.length < 3) return 0; const i = MONTHS.findIndex((m) => m === t || m.slice(0, 3) === t || (t === 'sept' && m === 'september')); return i + 1; };
const year = (s: string) => (s.length <= 2 ? (+s < 50 ? 2000 : 1900) + +s : +s);
const valid = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m) && y >= 1 && y <= 9999;

function parseTime(t: string): { v: number; nf: string } | null {
  const m = /^(\d{1,4}):([0-5]\d)(?::([0-5]\d)(\.\d+)?)?(?:\s*([ap])\.?m\.?)?$/i.exec(t);
  if (!m) { const h = /^(\d{1,2})\s*([ap])\.?m\.?$/i.exec(t); if (h && +h[1] >= 1 && +h[1] <= 12) return { v: ((+h[1] % 12) + (/p/i.test(h[2]) ? 12 : 0)) / 24, nf: 'h:mm AM/PM' }; return null; }
  let h = +m[1]; const half = m[5]; if (half) { if (h < 1 || h > 12) return null; h = (h % 12) + (/p/i.test(half) ? 12 : 0); }
  const v = (h * 3600 + +m[2] * 60 + (m[3] ? +m[3] : 0) + (m[4] ? +m[4] : 0)) / 86400;
  return { v, nf: half ? (m[3] ? 'h:mm:ss AM/PM' : 'h:mm AM/PM') : h > 23 ? (m[3] ? '[h]:mm:ss' : '[h]:mm') : m[3] ? 'hh:mm:ss' : 'hh:mm' };
}
function parseDate(t: string, loc: Locale): { v: number; nf: string } | null {
  let m: RegExpExecArray | null;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t)) || (m = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(t))) return valid(+m[1], +m[2], +m[3]) ? { v: serial(+m[1], +m[2], +m[3]), nf: t.includes('-') ? 'yyyy-mm-dd' : 'yyyy/mm/dd' } : null;
  if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})?$/.exec(t))) { const y = m[3] ? year(m[3]) : thisYear(); return valid(y, +m[2], +m[1]) ? { v: serial(y, +m[2], +m[1]), nf: 'dd.mm.yyyy' } : null; }
  if ((m = /^(\d{1,2})([/-])(\d{1,2})\2(\d{4}|\d{2})$/.exec(t))) {
    const y = year(m[4]); let d = +m[1], mo = +m[3]; if (!loc.dayFirst) [d, mo] = [mo, d]; if (mo > 12 && d <= 12) [d, mo] = [mo, d];
    return valid(y, mo, d) ? { v: serial(y, mo, d), nf: loc.dayFirst ? 'dd/mm/yyyy' : 'mm/dd/yyyy' } : null;
  }
  if ((m = /^(?:[a-z]{2,9},?\s+)?(\d{1,2})(?:st|nd|rd|th|\.)?[\s-]+([a-z]{3,9}\.?)(?:,?[\s-]+(\d{4}|\d{2}))?$/i.exec(t)) && month(m[2])) { const y = m[3] ? year(m[3]) : thisYear(); return valid(y, month(m[2]), +m[1]) ? { v: serial(y, month(m[2]), +m[1]), nf: m[3] ? 'd mmm yyyy' : 'd mmm' } : null; }
  if ((m = /^([a-z]{3,9}\.?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?$/i.exec(t)) && month(m[1])) { const y = m[3] ? +m[3] : thisYear(); return valid(y, month(m[1]), +m[2]) ? { v: serial(y, month(m[1]), +m[2]), nf: m[3] ? 'mmm d, yyyy' : 'mmm d' } : null; }
  if ((m = /^([a-z]{3,9}\.?)[\s-]+(\d{4})$/i.exec(t)) && month(m[1])) return { v: serial(+m[2], month(m[1]), 1), nf: 'mmm yyyy' };
  return null;
}
const thisYear = () => new Date().getFullYear();
/** A plain number with optional thousands commas. */
export function plainNumber(t: string): number | null {
  if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)) return Number(t);
  if (/^[+-]?\d{1,3}(,\d{3})+(\.\d*)?$/.test(t)) return Number(t.replace(/,/g, ''));
  if (/^[+-]?(\d+|\d{1,3}(\.\d{3})+),\d+$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.')); // 1,5 and 1.234,50 as written in much of Europe
  return null;
}
const CUR = '€|\\$|£|¥|₹|₽|₺|₩|kr|zł|CHF|EUR|USD|GBP|Fr\\.';
const before = new RegExp(`^([+-]?)\\s*(${CUR})\\s*([+-]?)(.+)$`, 'i'), after = new RegExp(`^(.+?)\\s*(${CUR})$`, 'i');

export function parseTyped(text: string, loc: Locale = DEFAULT_LOCALE): Typed {
  if (text[0] === "'") return { v: text.slice(1) };
  const t = text.trim(); if (!t) return { v: text };
  const first = t.charCodeAt(0);
  if (first > 64 && first < 123 && t.length > 24) return { v: text };
  let n = plainNumber(t);
  if (n !== null) return { v: n, ...(/,\d{3}(\D|$)|\.\d+,/.test(t) ? { nf: /[.,]\d+$/.test(t) && !/,\d{3}$/.test(t) ? '#,##0.00' : '#,##0' } : /e/i.test(t) ? { nf: '0.00E+00' } : {}) };
  if (/^true$/i.test(t)) return { v: true }; if (/^false$/i.test(t)) return { v: false };
  let m: RegExpExecArray | null;
  if (t.endsWith('%')) { n = plainNumber(t.slice(0, -1).trim()); if (n !== null) return { v: Number((n / 100).toPrecision(15)), nf: /\.\d/.test(t) ? '0.00%' : '0%' }; }
  if (/^\(.+\)$/.test(t)) { n = plainNumber(t.slice(1, -1)); if (n !== null && n >= 0) return { v: -n, nf: '#,##0.00;(#,##0.00)' }; }
  if ((m = before.exec(t))) { n = plainNumber(m[4].trim()); if (n !== null) return { v: m[1] === '-' || m[3] === '-' ? -n : n, nf: currencyFormat(m[2], /\.\d/.test(m[4]) ? 2 : 0) }; }
  if ((m = after.exec(t))) { n = plainNumber(m[1].trim()); if (n !== null) return { v: n, nf: currencyFormat(m[2], /\.\d/.test(m[1]) ? 2 : 0, true) }; }
  const time = parseTime(t); if (time) return { v: time.v, nf: time.nf };
  if (/\d/.test(t) && t.length < 40) {
    const d = parseDate(t, loc); if (d) return { v: d.v, nf: d.nf };
    if ((m = /^(.+?)(?:T|,?\s+)(\d{1,2}:\d{2}.*)$/.exec(t))) { const a = parseDate(m[1], loc), b = parseTime(m[2]); if (a && b && b.v < 1) return { v: a.v + b.v, nf: `${a.nf} ${b.nf}` }; }
    if ((m = /^([+-]?\d+)\s+(\d{1,3})\/(\d{1,3})$/.exec(t)) && +m[3]) { const w = +m[1]; return { v: w + (w < 0 || t[0] === '-' ? -1 : 1) * (+m[2] / +m[3]), nf: '# ?/?' }; }
  }
  return { v: text };
}
export const currencyFormat = (sym: string, decimals = 2, behind = false) => { const num = `#,##0${decimals ? '.' + '0'.repeat(decimals) : ''}`; const s = /^[€$£¥]$/.test(sym) ? sym : `"${sym}"`; return behind ? `${num} ${s}` : /^[a-z]/i.test(sym) ? `${s} ${num}` : `${s}${num}`; };
/** Text used as a number in a formula: "12" + 1. Null when it is not one. */
export function textToNumber(text: string): number | null { const t = text.trim(); if (!t) return null; const n = plainNumber(t); if (n !== null) return n; const p = parseTyped(t, DEFAULT_LOCALE); return typeof p.v === 'number' ? p.v : null; }
export { today };

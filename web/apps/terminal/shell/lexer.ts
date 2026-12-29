// Cuts a command line into words and signs. Words keep what was quoted and what has to be filled in later.
import { SyntaxProblem, type Param, type Part, type Script, type Word } from './ast';

export type Token = { t: 'word'; w: Word } | { t: 'op'; v: string; start: number } | { t: 'io'; fd: number; start: number } | { t: 'eof'; start: number };
const OPS = ['<<<', '<<-', '&>>', ';;&', '&&', '||', ';;', ';&', '|&', '&>', '<<', '>>', '<&', '>&', '<>', '>|', ';', '|', '&', '(', ')', '<', '>', '\n'];
const META = ' \t\n|&;()<>';
const NAME = /[A-Za-z_][A-Za-z0-9_]*/y;
export const isName = (s: string) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(s);
export type SubParse = (src: string, pos: number, until: string) => { body: Script; end: number };

export class Lexer {
  pos = 0; private lines: number[] | null = null;
  heredocs: { word: Word; strip: boolean; quoted: boolean; tag: string }[] = [];
  constructor(public src: string, pos: number, private sub: SubParse) { this.pos = pos; }
  lineAt(pos: number) { if (!this.lines) { this.lines = [0]; for (let i = 0; (i = this.src.indexOf('\n', i)) >= 0; i++) this.lines.push(i + 1); } let a = 0; let b = this.lines.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (this.lines[m] <= pos) a = m; else b = m - 1; } return a + 1; }
  edited() { this.lines = null; }
  fail(message: string, pos = this.pos, incomplete = false): never { throw new SyntaxProblem(message, pos, incomplete, this.lineAt(pos)); }
  blank() {
    const s = this.src; for (;;) { const c = s[this.pos]; if (c === ' ' || c === '\t' || c === '\r') this.pos++; else if (c === '\\' && s[this.pos + 1] === '\n') this.pos += 2; else if (c === '#') { while (this.pos < s.length && s[this.pos] !== '\n') this.pos++; } else return; }
  }
  token(): Token {
    this.blank(); const s = this.src; const start = this.pos; if (start >= s.length) return { t: 'eof', start };
    const c = s[start];
    if (c >= '0' && c <= '9') { const m = /(\d{1,2})(?=[<>])/y; m.lastIndex = start; const r = m.exec(s); if (r) { this.pos += r[1].length; return { t: 'io', fd: Number(r[1]), start }; } }
    if (!((c === '<' || c === '>') && s[start + 1] === '(')) for (const op of OPS) if (s.startsWith(op, start)) { this.pos += op.length; if (op === '\n') this.bodies(); return { t: 'op', v: op, start }; }
    return { t: 'word', w: this.word() };
  }
  /** Reads the texts of <<EOF after the end of the line. */
  private bodies() {
    for (const h of this.heredocs.splice(0)) {
      let text = ''; const from = this.pos;
      for (;;) {
        if (this.pos >= this.src.length) this.fail(`The text after << needs a line with only ${h.tag}`, from, true);
        let e = this.src.indexOf('\n', this.pos); if (e < 0) e = this.src.length; let l = this.src.slice(this.pos, e); this.pos = Math.min(this.src.length, e + 1); if (h.strip) l = l.replace(/^\t+/, '');
        if (l === h.tag) break; text += `${l}\n`; if (e >= this.src.length) this.fail(`The text after << needs a line with only ${h.tag}`, from, true);
      }
      h.word.parts = h.quoted ? [{ t: 'lit', v: text, q: true }] : [{ t: 'dq', parts: new Lexer(text, 0, this.sub).inner('', true, true) }];
    }
  }
  word(): Word {
    const s = this.src; const start = this.pos; const w: Word = { parts: [], start, end: start };
    // name=, name+=, name[key]=
    NAME.lastIndex = start; const m = NAME.exec(s);
    if (m) {
      let p = start + m[0].length; let index: Word | undefined;
      if (s[p] === '[') { const e = this.closing(p); if (e > 0 && /^\+?=/.test(s.slice(e + 1, e + 3))) { index = new Lexer(s.slice(p + 1, e), 0, this.sub).whole(); p = e + 1; } }
      const append = s[p] === '+' && s[p + 1] === '='; if (append) p++;
      if (s[p] === '=') {
        this.pos = p + 1; const head: Part = { t: 'lit', v: s.slice(start, p + 1), q: false };
        if (s[this.pos] === '(') {
          this.pos++; const array: { index?: Word; value: Word }[] = [];
          for (;;) {
            this.blank(); if (this.pos >= s.length) this.fail('The list after = has no closing )', p + 1, true); if (s[this.pos] === '\n') { this.pos++; continue; } if (s[this.pos] === ')') { this.pos++; break; }
            if (META.includes(s[this.pos])) this.fail(`Did not expect ${s[this.pos]} in a list`);
            if (s[this.pos] === '[') { const e = this.closing(this.pos); if (e > 0 && s[e + 1] === '=') { const key = new Lexer(s.slice(this.pos + 1, e), 0, this.sub).whole(); this.pos = e + 2; const at = this.pos; array.push({ index: key, value: { parts: this.inner(META, false), start: at, end: this.pos } }); continue; } }
            array.push({ value: this.word() });
          }
          w.assign = { name: m[0], index, append, array, value: { parts: [], start: p + 1, end: this.pos } }; w.parts = [head]; w.end = this.pos; return w;
        }
        const value = this.inner(META, false); w.assign = { name: m[0], index, append, value: { parts: value, start: p + 1, end: this.pos } }; w.parts = [head, ...value]; w.end = this.pos; return w;
      }
    }
    w.parts = this.inner(META, false); w.end = this.pos;
    if (w.parts.length === 1 && w.parts[0].t === 'lit' && !w.parts[0].q) w.lit = w.parts[0].v;
    return w;
  }
  whole(): Word { const parts = this.inner('', false); return { parts, start: 0, end: this.pos }; }
  private closing(open: number): number { const s = this.src; let d = 0; for (let i = open; i < s.length; i++) { const c = s[i]; if (c === '\\') i++; else if (c === "'" || c === '"') { const e = s.indexOf(c, i + 1); if (e < 0) return -1; i = e; } else if (c === '[') d++; else if (c === ']' && --d === 0) return i; else if (c === '\n') return -1; } return -1; }
  /** Everything up to one of the `stops` (not consumed). dq: we are inside "...", here: inside a <<text. */
  inner(stops: string, dq: boolean, here = false): Part[] {
    const s = this.src; const out: Part[] = []; let lit = ''; const flush = () => { if (lit) { out.push({ t: 'lit', v: lit, q: dq }); lit = ''; } }; const quoted = (v: string) => { flush(); out.push({ t: 'lit', v, q: true }); };
    const begin = this.pos;
    while (this.pos < s.length) {
      const c = s[this.pos];
      if (c === '\\') {
        const n = s[this.pos + 1]; if (n === undefined) { if (!dq && !here) this.fail('A backslash at the very end waits for more', this.pos, true); lit += c; this.pos++; continue; }
        if (n === '\n') { this.pos += 2; continue; }
        if (dq && !(n === '$' || n === '`' || n === '\\' || (n === '"' && !here) || (n === '}' && stops.includes('}')))) { lit += c + n; this.pos += 2; continue; }
        if (dq) lit += n; else quoted(n); this.pos += 2; continue;
      }
      if (c === '`') { flush(); out.push(this.ticks()); continue; }
      if (c === '$') { const p = this.dollar(dq); if (typeof p === 'string') lit += p; else { flush(); out.push(p); } continue; }
      if (stops.includes(c)) {
        const before = s[this.pos - 1];
        if (c === '(' && !dq && this.pos > begin && '?*+@!'.includes(before) && stops === META) { const e = this.group(this.pos); if (e > 0) { lit += s.slice(this.pos, e); this.pos = e; continue; } }
        if ((c === '<' || c === '>') && s[this.pos + 1] === '(' && stops === META && this.pos === begin) { const r = this.sub(s, this.pos + 2, ')'); this.pos = r.end; out.push({ t: 'proc', body: r.body, dir: c }); continue; }
        break;
      }
      if (!dq && c === "'") { const e = s.indexOf("'", this.pos + 1); if (e < 0) this.fail("A quote ' is still open", this.pos, true); quoted(s.slice(this.pos + 1, e)); this.pos = e + 1; continue; }
      if (c === '"' && !here) { const from = this.pos; if (dq && stops === '"') break; flush(); this.pos++; const parts = this.inner('"', true); if (s[this.pos] !== '"') this.fail('A quote " is still open', from, true); this.pos++; out.push({ t: 'dq', parts }); continue; }
      lit += c; this.pos++;
    }
    flush(); return out;
  }
  private group(open: number): number { const s = this.src; let d = 0; for (let i = open; i < s.length && s[i] !== '\n'; i++) { if (s[i] === '\\') i++; else if (s[i] === '(') d++; else if (s[i] === ')' && --d === 0) return i + 1; } return -1; }
  private ticks(): Part { const from = this.pos++; let t = ''; const s = this.src; for (;;) { const c = s[this.pos]; if (c === undefined) this.fail('A ` is still open', from, true); if (c === '`') { this.pos++; break; } if (c === '\\' && '`$\\'.includes(s[this.pos + 1])) { t += s[this.pos + 1]; this.pos += 2; continue; } t += c; this.pos++; } return { t: 'cmd', body: this.sub(t, 0, '').body }; }
  private dollar(dq: boolean): Part | string {
    const s = this.src; const from = this.pos; const n = s[from + 1];
    if (n === '(' && s[from + 2] === '(') { const e = this.arithEnd(from + 3); if (e >= 0) { const expr = new Lexer(s.slice(from + 3, e), 0, this.sub); this.pos = e + 2; return { t: 'arith', expr: { parts: expr.inner('', true), start: from, end: e } }; } if (e === -2) this.fail('$(( is still open', from, true); }
    if (n === '(') { const r = this.sub(s, from + 2, ')'); this.pos = r.end; return { t: 'cmd', body: r.body }; }
    if (n === '{') { this.pos = from + 2; return { t: 'param', p: this.param(from, dq) }; }
    if (n === "'" && !dq) { let i = from + 2; while (i < s.length && s[i] !== "'") i += s[i] === '\\' ? 2 : 1; if (i >= s.length) this.fail("A quote ' is still open", from, true); this.pos = i + 1; return { t: 'lit', v: unescape(s.slice(from + 2, i)), q: true }; }
    if (n === '"' && !dq) { this.pos++; return ''; }
    NAME.lastIndex = from + 1; const m = NAME.exec(s); if (m) { this.pos = from + 1 + m[0].length; return { t: 'param', p: { name: m[0] } }; }
    if (n && /[0-9@*#?$!_-]/.test(n)) { this.pos = from + 2; return { t: 'param', p: { name: n } }; }
    this.pos++; return '$';
  }
  /** Where the )) is: its position, -1 if this is $( (..) ..), -2 if it is still open. */
  arithEnd(at: number): number { const s = this.src; let d = 0; for (let i = at; i < s.length; i++) { const c = s[i]; if (c === '\\') i++; else if (c === '(') d++; else if (c === ')') { if (d === 0) return s[i + 1] === ')' ? i : s[i + 1] === undefined ? -2 : -1; d--; } else if (c === '"' || c === "'") { const e = s.indexOf(c, i + 1); if (e < 0) return -2; i = e; } } return -2; }
  private param(from: number, dq: boolean): Param {
    const s = this.src; const open = (): never => this.fail('${ is still open', from, true); const p: Param = { name: '' };
    if (s[this.pos] === '#' && s[this.pos + 1] !== '}' && /[A-Za-z0-9_@*]/.test(s[this.pos + 1] || '')) { p.len = true; this.pos++; } else if (s[this.pos] === '!' && /[A-Za-z0-9_@*]/.test(s[this.pos + 1] || '')) { p.indirect = true; this.pos++; }
    NAME.lastIndex = this.pos; const m = NAME.exec(s) || /\d+|[@*#?$!-]/y; const name = m instanceof RegExp ? ((m.lastIndex = this.pos), m.exec(s)?.[0]) : m[0]; if (this.pos >= s.length) open(); if (!name) this.fail('That ${...} has no name', from); p.name = name!; this.pos += p.name.length;
    if (s[this.pos] === '[') { const e = this.closing(this.pos); if (e < 0) open(); const t = s.slice(this.pos + 1, e); p.index = t === '@' || t === '*' ? t : new Lexer(t, 0, this.sub).whole(); this.pos = e + 1; }
    if (p.indirect) { if (p.index === '@' || p.index === '*') { p.indirect = false; p.keys = true; } else if ((s[this.pos] === '*' || s[this.pos] === '@') && s[this.pos + 1] === '}') { p.indirect = false; p.prefix = true; this.pos++; } }
    if (s[this.pos] === '}') { this.pos++; return p; } if (this.pos >= s.length) open(); if (p.len) this.fail('That ${#...} cannot be read', from);
    const op = [':-', ':=', ':?', ':+', '##', '%%', '//', '/#', '/%', '^^', ',,', '-', '=', '?', '+', '#', '%', '/', '^', ',', ':', '@'].find((o) => s.startsWith(o, this.pos)); if (!op) this.fail(`Did not expect ${s[this.pos]} in \${...}`); p.op = op; this.pos += op!.length;
    const piece = (stops: string, q: boolean): Word => { const start = this.pos; const parts = this.inner(stops, q); return { parts, start, end: this.pos }; };
    if (op![0] === '/') { p.arg = piece('/}', false); if (s[this.pos] === '/') { this.pos++; p.arg2 = piece('}', false); } }
    else if (op === ':') { p.arg = this.offset(); if (s[this.pos] === ':') { this.pos++; p.arg2 = piece('}', true); } }
    else p.arg = piece('}', dq && /^:?[-=?+]$/.test(op!));
    if (s[this.pos] !== '}') open(); this.pos++; return p;
  }
  private offset(): Word { const start = this.pos; const s = this.src; let d = 0; let i = start; for (; i < s.length; i++) { const c = s[i]; if (c === '(' || c === '{' || c === '?') d++; else if (c === ')' || (c === '}' && d > 0)) d--; else if (c === '}' || (c === ':' && d <= 0)) break; else if (c === ':') d--; } const parts = new Lexer(s.slice(start, i), 0, this.sub).inner('', true); this.pos = i; return { parts, start, end: i }; }
}
const ESC: Record<string, string> = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', f: '\f', v: '\v', e: '\x1b', E: '\x1b', '\\': '\\', "'": "'", '"': '"', '?': '?' };
/** \n, \t, \x41, \u00e9, \033 as in $'...' and printf. */
export function unescape(s: string, zero = false): string {
  return s.replace(/\\(x[0-9a-fA-F]{1,2}|u[0-9a-fA-F]{1,4}|U[0-9a-fA-F]{1,8}|0?[0-7]{1,3}|c[\s\S]|[\s\S])/g, (all, e: string) => {
    if (/^[xuU][0-9a-fA-F]/.test(e)) { const n = parseInt(e.slice(1), 16); return n <= 0x10ffff ? String.fromCodePoint(n) : all; } if (/^[0-7]/.test(e)) return String.fromCharCode(parseInt(e, 8) & 255); if (e[0] === 'c' && e.length === 2 && !zero) return String.fromCharCode(e.charCodeAt(1) & 31); return ESC[e] ?? all;
  });
}

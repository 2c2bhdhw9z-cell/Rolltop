// Builds the tree of a script: lists, pipelines, if/for/while/case, functions.
import { SyntaxProblem, type AndOr, type Assign, type Cmd, type Cond, type Pipeline, type Redir, type Script, type Word } from './ast';
import { Lexer, isName, type Token } from './lexer';

export const RESERVED = ['if', 'then', 'elif', 'else', 'fi', 'for', 'in', 'while', 'until', 'do', 'done', 'case', 'esac', 'function', 'time', '{', '}', '!', '[['];
const REDIR = new Set(['<', '>', '>>', '>|', '<>', '<&', '>&', '&>', '&>>', '<<', '<<-', '<<<']);
const UNARY = /^-[abcdefghknoprstuvwxzLNOS]$/; const BINARY = new Set(['=', '==', '!=', '=~', '<', '>', '-eq', '-ne', '-lt', '-le', '-gt', '-ge', '-nt', '-ot', '-ef']);
export interface ParseOptions { alias?: (name: string) => string | undefined }

class Parser {
  lex: Lexer; tok!: Token; private guards: { name: string; until: number }[] = [];
  constructor(src: string, pos: number, private o: ParseOptions) { this.lex = new Lexer(src, pos, (s, p, until) => { const sub = new Parser(s, p, o); const body = sub.script(until ? [until] : []); if (until && !sub.isOp(until)) sub.lex.fail('$( is still open', Math.max(0, p - 2), true); return { body, end: sub.opEnd - sub.grown }; }); this.next(); }
  opEnd = 0; grown = 0;
  next() { const t = (this.tok = this.lex.token()); this.opEnd = this.lex.pos; return t; }
  get at() { return this.tok.t === 'word' ? this.tok.w.start : this.tok.start; }
  isOp(v: string) { return this.tok.t === 'op' && this.tok.v === v; }
  isWord(v: string) { return this.tok.t === 'word' && this.tok.w.lit === v; }
  unexpected(): never { const t = this.tok; if (t.t === 'eof') this.lex.fail('The command is not complete', t.start, true); const v = t.t === 'word' ? this.lex.src.slice(t.w.start, t.w.end) : t.t === 'op' ? (t.v === '\n' ? 'the end of the line' : t.v) : String(t.fd); this.lex.fail(`Did not expect ${v} here`, this.at); }
  need(v: string) { if (!this.isWord(v)) { if (this.tok.t === 'eof') this.lex.fail(`Waiting for ${v}`, this.at, true); this.lex.fail(`Expected ${v} here`, this.at); } this.next(); }
  needOp(v: string) { if (!this.isOp(v)) { if (this.tok.t === 'eof') this.lex.fail(`Waiting for ${v}`, this.at, true); this.unexpected(); } this.next(); }
  lines() { while (this.isOp('\n')) this.next(); }
  /** Commands until one of these words or signs (which is not consumed). */
  script(until: string[], atLeastOne = false): Script {
    const items: Script['items'] = [];
    for (;;) {
      this.lines(); const t = this.tok; if (t.t === 'eof') break; if (t.t === 'op' && (until.includes(t.v) || (t.v.startsWith(';;') || t.v === ';&') && until.includes(';;'))) break; if (t.t === 'word' && t.w.lit !== undefined && until.includes(t.w.lit)) break;
      const start = this.at; const node = this.andOr(); const text = this.lex.src.slice(start, this.at).trim(); let bg = false;
      if (this.isOp('&')) { bg = true; this.next(); } else if (this.isOp(';') || this.isOp('\n')) this.next();
      else { const u = this.tok; const ends = u.t === 'eof' || (u.t === 'op' && (until.includes(u.v) || (until.includes(';;') && /^;;|^;&/.test(u.v)))); if (!ends) this.unexpected(); }
      items.push({ node, bg, text });
    }
    if (atLeastOne && !items.length) this.unexpected();
    return { items };
  }
  andOr(): AndOr { const first = this.pipeline(); const rest: AndOr['rest'] = []; while (this.isOp('&&') || this.isOp('||')) { const op = (this.tok as any).v; this.next(); this.lines(); rest.push({ op, p: this.pipeline() }); } return { first, rest }; }
  pipeline(): Pipeline {
    let neg = false; let timed = false; for (;;) { this.aliases(); if (this.isWord('!')) { neg = !neg; this.next(); } else if (this.isWord('time')) { timed = true; this.next(); if (this.isWord('-p')) this.next(); } else break; }
    const cmds = [this.command()]; const both: boolean[] = []; while (this.isOp('|') || this.isOp('|&')) { both.push(this.isOp('|&')); this.next(); this.lines(); cmds.push(this.command()); }
    return { neg, timed, cmds, both };
  }
  /** An alias is put into the text in place of the word, once per name. */
  aliases() {
    while (this.o.alias && this.tok.t === 'word' && this.tok.w.lit !== undefined) {
      const w = this.tok.w; const name = w.lit!; this.guards = this.guards.filter((g) => w.start < g.until); if (this.guards.some((g) => g.name === name)) return; const v = this.o.alias(name); if (v === undefined) return;
      this.lex.src = this.lex.src.slice(0, w.start) + v + this.lex.src.slice(w.end); const grow = v.length - (w.end - w.start); this.grown += grow; this.guards.forEach((g) => { g.until += grow; }); this.guards.push({ name, until: w.start + v.length }); this.lex.pos = w.start; this.lex.edited(); this.next();
    }
  }
  command(): Cmd {
    this.aliases(); const t = this.tok; const line = this.lex.lineAt(this.at); const redirs: Redir[] = []; let c: Cmd;
    if (t.t === 'op') {
      if (t.v === '(') {
        if (this.lex.src[this.lex.pos] === '(') { const e = this.lex.arithEnd(this.lex.pos + 1); if (e >= 0) { const expr = this.raw(this.lex.pos + 1, e); this.lex.pos = e + 2; this.next(); return this.after({ t: 'arith', expr, redirs, line }); } if (e === -2) this.lex.fail('(( is still open', t.start, true); }
        this.next(); const body = this.script([')'], true); this.needOp(')'); return this.after({ t: 'sub', body, redirs, line });
      }
      if (REDIR.has(t.v)) return this.simple(line); this.unexpected();
    }
    if (t.t === 'io') return this.simple(line); if (t.t === 'eof') this.unexpected();
    const w = (t as any).w.lit as string | undefined;
    switch (w) {
      case '{': this.next(); c = { t: 'group', body: this.script(['}'], true), redirs, line }; this.need('}'); return this.after(c);
      case 'if': {
        const arms: { test: Script; body: Script }[] = []; let other: Script | undefined; this.next();
        for (;;) { const test = this.script(['then'], true); this.need('then'); const body = this.script(['elif', 'else', 'fi'], true); arms.push({ test, body }); if (this.isWord('elif')) { this.next(); continue; } if (this.isWord('else')) { this.next(); other = this.script(['fi'], true); } this.need('fi'); break; }
        return this.after({ t: 'if', arms, other, redirs, line });
      }
      case 'while': case 'until': { this.next(); const test = this.script(['do'], true); const body = this.body(); return this.after({ t: 'while', until: w === 'until', test, body, redirs, line }); }
      case 'for': {
        this.next();
        if (this.isOp('(') && this.lex.src[this.lex.pos] === '(') {
          const from = this.lex.pos + 1; const e = this.lex.arithEnd(from); if (e === -2) this.lex.fail('for (( is still open', this.at, true); const parts = this.lex.src.slice(from, e).split(';'); if (e < 0 || parts.length !== 3) this.lex.fail('Write it like for ((i = 0; i < 5; i++))', from);
          let p = from; const ws = parts.map((x) => { const r = this.raw(p, p + x.length); p += x.length + 1; return r; }); this.lex.pos = e + 2; this.next(); if (this.isOp(';')) this.next(); return this.after({ t: 'cfor', init: ws[0], test: ws[1], step: ws[2], body: this.body(), redirs, line });
        }
        const v = this.tok; if (v.t !== 'word' || !v.w.lit || !isName(v.w.lit)) { if (v.t === 'eof') this.unexpected(); this.lex.fail('Give the loop a name, like for f in *.txt', this.at); } const name = (v as any).w.lit; this.next(); this.lines(); let words: Word[] | null = null;
        if (this.isWord('in')) { this.next(); words = []; while (this.tok.t === 'word') { words.push(this.tok.w); this.next(); } if (this.isOp(';') || this.isOp('\n')) this.next(); else this.unexpected(); } else if (this.isOp(';')) this.next();
        return this.after({ t: 'for', name, words, body: this.body(), redirs, line });
      }
      case 'case': {
        this.next(); if (this.tok.t !== 'word') this.unexpected(); const word = (this.tok as any).w as Word; this.next(); this.lines(); this.need('in'); this.lines(); const arms: { pats: Word[]; body: Script; end: string }[] = [];
        while (!this.isWord('esac')) {
          if (this.isOp('(')) this.next(); const pats: Word[] = []; for (;;) { if (this.tok.t !== 'word') this.unexpected(); pats.push((this.tok as any).w); this.next(); if (this.isOp('|')) { this.next(); continue; } break; } this.needOp(')');
          const body = this.script([';;', 'esac']); let end = ';;'; if (this.tok.t === 'op' && /^;/.test(this.tok.v)) { end = this.tok.v; this.next(); } this.lines(); arms.push({ pats, body, end });
        }
        this.next(); return this.after({ t: 'case', word, arms, redirs, line });
      }
      case '[[': { this.next(); const expr = this.cond(); this.need(']]'); return this.after({ t: 'cond', expr, redirs, line }); }
      case 'function': { const start = this.at; this.next(); const n = this.tok; if (n.t !== 'word' || !n.w.lit) this.unexpected(); this.next(); if (this.isOp('(')) { this.next(); this.needOp(')'); } return this.func((n as any).w.lit, start, line); }
      case 'then': case 'elif': case 'else': case 'fi': case 'do': case 'done': case 'esac': case '}': this.unexpected();
    }
    return this.simple(line);
  }
  private func(name: string, start: number, line: number): Cmd { this.lines(); const body = this.command(); if (body.t === 'simple') this.lex.fail(`The body of ${name} belongs in { }`, start); return { t: 'func', name, body, text: this.lex.src.slice(start, this.at).replace(/[\s;&|)]+$/, ''), redirs: [], line }; }
  private body(): Script { this.lines(); this.need('do'); const b = this.script(['done'], true); this.need('done'); return b; }
  private raw(from: number, to: number): Word { return { parts: new Lexer(this.lex.src.slice(from, to), 0, (this.lex as any).sub).inner('', true), start: from, end: to }; }
  private after(c: Cmd): Cmd { while (this.redir(c.redirs)); return c; }
  private redir(list: Redir[]): boolean {
    let fd = -1; if (this.tok.t === 'io') { fd = this.tok.fd; this.next(); } if (this.tok.t !== 'op' || !REDIR.has(this.tok.v)) return false;
    const op = this.tok.v; if (op === '<<' || op === '<<-') {
      const from = this.at; this.lex.blank(); const s = this.lex.src; if (this.lex.pos >= s.length || s[this.lex.pos] === '\n') this.lex.fail('<< needs a word that ends the text', from, true); const w = this.lex.word(); const tag = w.parts.map((p) => (p.t === 'lit' ? p.v : p.t === 'dq' ? p.parts.map((x: any) => x.v ?? '').join('') : '')).join(''); const quoted = w.parts.some((p) => p.t === 'dq' || (p.t === 'lit' && p.q));
      const word: Word = { parts: [], start: w.start, end: w.end }; this.lex.heredocs.push({ word, strip: op === '<<-', quoted, tag }); list.push({ fd: fd < 0 ? 0 : fd, op: '<<', word }); this.next(); if (this.tok.t === 'eof' && this.lex.heredocs.length) this.lex.fail(`The text after << needs a line with only ${tag}`, from, true); return true;
    }
    this.next(); if (this.tok.t !== 'word') { if (this.tok.t === 'io') { list.push({ fd: fd < 0 ? (op[0] === '<' ? 0 : 1) : fd, op: op as any, word: { parts: [{ t: 'lit', v: String(this.tok.fd), q: false }], start: this.at, end: this.at + 1, lit: String(this.tok.fd) } }); this.next(); return true; } if (this.tok.t === 'eof' || this.isOp('\n')) this.lex.fail(`${op} needs a file name after it`, this.at, this.tok.t === 'eof' && false); this.unexpected(); }
    list.push({ fd: fd < 0 ? (op[0] === '<' ? 0 : 1) : fd, op: op as any, word: (this.tok as any).w }); this.next(); return true;
  }
  private simple(line: number): Cmd {
    const redirs: Redir[] = []; const assigns: Assign[] = []; const words: Word[] = []; const start = this.at;
    for (;;) {
      if (this.redir(redirs)) continue; const t = this.tok; if (t.t !== 'word') break;
      if (!words.length && t.w.assign) { assigns.push(t.w.assign); this.next(); this.aliases(); continue; }
      words.push(t.w); this.next();
      if (words.length === 1 && this.isOp('(')) { const name = this.lex.src.slice(t.w.start, t.w.end); if (!redirs.length && !assigns.length && /^[^\s'"$`\\]+$/.test(name)) { this.next(); if (this.isOp(')')) { this.next(); return this.func(name, start, line); } } this.unexpected(); }
      if (words.length === 1 && /\s$/.test(this.o.alias?.(t.w.lit ?? '') || '')) this.aliases();
    }
    if (!words.length && !assigns.length && !redirs.length) this.unexpected();
    return { t: 'simple', assigns, words, redirs, line };
  }
  private cond(): Cond { this.lines(); let a = this.condAnd(); this.lines(); while (this.isOp('||')) { this.next(); a = { t: 'or', a, b: this.condAnd() }; this.lines(); } return a; }
  private condAnd(): Cond { let a = this.condOne(); this.lines(); while (this.isOp('&&')) { this.next(); a = { t: 'and', a, b: this.condOne() }; this.lines(); } return a; }
  private condOne(): Cond {
    this.lines(); if (this.isWord('!')) { this.next(); return { t: 'not', a: this.condOne() }; } if (this.isOp('(')) { this.next(); const a = this.cond(); this.needOp(')'); return a; }
    const t = this.tok; if (t.t !== 'word') this.unexpected(); const a = (t as any).w as Word; if (a.lit === ']]') this.lex.fail('[[ ]] needs something to test', a.start); this.next();
    if (a.lit && UNARY.test(a.lit) && this.tok.t === 'word' && this.tok.w.lit !== ']]') { const w = this.tok.w; this.next(); return { t: 'un', op: a.lit, a: w }; }
    const op = this.tok.t === 'word' ? this.tok.w.lit : this.tok.t === 'op' ? this.tok.v : undefined;
    if (op && BINARY.has(op)) { if (op === '=~') { this.lex.blank(); const start = this.lex.pos; const parts = this.regex(); this.next(); return { t: 'bin', op, a, b: { parts, start, end: this.lex.pos } }; } this.next(); if (this.tok.t !== 'word') this.unexpected(); const b = (this.tok as any).w; this.next(); return { t: 'bin', op, a, b }; }
    return { t: 'un', op: '-n', a };
  }
  /** After =~ the brackets of the expression belong to it. */
  private regex() { const s = this.lex.src; let d = 0; let i = this.lex.pos; for (; i < s.length; i++) { const c = s[i]; if (c === '\\') { i++; continue; } if (c === '"' || c === "'") { const e = s.indexOf(c, i + 1); if (e < 0) this.lex.fail(`A quote ${c} is still open`, i, true); i = e; continue; } if (c === '[') { const e = s.indexOf(']', i + 2); if (e > 0 && !/\n/.test(s.slice(i, e))) { i = e; continue; } } if (c === '(') d++; else if (c === ')') { if (!d) break; d--; } else if (/\s/.test(c) && !d) break; else if (c === '\n') break; } const parts = new Lexer(s.slice(this.lex.pos, i), 0, (this.lex as any).sub).inner('', false); this.lex.pos = i; return parts; }
}
export function parse(src: string, o: ParseOptions = {}): Script { const p = new Parser(src, 0, o); const s = p.script([]); if (p.tok.t !== 'eof') p.unexpected(); return s; }
/** Is there more to come (an open quote, a loop without done)? Then Enter makes a new line instead of running. */
export function needsMore(src: string): string | null { try { parse(src); return null; } catch (e) { return e instanceof SyntaxProblem && e.incomplete ? e.message : null; } }
export { SyntaxProblem };

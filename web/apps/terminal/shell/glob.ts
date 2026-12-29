// Patterns: *, ?, [a-z], [!x], ** and @(a|b). A backslash makes the next sign plain.
const SPECIAL = /[*?[\]\\(){}|+@!^$./]/;
export const escapeGlob = (s: string) => s.replace(/[*?[\]\\()|+@!]/g, '\\$&');
export const hasGlob = (p: string) => /(^|[^\\])(\\\\)*([*?[]|[+@!]\()/.test(p);
export const plain = (p: string) => p.replace(/\\([\s\S])/g, '$1');
const CLASSES: Record<string, string> = { alpha: 'a-zA-ZÀ-ɏ', digit: '0-9', alnum: 'a-zA-Z0-9À-ɏ', upper: 'A-ZÀ-ÖØ-Þ', lower: 'a-zß-öø-ÿ', space: '\\s', blank: ' \\t', punct: '!-\\/:-@\\[-`{-~', xdigit: '0-9a-fA-F', word: '\\w', cntrl: '\\x00-\\x1f\\x7f', print: '\\x20-\\x7e', graph: '\\x21-\\x7e' };
/** `path`: * and ? stop at a slash. `lazy`: match as little as possible. */
export function globSource(p: string, o: { path?: boolean; lazy?: boolean } = {}): string {
  let r = ''; let i = 0; const any = o.path ? '[^/]' : '[\\s\\S]'; const star = `${any}*${o.lazy ? '?' : ''}`;
  const group = (): string => { let d = 1; let j = i; const alts: string[] = []; let from = i; for (; j < p.length; j++) { if (p[j] === '\\') j++; else if (p[j] === '(') d++; else if (p[j] === ')' && --d === 0) break; else if (p[j] === '|' && d === 1) { alts.push(p.slice(from, j)); from = j + 1; } } if (d) return ''; alts.push(p.slice(from, j)); i = j + 1; return alts.map((a) => globSource(a, o)).join('|'); };
  while (i < p.length) {
    const c = p[i++];
    if ('?*+@!'.includes(c) && p[i] === '(') { const keep = i++; const g = group(); if (g || p[keep + 1] === ')') { r += c === '!' ? `(?:(?!(?:${g})(?:/|$))${any}*)` : `(?:${g})${c === '@' ? '' : c}`; continue; } i = keep; }
    if (c === '*') { if (p[i] === '*' && o.path) { i++; if (p[i] === '/') { i++; r += '(?:[^/]+/)*'; } else r += '[\\s\\S]*'; } else { while (p[i] === '*') i++; r += star; } }
    else if (c === '?') r += any;
    else if (c === '\\') { const n = p[i++] ?? '\\'; r += SPECIAL.test(n) ? `\\${n}` : n; }
    else if (c === '[') {
      let j = i; if (p[j] === '!' || p[j] === '^') j++; if (p[j] === ']') j++; while (j < p.length && p[j] !== ']') { if (p[j] === '[' && p[j + 1] === ':') { const e = p.indexOf(':]', j); if (e > 0) j = e + 1; } if (p[j] === '\\') j++; j++; }
      if (j >= p.length) { r += '\\['; continue; } let body = p.slice(i, j); i = j + 1; const not = /^[!^]/.test(body); if (not) body = body.slice(1);
      r += `[${not ? '^' : ''}${body.replace(/\[:(\w+):\]|\\([\s\S])|([\][\\^])/g, (_, cl, esc, one) => (cl ? CLASSES[cl] || '' : `\\${esc || one}`))}]`;
    } else r += SPECIAL.test(c) ? `\\${c}` : c;
  }
  return r;
}
const cache = new Map<string, RegExp>();
export function globRegex(p: string, flags = ''): RegExp { const k = `${flags}:${p}`; let r = cache.get(k); if (!r) { if (cache.size > 500) cache.clear(); try { r = new RegExp(`^(?:${globSource(p)})$`, flags); } catch { r = /^(?!)$/; } cache.set(k, r); } return r; }
export const matches = (s: string, pattern: string, flags = '') => globRegex(pattern, flags).test(s);

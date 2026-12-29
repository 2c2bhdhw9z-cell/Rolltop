// Whole numbers as in $((...)): 64 bits, C operators, names of variables.
export interface Names { get(name: string, index?: string): string; set(name: string, value: string, index?: string): void }
const BIN: Record<string, number> = { ',': 0, '||': 3, '&&': 4, '|': 5, '^': 6, '&': 7, '==': 8, '!=': 8, '<': 9, '>': 9, '<=': 9, '>=': 9, '<<': 10, '>>': 10, '+': 11, '-': 11, '*': 12, '/': 12, '%': 12, '**': 14 };
const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '<<=', '>>=', '&=', '|=', '^=', '**=']);
const wrap = (n: bigint) => BigInt.asIntN(64, n); const yes = (b: boolean) => (b ? 1n : 0n);
export function arith(src: string, names: Names, depth = 0): bigint {
  if (depth > 60) throw new Error('that sum refers to itself');
  const toks = src.match(/\s+|\d+#[0-9a-zA-Z@_]+|0[xX][0-9a-fA-F]+|\d+(?:\.\d+)?|[A-Za-z_]\w*|\*\*=|<<=|>>=|\*\*|\+\+|--|<<|>>|<=|>=|==|!=|&&|\|\||[-+*/%&|^]=|[-+*/%&|^=<>!~?:,()[\]]|[\s\S]/g)?.filter((t) => t.trim()) || []; let i = 0;
  const bad = (what?: string): never => { throw new Error(what || (i >= toks.length ? `the sum "${src.trim()}" is not complete` : `did not expect "${toks[i]}" in the sum "${src.trim()}"`)); };
  const num = (t: string): bigint => { if (/\./.test(t)) bad(`only whole numbers here, not ${t} (use bc for the rest)`); if (t.includes('#')) { const [b, d] = t.split('#'); const base = BigInt(b); let r = 0n; for (const c of d) { const v = /\d/.test(c) ? +c : /[a-z]/.test(c) ? c.charCodeAt(0) - 87 : /[A-Z]/.test(c) ? c.charCodeAt(0) - (+b <= 36 ? 55 : 29) : c === '@' ? 62 : 63; if (BigInt(v) >= base) bad(`${c} is not a digit in base ${b}`); r = r * base + BigInt(v); } return r; } if (/^0[0-7]+$/.test(t)) return BigInt(`0o${t.slice(1)}`); if (/^0\d/.test(t)) bad(`${t} starts with 0, so it is read in base 8, where 8 and 9 do not exist`); return BigInt(t); };
  const value = (name: string, ix?: string): bigint => { const v = names.get(name, ix).trim(); if (!v) return 0n; if (/^-?(0|[1-9]\d*)$/.test(v)) return wrap(BigInt(v)); return arith(v, names, depth + 1); };
  type Ref = { name: string; ix?: string } | null; let run = true; let ref: Ref = null;
  const put = (r: Ref, v: bigint) => { if (run && r) names.set(r.name, String(v), r.ix); return v; };
  const apply = (op: string, a: bigint, b: bigint): bigint => {
    switch (op) { case '+': return wrap(a + b); case '-': return wrap(a - b); case '*': return wrap(a * b); case '/': case '%': if (b === 0n) { if (!run) return 0n; bad('a number cannot be divided by zero'); } return op === '/' ? wrap(a / b) : a % b; case '**': if (b < 0n) bad('a power below zero needs bc'); if (b > 1024n && (a > 1n || a < -1n)) return 0n; return wrap(a ** b);
      case '<<': return wrap(a << (b & 63n)); case '>>': return a >> (b & 63n); case '&': return a & b; case '|': return a | b; case '^': return a ^ b; case '==': return yes(a === b); case '!=': return yes(a !== b); case '<': return yes(a < b); case '>': return yes(a > b); case '<=': return yes(a <= b); case '>=': return yes(a >= b); case ',': return b; }
    return bad();
  };
  const primary = (): bigint => {
    const t = toks[i++]; ref = null; if (t === undefined) return bad();
    if (t === '(') { const v = expr(0); if (toks[i++] !== ')') { i--; bad(); } ref = null; return v; }
    if (t === '-') return wrap(-unary()); if (t === '+') return unary(); if (t === '!') return yes(unary() === 0n); if (t === '~') return ~unary();
    if (t === '++' || t === '--') { primary(); const r = ref as Ref; if (!r) bad(); const v = value(r!.name, r!.ix) + (t === '++' ? 1n : -1n); put(r, v); ref = null; return v; }
    if (/^\d/.test(t)) return num(t);
    if (/^[A-Za-z_]/.test(t)) {
      let ix: string | undefined; if (toks[i] === '[') { let d = 0; const from = i; for (; i < toks.length; i++) { if (toks[i] === '[') d++; else if (toks[i] === ']' && --d === 0) break; } if (i >= toks.length) bad(); ix = toks.slice(from + 1, i).join(' '); i++; }
      const me: Ref = { name: t, ix }; if (toks[i] === '++' || toks[i] === '--') { const v = value(t, ix); put(me, v + (toks[i++] === '++' ? 1n : -1n)); ref = null; return v; }
      if (ASSIGN.has(toks[i])) { const op = toks[i++]; const v = expr(1); const n = op === '=' ? v : apply(op.slice(0, -1), run ? value(t, ix) : 0n, v); put(me, n); ref = null; return n; }
      const v = run ? value(t, ix) : 0n; ref = me; return v;
    }
    i--; return bad();
  };
  const unary = (): bigint => { const v = primary(); if (toks[i] === '**') { i++; return apply('**', v, unary()); } return v; };
  const expr = (min: number): bigint => {
    let a = unary();
    for (;;) {
      const op = toks[i];
      if (op === '?' && min <= 2) { i++; const was = run; const c = a !== 0n; run = was && c; const x = expr(1); if (toks[i++] !== ':') { i--; bad(); } run = was && !c; const y = expr(1); run = was; a = c ? x : y; ref = null; continue; }
      const p = BIN[op]; if (p === undefined || p < min) return a; i++; ref = null;
      if (op === '&&' || op === '||') { const was = run; const skip = op === '&&' ? a === 0n : a !== 0n; run = was && !skip; const b = expr(p + 1); run = was; a = op === '&&' ? yes(!skip && b !== 0n) : yes(skip || b !== 0n); } else a = apply(op, a, expr(p + 1));
    }
  };
  if (!toks.length) return 0n; const v = expr(0); if (i < toks.length) bad(); return v;
}

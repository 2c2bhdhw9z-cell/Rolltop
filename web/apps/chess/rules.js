// The rules of chess, in one file used by the page, the engine and the server.
// The board is "0x88": square = rank * 16 + file, a1 = 0, h8 = 0x77. White pieces are 1..6, black ones 9..14.
export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
const LETTERS = ' PNBRQK  pnbrqk';
const KNIGHT = [33, 31, 18, 14, -33, -31, -18, -14], KING = [1, -1, 16, -16, 17, 15, -17, -15], DIAG = [17, 15, -17, -15], LINE = [1, -1, 16, -16];
export const DOUBLE = 1, EP = 2, SHORT = 3, LONG = 4;
export const from = (m) => m & 127, to = (m) => (m >> 7) & 127, taken = (m) => (m >> 14) & 15, promo = (m) => (m >> 18) & 7, flag = (m) => (m >> 21) & 7;
const mv = (f, t, cap, pro, fl) => f | (t << 7) | (cap << 14) | (pro << 18) | (fl << 21);
export const SQUARES = []; for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) SQUARES.push(r * 16 + f);
export const name = (s) => 'abcdefgh'[s & 7] + ((s >> 4) + 1);
export const square = (n) => (/^[a-h][1-8]$/.test(n) ? n.charCodeAt(0) - 97 + (n.charCodeAt(1) - 49) * 16 : -1);

// keys for hashing, always the same
let seed = 0x2f6e2b1; const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (t ^ (t >>> 14)) | 0; };
const ZA = new Int32Array(16 * 128), ZB = new Int32Array(16 * 128), CA = new Int32Array(16), CB = new Int32Array(16), EA = new Int32Array(8), EB = new Int32Array(8);
for (let i = 0; i < ZA.length; i++) { ZA[i] = rnd(); ZB[i] = rnd(); } for (let i = 1; i < 16; i++) { CA[i] = rnd(); CB[i] = rnd(); } for (let i = 0; i < 8; i++) { EA[i] = rnd(); EB[i] = rnd(); } const SA = rnd(), SB = rnd();
// what stays of the castling rights when something moves from or to a square
const KEEP = new Uint8Array(128).fill(15); KEEP[0x00] = 13; KEEP[0x04] = 12; KEEP[0x07] = 14; KEEP[0x70] = 7; KEEP[0x74] = 3; KEEP[0x77] = 11;

export class Position {
  constructor(fen = START) { this.sq = new Uint8Array(128); this.kings = [-1, -1]; this.past = []; this.load(fen); }
  load(fen) {
    const bad = problem(fen); if (bad) throw new Error(bad);
    const [place, side, castle = '-', ep = '-', half = '0', full = '1'] = fen.trim().split(/\s+/); this.sq.fill(0); this.kings = [-1, -1]; this.past = [];
    place.split('/').forEach((row, i) => { let f = 0; for (const c of row) { if (c >= '1' && c <= '8') f += +c; else { const p = LETTERS.indexOf(c); const s = (7 - i) * 16 + f++; this.sq[s] = p; if ((p & 7) === K) this.kings[p >> 3] = s; } } });
    this.side = side === 'b' ? 1 : 0; const b = this.sq;
    this.castle = (castle.includes('K') && b[4] === K && b[7] === R ? 1 : 0) | (castle.includes('Q') && b[4] === K && b[0] === R ? 2 : 0) | (castle.includes('k') && b[0x74] === K + 8 && b[0x77] === R + 8 ? 4 : 0) | (castle.includes('q') && b[0x74] === K + 8 && b[0x70] === R + 8 ? 8 : 0);
    this.ep = -1; const e = square(ep); if (e >= 0 && (e >> 4) === (this.side ? 2 : 5) && !b[e] && b[e + (this.side ? 16 : -16)] === (this.side ? P : P + 8) && this.#canTakeEp(e, this.side)) this.ep = e;
    this.half = Math.max(0, parseInt(half) || 0); this.full = Math.max(1, parseInt(full) || 1); this.#rehash(); return this;
  }
  #rehash() { let a = 0, b = 0; for (const s of SQUARES) { const p = this.sq[s]; if (p) { a ^= ZA[p * 128 + s]; b ^= ZB[p * 128 + s]; } } a ^= CA[this.castle]; b ^= CB[this.castle]; if (this.ep >= 0) { a ^= EA[this.ep & 7]; b ^= EB[this.ep & 7]; } if (this.side) { a ^= SA; b ^= SB; } this.ha = a; this.hb = b; }
  /** Is a pawn of `side` standing next to the pawn that just went two steps? */
  #canTakeEp(e, side) { const d = side ? 16 : -16; const p = side ? P + 8 : P; const l = e + d - 1, r = e + d + 1; return (!(l & 0x88) && this.sq[l] === p) || (!(r & 0x88) && this.sq[r] === p); }
  copy() { const c = Object.create(Position.prototype); return copyInto(c, this); }
  fen() {
    let out = ''; for (let r = 7; r >= 0; r--) { let gap = 0; for (let f = 0; f < 8; f++) { const p = this.sq[r * 16 + f]; if (!p) gap++; else { if (gap) out += gap; gap = 0; out += LETTERS[p]; } } if (gap) out += gap; if (r) out += '/'; }
    const c = this.castle; return `${out} ${this.side ? 'b' : 'w'} ${c ? (c & 1 ? 'K' : '') + (c & 2 ? 'Q' : '') + (c & 4 ? 'k' : '') + (c & 8 ? 'q' : '') : '-'} ${this.ep >= 0 ? name(this.ep) : '-'} ${this.half} ${this.full}`;
  }
  /** Is square s attacked by that side? */
  attacked(s, by) {
    const b = this.sq; const c = by << 3; const pd = by ? 16 : -16; let t = s + pd - 1; if (!(t & 0x88) && b[t] === P + c) return true; t = s + pd + 1; if (!(t & 0x88) && b[t] === P + c) return true;
    for (let i = 0; i < 8; i++) { t = s + KNIGHT[i]; if (!(t & 0x88) && b[t] === N + c) return true; t = s + KING[i]; if (!(t & 0x88) && b[t] === K + c) return true; }
    for (let i = 0; i < 4; i++) {
      let d = DIAG[i]; t = s + d; while (!(t & 0x88)) { const p = b[t]; if (p) { if (p === B + c || p === Q + c) return true; break; } t += d; }
      d = LINE[i]; t = s + d; while (!(t & 0x88)) { const p = b[t]; if (p) { if (p === R + c || p === Q + c) return true; break; } t += d; }
    }
    return false;
  }
  inCheck(side = this.side) { return this.attacked(this.kings[side], side ^ 1); }
  /** All moves by the way pieces go, before asking whether the own king is left in check. */
  pseudo(out = [], onlyTakes = false) {
    const b = this.sq, us = this.side, c = us << 3; const add = (f, t, cap, last) => { if (last) { out.push(mv(f, t, cap, Q, 0)); if (!onlyTakes) out.push(mv(f, t, cap, N, 0), mv(f, t, cap, R, 0), mv(f, t, cap, B, 0)); } else out.push(mv(f, t, cap, 0, 0)); };
    for (let i = 0; i < 64; i++) {
      const f = ((i >> 3) << 4) | (i & 7); const p = b[f]; if (!p || p >> 3 !== us) continue; const k = p & 7;
      if (k === P) {
        const d = us ? -16 : 16; const last = (f >> 4) === (us ? 1 : 6); let t = f + d;
        if (!b[t] && (!onlyTakes || last)) { add(f, t, 0, last); if (!onlyTakes && (f >> 4) === (us ? 6 : 1) && !b[t + d]) out.push(mv(f, t + d, 0, 0, DOUBLE)); }
        for (let j = -1; j < 2; j += 2) { t = f + d + j; if (t & 0x88) continue; const x = b[t]; if (x) { if (x >> 3 !== us) add(f, t, x, last); } else if (t === this.ep) out.push(mv(f, t, P + 8 - c, 0, EP)); }
      } else if (k === N || k === K) {
        const o = k === N ? KNIGHT : KING; for (let j = 0; j < 8; j++) { const t = f + o[j]; if (t & 0x88) continue; const x = b[t]; if (x ? x >> 3 !== us : !onlyTakes) out.push(mv(f, t, x, 0, 0)); }
      } else {
        const lo = k === B ? 4 : 0, hi = k === R ? 4 : 8; for (let j = lo; j < hi; j++) { const d = KING[j]; let t = f + d; while (!(t & 0x88)) { const x = b[t]; if (x) { if (x >> 3 !== us) out.push(mv(f, t, x, 0, 0)); break; } if (!onlyTakes) out.push(mv(f, t, 0, 0, 0)); t += d; } }
      }
    }
    if (!onlyTakes && this.castle) {
      const h = us ? 0x70 : 0, k = h + 4, them = us ^ 1; const right = us ? this.castle >> 2 : this.castle & 3;
      if (right & 1 && !b[h + 5] && !b[h + 6] && !this.attacked(k, them) && !this.attacked(h + 5, them)) out.push(mv(k, h + 6, 0, 0, SHORT));
      if (right & 2 && !b[h + 3] && !b[h + 2] && !b[h + 1] && !this.attacked(k, them) && !this.attacked(h + 3, them)) out.push(mv(k, h + 2, 0, 0, LONG));
    }
    return out;
  }
  /** Makes a move. Returns false, with nothing changed, when it would leave the own king in check. */
  make(m) {
    const b = this.sq, f = m & 127, t = (m >> 7) & 127, cap = (m >> 14) & 15, pro = (m >> 18) & 7, fl = (m >> 21) & 7, us = this.side, p = b[f];
    this.past.push(m, this.castle, this.ep, this.half, this.ha, this.hb); let a = this.ha, h = this.hb;
    a ^= ZA[p * 128 + f] ^ CA[this.castle]; h ^= ZB[p * 128 + f] ^ CB[this.castle]; if (this.ep >= 0) { a ^= EA[this.ep & 7]; h ^= EB[this.ep & 7]; }
    if (cap) { const x = fl === EP ? t + (us ? 16 : -16) : t; b[x] = 0; a ^= ZA[cap * 128 + x]; h ^= ZB[cap * 128 + x]; }
    const q = pro ? pro + (us << 3) : p; b[f] = 0; b[t] = q; a ^= ZA[q * 128 + t]; h ^= ZB[q * 128 + t];
    if ((p & 7) === K) { this.kings[us] = t; if (fl === SHORT || fl === LONG) { const rf = fl === SHORT ? t + 1 : t - 2, rt = fl === SHORT ? t - 1 : t + 1, r = b[rf]; b[rf] = 0; b[rt] = r; a ^= ZA[r * 128 + rf] ^ ZA[r * 128 + rt]; h ^= ZB[r * 128 + rf] ^ ZB[r * 128 + rt]; } }
    this.castle &= KEEP[f] & KEEP[t]; a ^= CA[this.castle]; h ^= CB[this.castle]; this.half = cap || (p & 7) === P ? 0 : this.half + 1; if (us) this.full++;
    this.side = us ^ 1; a ^= SA; h ^= SB; this.ep = -1; if (fl === DOUBLE) { const e = (f + t) >> 1; if (this.#canTakeEp(e, us ^ 1)) { this.ep = e; a ^= EA[e & 7]; h ^= EB[e & 7]; } }
    this.ha = a; this.hb = h; if (this.attacked(this.kings[us], us ^ 1)) { this.unmake(); return false; } return true;
  }
  unmake() {
    const s = this.past, b = this.sq; this.hb = s.pop(); this.ha = s.pop(); this.half = s.pop(); this.ep = s.pop(); this.castle = s.pop(); const m = s.pop();
    const f = m & 127, t = (m >> 7) & 127, cap = (m >> 14) & 15, fl = (m >> 21) & 7; const us = (this.side ^= 1); if (us) this.full--; const p = (m >> 18) & 7 ? P + (us << 3) : b[t]; b[f] = p; b[t] = 0;
    if (cap) b[fl === EP ? t + (us ? 16 : -16) : t] = cap; if ((p & 7) === K) { this.kings[us] = f; if (fl === SHORT) { b[t + 1] = b[t - 1]; b[t - 1] = 0; } else if (fl === LONG) { b[t - 2] = b[t + 1]; b[t + 1] = 0; } }
  }
  /** Lets the other side move (only for the engine). */
  pass() { this.past.push(0, this.castle, this.ep, this.half, this.ha, this.hb); if (this.ep >= 0) { this.ha ^= EA[this.ep & 7]; this.hb ^= EB[this.ep & 7]; this.ep = -1; } this.side ^= 1; this.ha ^= SA; this.hb ^= SB; }
  unpass() { const s = this.past; this.hb = s.pop(); this.ha = s.pop(); this.half = s.pop(); this.ep = s.pop(); this.castle = s.pop(); s.pop(); this.side ^= 1; }
  moves() { return this.pseudo().filter((m) => { if (!this.make(m)) return false; this.unmake(); return true; }); }
  anyMove() { for (const m of this.pseudo()) if (this.make(m)) { this.unmake(); return true; } return false; }
  /** Two positions are the same when this text is the same: pieces, side, castling, and a pawn that can really be taken in passing. */
  key() { let e = '-'; if (this.ep >= 0 && this.moves().some((m) => flag(m) === EP)) e = name(this.ep); const f = this.fen().split(' '); return `${f[0]} ${f[1]} ${f[2]} ${e}`; }
}
const copyInto = (c, p) => { c.sq = p.sq.slice(); c.kings = [...p.kings]; c.past = [...p.past]; for (const k of ['side', 'castle', 'ep', 'half', 'full', 'ha', 'hb']) c[k] = p[k]; return c; };

/** Why a FEN cannot be played, in plain words, or null when it is fine. */
export function problem(fen) {
  if (typeof fen !== 'string' || fen.length > 120) return 'That is not a position.'; const [place, side = 'w'] = fen.trim().split(/\s+/); const rows = (place || '').split('/'); if (rows.length !== 8) return 'A position needs eight rows.'; if (side !== 'w' && side !== 'b') return 'It must say whose move it is: w or b.';
  const b = new Uint8Array(128); const n = {}; for (let i = 0; i < 8; i++) { let f = 0; for (const c of rows[i]) { if (c >= '1' && c <= '8') f += +c; else { const p = c === ' ' ? -1 : LETTERS.indexOf(c); if (p < 1) return `“${c}” is not a piece.`; if (f > 7) return `Row ${8 - i} has too many squares.`; if ((p & 7) === P && (i === 0 || i === 7)) return 'Pawns cannot stand on the first or last row.'; b[(7 - i) * 16 + f++] = p; n[p] = (n[p] || 0) + 1; } } if (f !== 8) return `Row ${8 - i} needs eight squares.`; }
  if (n[K] !== 1 || n[K + 8] !== 1) return 'Each side needs exactly one king.'; if (n[P] > 8 || n[P + 8] > 8) return 'A side cannot have more than eight pawns.';
  for (const c of [0, 8]) { let all = 0; for (let k = 1; k < 7; k++) all += n[k + c] || 0; if (all > 16) return 'A side cannot have more than sixteen pieces.'; }
  const t = Object.create(Position.prototype); t.sq = b; const kingOf = (p) => SQUARES.find((s) => b[s] === p); const wait = side === 'w' ? 1 : 0; if (t.attacked(kingOf(K + wait * 8), wait ^ 1)) return 'The side that is not to move is in check.'; return null;
}

/** Can neither side ever give mate? King alone, one minor piece, or only bishops on squares of one colour. */
export function insufficient(pos) {
  let knights = 0; const shades = [0, 0]; for (const s of SQUARES) { const k = pos.sq[s] & 7; if (k === P || k === R || k === Q) return false; if (k === N) knights++; else if (k === B) shades[((s >> 4) + s) & 1]++; }
  const bishops = shades[0] + shades[1]; return knights + bishops <= 1 || (!knights && (!shades[0] || !shades[1]));
}
/** Could this side still win if the other one ran out of time? */
export function canWin(pos, side) { let minor = 0; for (const s of SQUARES) { const p = pos.sq[s]; if (!p || p >> 3 !== side || (p & 7) === K) continue; if ((p & 7) === N || (p & 7) === B) minor++; else return true; } if (!minor) return false; if (minor > 1) return !insufficient(pos); return SQUARES.some((s) => { const p = pos.sq[s]; return p && p >> 3 !== side && (p & 7) !== K && (p & 7) !== Q; }); }
/** How a game stands. `keys` are the keys of all positions so far, the present one included. */
export function verdict(pos, keys = []) {
  if (!pos.anyMove()) return pos.inCheck() ? { result: pos.side ? '1-0' : '0-1', reason: 'mate' } : { result: '1/2-1/2', reason: 'stalemate' };
  if (insufficient(pos)) return { result: '1/2-1/2', reason: 'material' }; if (keys.length) { const k = keys[keys.length - 1]; if (keys.filter((x) => x === k).length >= 3) return { result: '1/2-1/2', reason: 'repetition' }; }
  if (pos.half >= 100) return { result: '1/2-1/2', reason: 'fifty' }; return null;
}

export const uci = (m) => name(from(m)) + name(to(m)) + (promo(m) ? ' nbrq'[promo(m) - 1] : '');
export const fromUci = (pos, text) => pos.moves().find((m) => uci(m) === String(text)) || 0;
/** Written the usual way: Nf3, exd5, O-O, e8=Q+, Rfd1#. */
export function san(pos, m) {
  const fl = flag(m); let t; const p = pos.sq[from(m)] & 7;
  if (fl === SHORT) t = 'O-O'; else if (fl === LONG) t = 'O-O-O'; else if (p === P) t = (taken(m) ? `${name(from(m))[0]}x` : '') + name(to(m)) + (promo(m) ? `=${LETTERS[promo(m)]}` : '');
  else { const twins = pos.moves().filter((x) => x !== m && to(x) === to(m) && pos.sq[from(x)] === pos.sq[from(m)]); let who = ''; const n = name(from(m)); if (twins.length) { const file = twins.some((x) => (from(x) & 7) === (from(m) & 7)), rank = twins.some((x) => from(x) >> 4 === from(m) >> 4); who = !file ? n[0] : !rank ? n[1] : n; } t = LETTERS[p] + who + (taken(m) ? 'x' : '') + name(to(m)); }
  pos.make(m); if (pos.inCheck()) t += pos.anyMove() ? '+' : '#'; pos.unmake(); return t;
}
/** Reads what a person or a PGN writes: "Nf3", "nf3", "e4", "exd5", "0-0", "e8Q", "e2e4", "e2-e4". Gives 0 when it is no legal move or could be two. */
export function fromSan(pos, text) {
  const t = String(text).trim().replace(/[+#!?]+$/g, '').replace(/\s*e\.?p\.?$/, ''); const all = pos.moves(); if (/^[0oO]-?[0oO]$/.test(t)) return all.find((m) => flag(m) === SHORT) || 0; if (/^[0oO]-?[0oO]-?[0oO]$/.test(t)) return all.find((m) => flag(m) === LONG) || 0;
  const u = /^([a-h][1-8])[-x ]?([a-h][1-8])=?([nbrqNBRQ])?$/.exec(t); if (u) { const w = u[1] + u[2]; const l = all.filter((m) => uci(m).slice(0, 4) === w); return l.length > 1 ? l.find((m) => uci(m)[4] === (u[3] || 'q').toLowerCase()) || 0 : l[0] || 0; }
  const read = (s) => { const x = /^([KQRBN])?([a-h])?([1-8])?[x:]?([a-h][1-8])(?:=?\(?([QRBNqrbn])\)?)?$/.exec(s); if (!x) return []; const kind = x[1] ? LETTERS.indexOf(x[1]) : P; const goal = square(x[4]); const l = all.filter((m) => to(m) === goal && (pos.sq[from(m)] & 7) === kind && (!x[2] || (from(m) & 7) === x[2].charCodeAt(0) - 97) && (!x[3] || from(m) >> 4 === +x[3] - 1)); return l.length > 1 && l.every((m) => promo(m)) ? l.filter((m) => promo(m) === LETTERS.indexOf((x[5] || 'Q').toUpperCase())) : l; };
  let l = read(t); if (l.length !== 1 && /^[kqrbn]/.test(t)) { const y = read(t[0].toUpperCase() + t.slice(1)); if (!l.length) l = y; } return l.length === 1 ? l[0] : 0;
}
export function perft(pos, depth) { if (!depth) return 1; let n = 0; for (const m of pos.pseudo()) if (pos.make(m)) { n += depth > 1 ? perft(pos, depth - 1) : 1; pos.unmake(); } return n; }

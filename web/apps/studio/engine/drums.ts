// Drum sounds worked out sample by sample, so that they are the same in the window, in an export and on every machine.
import type { Kit, KitId, Pad } from './types';

export interface Lane { p: number; id: string; name: string }
/** Pitches follow the usual percussion map, so MIDI files fit. */
export const LANES: Lane[] = [
  { p: 36, id: 'kick', name: 'Kick' }, { p: 38, id: 'snare', name: 'Snare' }, { p: 39, id: 'clap', name: 'Clap' }, { p: 37, id: 'rim', name: 'Rim' },
  { p: 42, id: 'hat', name: 'Hi-hat' }, { p: 46, id: 'open', name: 'Open hat' }, { p: 70, id: 'shaker', name: 'Shaker' }, { p: 51, id: 'ride', name: 'Ride' },
  { p: 45, id: 'tomlow', name: 'Low tom' }, { p: 50, id: 'tomhigh', name: 'High tom' }, { p: 76, id: 'block', name: 'Block' }, { p: 49, id: 'crash', name: 'Crash' },
];
export const laneOf = (p: number) => LANES.find((l) => l.p === p);
export const KITS: { id: KitId; name: string; about: string }[] = [
  { id: 'room', name: 'Room', about: 'A small dry drum kit' }, { id: 'circuit', name: 'Circuit', about: 'Long kick, sharp electric hats' },
  { id: 'dust', name: 'Dust', about: 'Soft and worn, like an old tape' }, { id: 'stationery', name: 'Stationery', about: 'Stamps, staples, pencils and torn paper' },
];
export const PAD: Pad = { level: 1, tune: 0, decay: 1, pan: 0 };
const PANS: Record<string, number> = { hat: 0.18, open: 0.18, shaker: -0.3, ride: 0.32, tomlow: -0.28, tomhigh: 0.22, block: -0.4, crash: -0.22, rim: -0.12 };
export const makeKit = (base: KitId): Kit => ({ base, pads: Object.fromEntries(LANES.map((l) => [l.id, { ...PAD, pan: PANS[l.id] ?? 0 }])) });

export function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const TAU = Math.PI * 2;
type F = (x: number) => number;
function biquad(kind: 'low' | 'high' | 'band', freq: number, q: number, rate: number): F {
  const w = TAU * Math.min(freq, rate * 0.47) / rate, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
  const [b0, b1, b2] = kind === 'low' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : kind === 'high' ? [(1 + c) / 2, -(1 + c), (1 + c) / 2] : [al, 0, -al];
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => { const y = (b0 * x + b1 * x1 + b2 * x2 + 2 * c * y1 - (1 - al) * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}
interface Ctx { rate: number; tune: number; decay: number; noise: () => number }
const fill = (c: Ctx, sec: number, fn: (t: number, i: number) => number) => { const n = Math.ceil(Math.min(sec, 6) * c.rate); const out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = fn(i / c.rate, i); return out; };
const ex = (t: number, tau: number) => Math.exp(-t / tau);

/** A tone that falls from f0 to f1, with a click in front: kicks and toms. */
function thump(c: Ctx, o: { f0: number; f1: number; sweep: number; decay: number; click: number; drive: number; hold?: number; air?: number }) {
  let ph = 0; const hp = biquad('high', 1800, 0.7, c.rate), air = biquad('band', 900, 0.6, c.rate); const d = o.decay * c.decay;
  return fill(c, d * 7 + 0.02, (t) => {
    const f = (o.f1 + (o.f0 - o.f1) * ex(t, o.sweep)) * c.tune; ph += (TAU * f) / c.rate;
    const amp = t < (o.hold ?? 0) ? 1 : ex(t - (o.hold ?? 0), d); const nz = c.noise();
    const x = Math.sin(ph) * amp + hp(nz) * o.click * ex(t, 0.003) + air(nz) * (o.air ?? 0) * ex(t, 0.03);
    return (o.drive ? Math.tanh(x * (1 + o.drive)) / Math.tanh(1 + o.drive) : x) * Math.min(1, t / 0.0006);
  });
}
function snare(c: Ctx, o: { f: number; tone: number; toneDecay: number; decay: number; low: number; high: number }) {
  let p1 = 0, p2 = 0; const hp = biquad('high', o.low, 0.7, c.rate), lp = biquad('low', o.high, 0.7, c.rate); const d = o.decay * c.decay;
  return fill(c, d * 7 + 0.02, (t) => { const bend = 1 + 0.5 * ex(t, 0.012); p1 += (TAU * o.f * c.tune * bend) / c.rate; p2 += (TAU * o.f * 1.59 * c.tune * bend) / c.rate; return (Math.sin(p1) + 0.6 * Math.sin(p2)) * o.tone * ex(t, o.toneDecay * c.decay) + lp(hp(c.noise())) * (0.75 * ex(t, d) + 0.5 * ex(t, 0.012)); });
}
function clap(c: Ctx, o: { f: number; q: number; gap: number; hits: number; decay: number }) {
  const bp = biquad('band', o.f * c.tune, o.q, c.rate), hp = biquad('high', 500, 0.7, c.rate); const last = o.gap * (o.hits - 1);
  return fill(c, last + o.decay * c.decay * 7, (t) => { let e = 0; for (let k = 0; k < o.hits - 1; k++) { const u = t - k * o.gap; if (u >= 0 && u < o.gap) e = Math.max(e, ex(u, o.gap * 0.35)); } if (t >= last) e = ex(t - last, o.decay * c.decay); return hp(bp(c.noise())) * e; });
}
const METAL = [2, 3, 4.16, 5.43, 6.79, 8.21];
/** Six square waves that do not fit together, mixed with noise: hats, ride and crash. */
function metal(c: Ctx, o: { f: number; high: number; metal: number; decay: number; attack?: number; tail?: number; top?: number }) {
  const ph = METAL.map((_, i) => i * 0.37); const h1 = biquad('high', o.high, 0.8, c.rate), h2 = biquad('high', o.high * 0.8, 0.7, c.rate), lp = biquad('low', o.top ?? 17000, 0.7, c.rate); const d = o.decay * c.decay;
  return fill(c, d * 7 + (o.tail ? o.tail * c.decay * 5 : 0), (t) => { let m = 0; for (let k = 0; k < 6; k++) { ph[k] += (o.f * METAL[k] * c.tune) / c.rate; m += ph[k] % 1 < 0.5 ? 1 : -1; } const x = lp(h2(h1((m / 6) * o.metal + c.noise() * (1 - o.metal * 0.6)))); return x * (ex(t, d) + (o.tail ? 0.35 * ex(t, o.tail * c.decay) : 0)) * (o.attack ? Math.min(1, t / o.attack) : Math.min(1, t / 0.0004)); });
}
function puff(c: Ctx, o: { f: number; q: number; attack: number; decay: number; grain?: number }) {
  const bp = biquad('band', o.f * c.tune, o.q, c.rate); let g = 1, left = 0;
  return fill(c, o.attack + o.decay * c.decay * 7, (t) => { if (o.grain && left-- <= 0) { left = Math.round(c.rate * o.grain * (0.4 + Math.abs(c.noise()))); g = 0.25 + Math.abs(c.noise()) * 1.2; } const e = t < o.attack ? (t / o.attack) ** 2 : ex(t - o.attack, o.decay * c.decay); return bp(c.noise()) * e * g; });
}
function knock(c: Ctx, o: { f: number; g: number; decay: number; click: number }) {
  let a = 0, b = 0; const hp = biquad('high', 2500, 0.7, c.rate);
  return fill(c, o.decay * c.decay * 8 + 0.01, (t) => { a += (TAU * o.f * c.tune) / c.rate; b += (TAU * o.g * c.tune) / c.rate; return (Math.sin(a) + 0.55 * Math.sin(b)) * ex(t, o.decay * c.decay) * Math.min(1, t / 0.0005) + hp(c.noise()) * o.click * ex(t, 0.002); });
}
type Maker = (c: Ctx) => Float32Array;
type Sounds = Record<string, [Maker, number]>; // the number is the loudest sample it is brought to
const room: Sounds = {
  kick: [(c) => thump(c, { f0: 150, f1: 52, sweep: 0.022, decay: 0.095, click: 0.35, drive: 0.6, hold: 0.012, air: 0.25 }), 0.92], snare: [(c) => snare(c, { f: 188, tone: 0.55, toneDecay: 0.045, decay: 0.06, low: 900, high: 9500 }), 0.62],
  clap: [(c) => clap(c, { f: 1250, q: 1.1, gap: 0.011, hits: 4, decay: 0.055 }), 0.55], rim: [(c) => knock(c, { f: 1720, g: 560, decay: 0.012, click: 0.5 }), 0.42],
  hat: [(c) => metal(c, { f: 420, high: 7200, metal: 0.45, decay: 0.02 }), 0.28], open: [(c) => metal(c, { f: 420, high: 6400, metal: 0.45, decay: 0.13 }), 0.28],
  shaker: [(c) => puff(c, { f: 6200, q: 1.2, attack: 0.018, decay: 0.022 }), 0.22], ride: [(c) => metal(c, { f: 520, high: 5200, metal: 0.8, decay: 0.05, tail: 0.32 }), 0.24],
  tomlow: [(c) => thump(c, { f0: 165, f1: 92, sweep: 0.05, decay: 0.12, click: 0.15, drive: 0.2, air: 0.2 }), 0.7], tomhigh: [(c) => thump(c, { f0: 250, f1: 152, sweep: 0.045, decay: 0.09, click: 0.15, drive: 0.2, air: 0.2 }), 0.64],
  block: [(c) => knock(c, { f: 860, g: 1310, decay: 0.028, click: 0.12 }), 0.42], crash: [(c) => metal(c, { f: 460, high: 3600, metal: 0.4, decay: 0.12, tail: 0.6, attack: 0.002 }), 0.36],
};
const circuit: Sounds = {
  kick: [(c) => thump(c, { f0: 128, f1: 46, sweep: 0.03, decay: 0.24, click: 0.12, drive: 0.35, hold: 0.03 }), 0.95], snare: [(c) => snare(c, { f: 176, tone: 0.7, toneDecay: 0.07, decay: 0.075, low: 1600, high: 14000 }), 0.58],
  clap: [(c) => clap(c, { f: 1050, q: 1.6, gap: 0.0095, hits: 4, decay: 0.085 }), 0.55], rim: [(c) => knock(c, { f: 1840, g: 455, decay: 0.0085, click: 0.2 }), 0.42],
  hat: [(c) => metal(c, { f: 205, high: 8000, metal: 0.95, decay: 0.016 }), 0.28], open: [(c) => metal(c, { f: 205, high: 7600, metal: 0.95, decay: 0.16 }), 0.28],
  shaker: [(c) => puff(c, { f: 8200, q: 2, attack: 0.008, decay: 0.016 }), 0.2], ride: [(c) => metal(c, { f: 270, high: 6000, metal: 1, decay: 0.06, tail: 0.4 }), 0.24],
  tomlow: [(c) => thump(c, { f0: 128, f1: 82, sweep: 0.06, decay: 0.2, click: 0.05, drive: 0 }), 0.72], tomhigh: [(c) => thump(c, { f0: 225, f1: 150, sweep: 0.05, decay: 0.15, click: 0.05, drive: 0 }), 0.66],
  block: [(c) => knock(c, { f: 540, g: 800, decay: 0.05, click: 0 }), 0.4], crash: [(c) => metal(c, { f: 240, high: 4600, metal: 0.85, decay: 0.2, tail: 0.75 }), 0.34],
};
const dust: Sounds = {
  kick: [(c) => thump(c, { f0: 105, f1: 49, sweep: 0.028, decay: 0.12, click: 0.08, drive: 1.2, hold: 0.015, air: 0.35 }), 0.86], snare: [(c) => snare(c, { f: 172, tone: 0.5, toneDecay: 0.055, decay: 0.085, low: 500, high: 4600 }), 0.55],
  clap: [(c) => clap(c, { f: 900, q: 0.9, gap: 0.013, hits: 3, decay: 0.07 }), 0.45], rim: [(c) => knock(c, { f: 1180, g: 420, decay: 0.016, click: 0.12 }), 0.4],
  hat: [(c) => metal(c, { f: 380, high: 4200, metal: 0.3, decay: 0.022, top: 7600 }), 0.22], open: [(c) => metal(c, { f: 380, high: 3800, metal: 0.3, decay: 0.11, top: 7200 }), 0.22],
  shaker: [(c) => puff(c, { f: 4200, q: 0.9, attack: 0.022, decay: 0.026 }), 0.2], ride: [(c) => metal(c, { f: 470, high: 3400, metal: 0.65, decay: 0.05, tail: 0.28, top: 7600 }), 0.2],
  tomlow: [(c) => thump(c, { f0: 140, f1: 86, sweep: 0.05, decay: 0.13, click: 0.04, drive: 0.7, air: 0.3 }), 0.66], tomhigh: [(c) => thump(c, { f0: 215, f1: 138, sweep: 0.05, decay: 0.1, click: 0.04, drive: 0.7, air: 0.3 }), 0.6],
  block: [(c) => knock(c, { f: 640, g: 990, decay: 0.03, click: 0.05 }), 0.36], crash: [(c) => metal(c, { f: 400, high: 2600, metal: 0.3, decay: 0.15, tail: 0.5, attack: 0.004, top: 8000 }), 0.28],
};
const stationery: Sounds = {
  // a rubber stamp, a stack of paper, a stapler, a pencil, a nib, a torn sheet
  kick: [(c) => thump(c, { f0: 118, f1: 64, sweep: 0.012, decay: 0.05, click: 0.5, drive: 0.5, air: 0.9 }), 0.88], snare: [(c) => puff(c, { f: 1700, q: 0.5, attack: 0.001, decay: 0.045, grain: 0.0016 }), 0.6],
  clap: [(c) => clap(c, { f: 2100, q: 0.9, gap: 0.021, hits: 2, decay: 0.03 }), 0.5], rim: [(c) => knock(c, { f: 2350, g: 1490, decay: 0.006, click: 0.6 }), 0.42],
  hat: [(c) => puff(c, { f: 5400, q: 1.1, attack: 0.002, decay: 0.012, grain: 0.001 }), 0.26], open: [(c) => puff(c, { f: 4300, q: 0.7, attack: 0.03, decay: 0.07, grain: 0.0022 }), 0.27],
  shaker: [(c) => puff(c, { f: 3600, q: 1.6, attack: 0.035, decay: 0.02, grain: 0.003 }), 0.22], ride: [(c) => knock(c, { f: 3120, g: 4870, decay: 0.09, click: 0.1 }), 0.18],
  tomlow: [(c) => knock(c, { f: 196, g: 311, decay: 0.05, click: 0.35 }), 0.62], tomhigh: [(c) => knock(c, { f: 330, g: 523, decay: 0.04, click: 0.35 }), 0.56],
  block: [(c) => knock(c, { f: 1050, g: 1760, decay: 0.02, click: 0.4 }), 0.42], crash: [(c) => puff(c, { f: 2600, q: 0.45, attack: 0.05, decay: 0.16, grain: 0.0026 }), 0.4],
};
const BOOK: Record<KitId, Sounds> = { room, circuit, dust, stationery };

const cache = new Map<string, Float32Array>();
/** One hit as samples. The same settings always give the same samples. */
export function drumSamples(base: KitId, lane: string, tune: number, decay: number, rate: number): Float32Array {
  const key = `${base}:${lane}:${tune}:${decay}:${rate}`; let s = cache.get(key); if (s) return s;
  const [make, peak] = (BOOK[base] ?? room)[lane] ?? room.rim; let seed = 7; for (const ch of `${base}${lane}`) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0; const r = rng(seed);
  s = make({ rate, tune: 2 ** (tune / 12), decay, noise: () => r() * 2 - 1 });
  let top = 0; for (const x of s) top = Math.max(top, Math.abs(x)); const g = top ? peak / top : 0; const fade = Math.min(s.length, Math.round(rate * 0.004));
  for (let i = 0; i < s.length; i++) s[i] *= g * (i >= s.length - fade ? (s.length - i) / fade : 1);
  if (cache.size > 240) cache.delete(cache.keys().next().value!); cache.set(key, s); return s;
}
const buffers = new WeakMap<BaseAudioContext, Map<Float32Array, AudioBuffer>>();
export function drumBuffer(ctx: BaseAudioContext, kit: Kit, lane: string): AudioBuffer {
  const pad = kit.pads[lane] ?? PAD; const s = drumSamples(kit.base, lane, pad.tune, pad.decay, ctx.sampleRate); let m = buffers.get(ctx); if (!m) buffers.set(ctx, (m = new Map())); let b = m.get(s);
  if (!b) { b = ctx.createBuffer(1, s.length, ctx.sampleRate); b.copyToChannel(s as Float32Array<ArrayBuffer>, 0); m.set(s, b); if (m.size > 160) m.delete(m.keys().next().value!); }
  return b;
}

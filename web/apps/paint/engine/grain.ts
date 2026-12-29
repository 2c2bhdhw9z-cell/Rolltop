// Paper and bristle textures, worked out once from a fixed seed. Nothing is loaded.
export function rng(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const GRAIN = 256;
/** Smooth noise that repeats at the edges. */
function noise(cells: number, seed: number, stretch = 1): Float32Array {
  const r = rng(seed), cy = Math.max(2, Math.round(cells * stretch)), g = new Float32Array(cells * cy).map(() => r()), out = new Float32Array(GRAIN * GRAIN);
  for (let y = 0; y < GRAIN; y++) for (let x = 0; x < GRAIN; x++) {
    const fx = (x / GRAIN) * cells, fy = (y / GRAIN) * cy, x0 = Math.floor(fx), y0 = Math.floor(fy); let u = fx - x0, v = fy - y0; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cy; const a = g[y0 * cells + x0], b = g[y0 * cells + x1], c = g[y1 * cells + x0], d = g[y1 * cells + x1];
    out[y * GRAIN + x] = (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }
  return out;
}
/** Spread the values evenly over 0..1, so that "half the grain" really covers half the paper. */
function even(a: Float32Array) { const order = [...a.keys()].sort((i, j) => a[i] - a[j]); const out = new Float32Array(a.length); order.forEach((i, n) => { out[i] = n / (a.length - 1); }); return out; }
const mix = (...l: [Float32Array, number][]) => { const o = new Float32Array(GRAIN * GRAIN); for (const [a, k] of l) for (let i = 0; i < o.length; i++) o[i] += a[i] * k; return even(o); };
export type GrainId = 'paper' | 'chalk' | 'canvas' | 'bristle';
const made = new Map<GrainId, Float32Array>();
export function grain(id: GrainId): Float32Array {
  let g = made.get(id); if (g) return g;
  if (id === 'paper') g = mix([noise(128, 11), 0.7], [noise(64, 12), 0.5], [noise(20, 13), 0.25]);
  else if (id === 'chalk') g = mix([noise(90, 21), 0.6], [noise(40, 22), 0.7], [noise(12, 23), 0.35]);
  else if (id === 'canvas') { const n = noise(64, 31), o = new Float32Array(GRAIN * GRAIN); for (let y = 0; y < GRAIN; y++) for (let x = 0; x < GRAIN; x++) { const over = ((x >> 2) + (y >> 2)) & 1; o[y * GRAIN + x] = (over ? Math.abs((x & 3) - 1.5) : Math.abs((y & 3) - 1.5)) * 0.4 + n[y * GRAIN + x] * 0.6; } g = even(o); }
  else g = mix([noise(8, 41, 11), 0.6], [noise(16, 42, 8), 0.5], [noise(100, 43), 0.2]);
  made.set(id, g); return g;
}
/** Tips made of many hairs: strength over a square, -1..1 in both directions. */
export const TIP = 96;
const tips = new Map<string, Float32Array>();
export function tipOf(kind: 'bristle' | 'spray'): Float32Array {
  let t = tips.get(kind); if (t) return t; t = new Float32Array(TIP * TIP); const r = rng(kind === 'bristle' ? 77 : 99), n = kind === 'bristle' ? 95 : 130;
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, d = kind === 'bristle' ? Math.sqrt(r()) * 0.9 : r() ** 0.8 * 0.95, cx = (Math.cos(a) * d * 0.5 + 0.5) * TIP, cy = (Math.sin(a) * d * 0.5 + 0.5) * TIP, rad = kind === 'bristle' ? 1.6 + r() * 3.2 : 0.9 + r() * r() * 3.2, k = kind === 'bristle' ? 0.35 + r() * 0.65 : 0.6 + r() * 0.4;
    for (let y = Math.max(0, Math.floor(cy - rad - 1)); y <= Math.min(TIP - 1, cy + rad + 1); y++) for (let x = Math.max(0, Math.floor(cx - rad - 1)); x <= Math.min(TIP - 1, cx + rad + 1); x++) { const v = Math.max(0, Math.min(1, rad + 0.5 - Math.hypot(x - cx, y - cy))) * k; if (v > t[y * TIP + x]) t[y * TIP + x] = v; }
  }
  tips.set(kind, t); return t;
}

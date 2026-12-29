// Finding areas: bucket and wand.
/** Marks everything of about the same colour as the pixel at x, y. Returns strength per pixel, 0..255. */
export function flood(data: Uint8ClampedArray, w: number, h: number, x: number, y: number, tolerance: number, o: { touching: boolean; smooth: boolean; grow?: number }): Uint8Array {
  const n = w * h, out = new Uint8Array(n), s = (y * w + x) * 4, sa = data[s + 3] / 255, sr = data[s] * sa, sg = data[s + 1] * sa, sb = data[s + 2] * sa, sA = data[s + 3]; const tol = tolerance * 2.55;
  const dist = (i: number) => { const o4 = i * 4, a = data[o4 + 3] / 255; return Math.max(Math.abs(data[o4] * a - sr), Math.abs(data[o4 + 1] * a - sg), Math.abs(data[o4 + 2] * a - sb), Math.abs(data[o4 + 3] - sA)); };
  if (!o.touching) { for (let i = 0; i < n; i++) if (dist(i) <= tol) out[i] = 255; }
  else {
    const stack = [y * w + x]; out[y * w + x] = 255;
    while (stack.length) {
      const i = stack.pop()!, row = Math.floor(i / w) * w; let a = i, b = i;
      while (a > row && !out[a - 1] && dist(a - 1) <= tol) out[--a] = 255; while (b < row + w - 1 && !out[b + 1] && dist(b + 1) <= tol) out[++b] = 255;
      for (const d of [-w, w]) { let open = false; const lo = a + d, hi = b + d; if (lo < 0 || hi >= n) continue; for (let k = lo; k <= hi; k++) { if (!out[k] && dist(k) <= tol) { if (!open) { out[k] = 255; stack.push(k); open = true; } } else open = false; } }
    }
  }
  if (o.grow) return growMask(out, w, h, o.grow);
  if (o.smooth) { // the edge of a soft line belongs half to the area
    const edge: number[] = []; for (let i = 0; i < n; i++) if (!out[i]) { const X = i % w; if ((X > 0 && out[i - 1] === 255) || (X < w - 1 && out[i + 1] === 255) || (i >= w && out[i - w] === 255) || (i < n - w && out[i + w] === 255)) edge.push(i); }
    for (const i of edge) { const v = Math.max(0, 1 - (dist(i) - tol) / Math.max(24, 255 - tol)); if (v > 0.02 && v < 1) out[i] = Math.min(254, v * 255); }
  }
  return out;
}
/** Bigger (by > 0) or smaller (by < 0), with round corners. */
export function growMask(m: Uint8Array, w: number, h: number, by: number): Uint8Array {
  if (!by) return m; const r = Math.abs(by), out = new Uint8Array(m.length), grow = by > 0; const far = r + 2, INF = 1e9, r2 = (r + 0.3) ** 2;
  // Distance to the nearest pixel that is (not) in the mask: first down the columns, then along the rows.
  const col = new Float32Array(w * h).fill(INF); const src = (i: number) => (grow ? m[i] > 127 : m[i] <= 127);
  for (let x = 0; x < w; x++) { let d = INF; for (let y = 0; y < h; y++) { const i = y * w + x; d = src(i) ? 0 : d + 1; col[i] = d; } d = INF; for (let y = h - 1; y >= 0; y--) { const i = y * w + x; d = src(i) ? 0 : d + 1; if (d < col[i]) col[i] = d; } }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let near = false; const a = Math.max(0, x - far), b = Math.min(w - 1, x + far); for (let k = a; k <= b; k++) { const c = col[y * w + k]; if (c <= far && c * c + (k - x) * (k - x) <= r2) { near = true; break; } } out[i] = grow ? (near ? 255 : 0) : near ? 0 : m[i]; }
  return out;
}
/** Three box blurs, close to a bell curve. */
export function blurMask(m: Uint8Array, w: number, h: number, r: number): Uint8Array {
  let a = Float32Array.from(m), b = new Float32Array(m.length); const k = Math.max(1, Math.round(r / 1.8));
  for (let p = 0; p < 3; p++) {
    for (let y = 0; y < h; y++) { const o = y * w; let sum = 0; for (let x = -k; x <= k; x++) sum += x >= 0 && x < w ? a[o + x] : 0; for (let x = 0; x < w; x++) { b[o + x] = sum / (2 * k + 1); sum += (x + k + 1 < w ? a[o + x + k + 1] : 0) - (x - k >= 0 ? a[o + x - k] : 0); } }
    for (let x = 0; x < w; x++) { let sum = 0; for (let y = -k; y <= k; y++) sum += y >= 0 && y < h ? b[y * w + x] : 0; for (let y = 0; y < h; y++) { a[y * w + x] = sum / (2 * k + 1); sum += (y + k + 1 < h ? b[(y + k + 1) * w + x] : 0) - (y - k >= 0 ? b[(y - k) * w + x] : 0); } }
  }
  return Uint8Array.from(a, (v) => Math.round(v));
}
export type How = 'new' | 'add' | 'take' | 'both';
export function combine(old: Uint8Array | null, m: Uint8Array, how: How): Uint8Array {
  if (how === 'new' || !old) return how === 'take' || how === 'both' ? new Uint8Array(m.length) : m; const out = new Uint8Array(m.length);
  for (let i = 0; i < m.length; i++) out[i] = how === 'add' ? Math.max(old[i], m[i]) : how === 'take' ? Math.min(old[i], 255 - m[i]) : Math.min(old[i], m[i]);
  return out;
}
/** The line around a selection, as one path of straight pieces. Null when it is too ragged to draw. */
export function outline(m: Uint8Array, w: number, h: number, b: { x: number; y: number; w: number; h: number }): Path2D | null {
  const p = new Path2D(); let n = 0; const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x] > 127;
  for (let y = b.y; y <= b.y + b.h; y++) { let from = -1; for (let x = b.x; x <= b.x + b.w; x++) { const e = x < b.x + b.w && on(x, y) !== on(x, y - 1); if (e && from < 0) from = x; if (!e && from >= 0) { p.moveTo(from, y); p.lineTo(x, y); from = -1; if (++n > 60000) return null; } } }
  for (let x = b.x; x <= b.x + b.w; x++) { let from = -1; for (let y = b.y; y <= b.y + b.h; y++) { const e = y < b.y + b.h && on(x, y) !== on(x - 1, y); if (e && from < 0) from = y; if (!e && from >= 0) { p.moveTo(x, from); p.lineTo(x, y); from = -1; if (++n > 60000) return null; } } }
  return p;
}

// Keeps what the camera wrote (date, place, lens) when a JPEG is made new, and turns JPEGs without loss.
const u8 = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
const isJpeg = (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8;
/** Position and length of the EXIF segment, marker included. */
function find(b: Uint8Array): [number, number] | null {
  if (!isJpeg(b)) return null;
  for (let p = 2; p + 4 < b.length && b[p] === 0xff;) { const m = b[p + 1]; if (m === 0xff) { p++; continue; } if (m === 0xda || m === 0xd9) return null; const len = (b[p + 2] << 8) | b[p + 3]; if (m === 0xe1 && String.fromCharCode(...b.subarray(p + 4, p + 8)) === 'Exif') return [p, len + 2]; p += 2 + len; }
  return null;
}
class Tiff {
  v: DataView; le: boolean; ok: boolean;
  constructor(public b: Uint8Array) { this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); this.le = b[0] === 0x49; this.ok = b.length > 14 && (this.le || b[0] === 0x4d); }
  u16(o: number) { return o + 2 <= this.b.length ? this.v.getUint16(o, this.le) : 0; } u32(o: number) { return o + 4 <= this.b.length ? this.v.getUint32(o, this.le) : 0; }
  set16(o: number, x: number) { this.v.setUint16(o, x, this.le); } set32(o: number, x: number) { this.v.setUint32(o, x, this.le); }
  entries(at: number) { const out: { at: number; tag: number; type: number; count: number; pos: number; size: number }[] = []; if (!at || at + 2 > this.b.length) return out; const n = Math.min(this.u16(at), 400); for (let i = 0; i < n; i++) { const e = at + 2 + i * 12; if (e + 12 > this.b.length) break; const type = this.u16(e + 2); const count = this.u32(e + 4); const size = ({ 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 } as any)[type] * count || 0; out.push({ at: e, tag: this.u16(e), type, count, size, pos: size <= 4 ? e + 8 : this.u32(e + 8) }); } return out; }
  zero(o: number, n: number) { if (o > 0 && n > 0) this.b.fill(0, o, Math.min(this.b.length, o + n)); }
}
export type Strip = 'none' | 'place' | 'all';
function clean(seg: Uint8Array, o: { orientation?: number; place?: boolean }): Uint8Array {
  const s = seg.slice(); const t = new Tiff(s.subarray(10)); if (!t.ok) return s; const first = t.u32(4); const list = t.entries(first);
  if (o.orientation) { const e = list.find((x) => x.tag === 0x112); if (e) { t.set16(e.at + 2, 3); t.set32(e.at + 4, 1); t.set32(e.at + 8, 0); t.set16(e.at + 8, o.orientation); } }
  // The little preview inside the file would still show the old picture: take it out completely.
  const next = first + 2 + t.u16(first) * 12; const second = t.u32(next); if (second) { const l = t.entries(second); const at = l.find((x) => x.tag === 0x201); const len = l.find((x) => x.tag === 0x202); if (at && len) t.zero(t.u32(at.at + 8), t.u32(len.at + 8)); t.set32(next, 0); }
  if (!o.place) { const g = list.find((x) => x.tag === 0x8825); if (g) { const at = t.u32(g.at + 8); for (const e of t.entries(at)) { if (e.size > 4) t.zero(e.pos, e.size); t.zero(e.at, 12); } if (at && at + 2 <= t.b.length) t.set16(at, 0); } }
  return s;
}
const minimal = (orientation: number) => new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0]);
const join = (b: Uint8Array, seg: Uint8Array | null, cut: [number, number] | null): Blob => new Blob([b.subarray(0, 2), ...(seg ? [seg] : []), ...(cut ? [b.subarray(2, cut[0]), b.subarray(cut[0] + cut[1])] : [b.subarray(2)])] as BlobPart[], { type: 'image/jpeg' });
/** Puts the camera details of `from` into the new JPEG `to`. The pixels of `to` are already upright. */
export async function keepDetails(from: Blob, to: Blob, strip: Strip = 'none'): Promise<Blob> {
  if (strip === 'all' || to.type !== 'image/jpeg') return to; const a = await u8(from); const at = find(a); if (!at) return to; const b = await u8(to);
  try { return join(b, clean(a.slice(at[0], at[0] + at[1]), { orientation: 1, place: strip !== 'place' }), find(b)); } catch { return to; }
}
/** Takes details out of a JPEG without touching the picture. */
export async function withoutDetails(blob: Blob, strip: Strip): Promise<Blob> {
  const b = await u8(blob); const at = find(b); if (!at || strip === 'none') return blob; const seg = b.slice(at[0], at[0] + at[1]); const t = new Tiff(seg.subarray(10)); const o = t.ok ? t.entries(t.u32(4)).find((x) => x.tag === 0x112) : null; const turn = o ? t.u16(o.at + 8) : 1;
  return join(b, strip === 'place' ? clean(seg, { place: false }) : turn > 1 ? minimal(turn) : null, at);
}
const CW: Record<number, number> = { 1: 6, 6: 3, 3: 8, 8: 1, 2: 7, 7: 4, 4: 5, 5: 2 };
/** Turns a JPEG by a quarter by changing one number in its header. Null when it is not a JPEG. */
export async function turnJpeg(blob: Blob, clockwise: boolean): Promise<Blob | null> {
  const b = await u8(blob); if (!isJpeg(b)) return null; const at = find(b); let now = 1; let has = false; if (at) { const t = new Tiff(b.slice(at[0], at[0] + at[1]).subarray(10)); const e = t.ok ? t.entries(t.u32(4)).find((x) => x.tag === 0x112) : null; if (e) { has = true; now = t.u16(e.at + 8) || 1; } }
  let to = CW[now] || 6; if (!clockwise) to = CW[CW[to]]; if (at && !has) return null; // details without a direction: the caller draws it new and keeps them
  return join(b, at ? clean(b.slice(at[0], at[0] + at[1]), { orientation: to, place: true }) : minimal(to), at);
}

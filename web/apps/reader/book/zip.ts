// Reading and writing zip files, as far as EPUB needs it.
export interface ZipEntry { name: string; method: number; packed: number; size: number; at: number; flags: number }
const LIMIT = 400e6;
const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

export class Zip {
  entries = new Map<string, ZipEntry>();
  private lower = new Map<string, string>();
  private constructor(private blob: Blob) {}
  static async open(blob: Blob): Promise<Zip> {
    const z = new Zip(blob); const from = Math.max(0, blob.size - 66000); const tail = new DataView(await blob.slice(from).arrayBuffer());
    let e = -1; for (let i = tail.byteLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('This file is damaged or is not an EPUB.');
    const size = tail.getUint32(e + 12, true); const at = tail.getUint32(e + 16, true); const dir = new DataView(await blob.slice(at, at + size).arrayBuffer());
    for (let p = 0; p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50;) {
      const flags = dir.getUint16(p + 8, true); const nl = dir.getUint16(p + 28, true); const xl = dir.getUint16(p + 30, true); const cl = dir.getUint16(p + 32, true);
      const name = new TextDecoder(flags & 0x800 ? 'utf-8' : 'utf-8').decode(new Uint8Array(dir.buffer, p + 46, nl));
      if (!name.endsWith('/')) { z.entries.set(name, { name, flags, method: dir.getUint16(p + 10, true), packed: dir.getUint32(p + 20, true), size: dir.getUint32(p + 24, true), at: dir.getUint32(p + 42, true) }); z.lower.set(name.toLowerCase(), name); }
      p += 46 + nl + xl + cl;
    }
    return z;
  }
  find(name: string): ZipEntry | null { return this.entries.get(name) ?? this.entries.get(this.lower.get(name.toLowerCase()) ?? '') ?? null; }
  async bytes(name: string): Promise<Uint8Array<ArrayBuffer>> {
    const e = this.find(name); if (!e) throw new Error(`“${name}” is missing in this book.`);
    if (e.size > LIMIT || e.packed > LIMIT) throw new Error('A part of this book is too large to open.'); if (e.flags & 1) throw new Error('This book is locked with a password.');
    const head = new DataView(await this.blob.slice(e.at, e.at + 30).arrayBuffer()); const from = e.at + 30 + head.getUint16(26, true) + head.getUint16(28, true); const raw = this.blob.slice(from, from + e.packed);
    if (e.method === 0) return new Uint8Array(await raw.arrayBuffer()); if (e.method !== 8) throw new Error('This book is packed in a way Reader does not know.');
    const reader = raw.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(); const parts: Uint8Array[] = []; let n = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.length; if (n > LIMIT) { reader.cancel(); throw new Error('A part of this book is too large to open.'); } parts.push(value); }
    const out = new Uint8Array(n); let o = 0; for (const x of parts) { out.set(x, o); o += x.length; } return out;
  }
  async text(name: string) {
    const b = await this.bytes(name); if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b); if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
    const said = /encoding=["']([\w-]+)["']/.exec(new TextDecoder('latin1').decode(b.subarray(0, 200)))?.[1]; try { return new TextDecoder(said || 'utf-8').decode(b); } catch { return new TextDecoder().decode(b); }
  }
}

/** A zip without compression: small books, no surprises. The first entry stays first (EPUB wants `mimetype` there). */
export function makeZip(files: { name: string; data: string | Uint8Array }[]): Blob {
  const enc = new TextEncoder(); const parts: BlobPart[] = []; const dir: Uint8Array[] = []; let at = 0; const d = new Date(); const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1); const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const f of files) {
    const name = enc.encode(f.name); const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data; const crc = crc32(data);
    const common = (v: DataView, o: number) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 4, 0, true); v.setUint16(o + 6, time, true); v.setUint16(o + 8, date, true); v.setUint32(o + 10, crc, true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, data.length, true); v.setUint16(o + 22, name.length, true); };
    const h = new Uint8Array(30 + name.length); const hv = new DataView(h.buffer); hv.setUint32(0, 0x04034b50, true); common(hv, 4); h.set(name, 30);
    const c = new Uint8Array(46 + name.length); const cv = new DataView(c.buffer); cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); common(cv, 6); cv.setUint32(42, at, true); c.set(name, 46);
    parts.push(h, data as BlobPart); dir.push(c); at += h.length + data.length;
  }
  const size = dir.reduce((s, x) => s + x.length, 0); const e = new Uint8Array(22); const ev = new DataView(e.buffer); ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, size, true); ev.setUint32(16, at, true);
  return new Blob([...parts, ...(dir as BlobPart[]), e], { type: 'application/epub+zip' });
}

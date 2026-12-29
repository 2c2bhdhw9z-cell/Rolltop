// Reads size, date, place and camera out of a picture file: only its headers, never the whole picture.
import { closeSync, openSync, readSync, statSync } from 'node:fs';

const DATE = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/;
const day = (s) => { const m = DATE.exec(s || ''); return m && m[1] > '1800' && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31 && +m[4] < 24 && +m[5] < 60 && +m[6] < 62 ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}` : null; };
const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

/** The interesting part of an EXIF block (a small TIFF file). */
export function readExif(t) {
  const out = {}; if (!t || t.length < 14) return out;
  const le = t.toString('latin1', 0, 2) === 'II'; if (!le && t.toString('latin1', 0, 2) !== 'MM') return out;
  const u16 = (o) => (o + 2 <= t.length ? (le ? t.readUInt16LE(o) : t.readUInt16BE(o)) : 0); const u32 = (o) => (o + 4 <= t.length ? (le ? t.readUInt32LE(o) : t.readUInt32BE(o)) : 0); const i32 = (o) => (o + 4 <= t.length ? (le ? t.readInt32LE(o) : t.readInt32BE(o)) : 0);
  const ifd = (at) => {
    const tags = new Map(); if (!at || at + 2 > t.length) return tags;
    const n = Math.min(u16(at), 400);
    for (let i = 0; i < n; i++) {
      const e = at + 2 + i * 12; if (e + 12 > t.length) break;
      const type = u16(e + 2); const count = u32(e + 4); const size = SIZE[type]; if (!size || count > 65000) continue;
      const pos = size * count <= 4 ? e + 8 : u32(e + 8); if (pos + size * count > t.length) continue;
      if (type === 2) { tags.set(u16(e), t.toString('utf8', pos, pos + count).replace(/\0.*$/s, '').trim()); continue; }
      const v = []; for (let k = 0; k < Math.min(count, 16); k++) { const p = pos + k * size; v.push(type === 3 ? u16(p) : type === 4 ? u32(p) : type === 9 ? i32(p) : type === 5 ? (u32(p + 4) ? u32(p) / u32(p + 4) : NaN) : type === 10 ? (i32(p + 4) ? i32(p) / i32(p + 4) : NaN) : t[p]); }
      tags.set(u16(e), v);
    }
    return tags;
  };
  const one = (m, k) => { const v = m.get(k)?.[0]; return Number.isFinite(v) ? v : undefined; }; const text = (m, k) => { const v = m.get(k); return typeof v === 'string' && v ? v.replace(/[\u0000-\u001f]/g, ' ').slice(0, 200) : undefined; };
  const a = ifd(u32(4)); const x = ifd(one(a, 0x8769)); const g = ifd(one(a, 0x8825));
  const make = text(a, 0x10f); const model = text(a, 0x110);
  out.orientation = one(a, 0x112); out.camera = model ? (make && !model.toLowerCase().startsWith(make.toLowerCase().split(' ')[0]) ? `${make} ${model}` : model) : make;
  out.lens = text(x, 0xa434); out.software = text(a, 0x131); out.artist = text(a, 0x13b); out.copyright = text(a, 0x8298); const about = text(a, 0x10e); if (about && !/^(OLYMPUS|SONY DSC|DCIM|MINOLTA)/.test(about)) out.about = about;
  out.taken = day(text(x, 0x9003)) || day(text(x, 0x9004)) || day(text(a, 0x132)) || undefined;
  out.exposure = one(x, 0x829a); out.aperture = one(x, 0x829d); out.iso = one(x, 0x8827); out.bias = one(x, 0x9204); out.focal = one(x, 0x920a); out.focal35 = one(x, 0xa405); const flash = one(x, 0x9209); if (flash !== undefined) out.flash = !!(flash & 1);
  const deg = (k, ref) => { const v = g.get(k); if (!Array.isArray(v) || !Number.isFinite(v[0])) return undefined; const d = v[0] + (v[1] || 0) / 60 + (v[2] || 0) / 3600; return /^[SW]/i.test(text(g, ref) || '') ? -d : d; };
  const lat = deg(2, 1); const lon = deg(4, 3); if (lat !== undefined && lon !== undefined && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon)) { out.lat = +lat.toFixed(6); out.lon = +lon.toFixed(6); const alt = one(g, 6); if (alt !== undefined) out.alt = Math.round(g.get(5)?.[0] === 1 ? -alt : alt); }
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}

/** { w, h, taken, lat, lon, camera, ... } of a picture file. Fields that are not there are left out. */
export function photoInfo(path, mime) {
  let fd; try { fd = openSync(path, 'r'); } catch { return {}; }
  try {
    const size = statSync(path).size; const at = (pos, len) => { const b = Buffer.alloc(Math.max(0, Math.min(len, size - pos))); const n = b.length ? readSync(fd, b, 0, b.length, pos) : 0; return b.subarray(0, n); };
    const head = at(0, 64); const out = { w: 0, h: 0 }; let exif = null; const tag = (b, o, n = 4) => b.toString('latin1', o, o + n);
    if (head[0] === 0xff && head[1] === 0xd8) {
      for (let p = 2, i = 0; p + 4 < size && i < 400; i++) {
        const h = at(p, 10); if (h[0] !== 0xff) break; const m = h[1]; if (m === 0xff) { p++; continue; } if (m === 0xd9 || m === 0xda) break; if (m === 1 || (m >= 0xd0 && m <= 0xd8)) { p += 2; continue; }
        const len = h.readUInt16BE(2);
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) { out.h = h.readUInt16BE(5); out.w = h.readUInt16BE(7); if (exif) break; }
        else if (m === 0xe1 && !exif) { const s = at(p + 4, len - 2); if (tag(s, 0, 4) === 'Exif') exif = s.subarray(6); }
        p += 2 + len;
      }
    } else if (tag(head, 1, 3) === 'PNG') {
      out.w = head.readUInt32BE(16); out.h = head.readUInt32BE(20);
      for (let p = 8, i = 0; p + 8 < size && i < 3000; i++) { const h = at(p, 8); if (h.length < 8) break; const len = h.readUInt32BE(0); const t = tag(h, 4); if (t === 'eXIf' && len < 1e6) { exif = at(p + 8, len); break; } if (t === 'IEND') break; p += 12 + len; }
    } else if (tag(head, 0, 3) === 'GIF') { out.w = head.readUInt16LE(6); out.h = head.readUInt16LE(8); }
    else if (tag(head, 0) === 'RIFF' && tag(head, 8) === 'WEBP') {
      for (let p = 12, i = 0; p + 8 < size && i < 200; i++) {
        const h = at(p, 30); if (h.length < 8) break; const t = tag(h, 0); const len = h.readUInt32LE(4);
        if (t === 'VP8X' && h.length >= 18) { out.w = 1 + h.readUIntLE(12, 3); out.h = 1 + h.readUIntLE(15, 3); }
        else if (t === 'VP8 ' && !out.w && h.length >= 18) { out.w = h.readUInt16LE(14) & 0x3fff; out.h = h.readUInt16LE(16) & 0x3fff; }
        else if (t === 'VP8L' && !out.w && h.length >= 13) { const b = h.readUInt32LE(9); out.w = 1 + (b & 0x3fff); out.h = 1 + ((b >>> 14) & 0x3fff); }
        else if (t === 'EXIF' && len < 1e6) { exif = at(p + 8, len); if (tag(exif, 0) === 'Exif') exif = exif.subarray(6); }
        p += 8 + len + (len & 1);
      }
    } else if (tag(head, 0, 2) === 'BM') { out.w = Math.abs(head.readInt32LE(18)); out.h = Math.abs(head.readInt32LE(22)); }
    else if (tag(head, 4) === 'ftyp') { const b = at(0, 65536); for (let i = b.indexOf('ispe'); i > 0 && i + 16 <= b.length; i = b.indexOf('ispe', i + 4)) { const w = b.readUInt32BE(i + 8); const h = b.readUInt32BE(i + 12); if (w * h > out.w * out.h) { out.w = w; out.h = h; } } }
    else if (/svg/.test(mime || '')) {
      const s = /<svg[^>]*>/i.exec(at(0, 32768).toString('utf8'))?.[0] || ''; const num = (k) => Number(new RegExp(`\\s${k}\\s*=\\s*["']\\s*([\\d.]+)(?:px)?\\s*["']`, 'i').exec(s)?.[1]) || 0; const vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s);
      out.w = Math.round(num('width') || Number(vb?.[1]) || 0); out.h = Math.round(num('height') || Number(vb?.[2]) || 0); if (vb && !num('width')) { out.w = Math.round(+vb[1]); out.h = Math.round(+vb[2]); }
    }
    if (exif) { Object.assign(out, readExif(exif)); if (out.orientation >= 5 && out.orientation <= 8) [out.w, out.h] = [out.h, out.w]; }
    if (!(out.w > 0 && out.h > 0)) { delete out.w; delete out.h; }
    return out;
  } catch { return {}; } finally { closeSync(fd); }
}

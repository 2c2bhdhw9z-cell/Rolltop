// Zip: take files out of the desk as one archive, and unpack an archive into a new folder.
import { closeSync, openSync, readSync, createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { deflateRaw, createInflateRaw, crc32 } from 'node:zlib';
import { promisify } from 'node:util';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { tx } from '../db.js';
import { fail, notFound } from '../http.js';
import * as F from '../files.js';

const deflate = promisify(deflateRaw);
const MB = 1024 * 1024; const MAX_ENTRIES = 2000; const MAX_BYTES = 500 * MB; const MAX_OUT = 3.5 * 1024 * MB;
const PACKED = /^(image\/(?!svg|bmp)|audio\/(?!wav)|video\/)|zip|openxmlformats|pdf/;

// ---- writing
const dos = (ms) => { const d = new Date(ms); const y = Math.max(1980, d.getFullYear()); return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() }; };
/** The fields that the local and the central header share, with UTF-8 names and the exact time as an extra field. */
function fields(e) { const b = Buffer.alloc(26); const { time, date } = dos(e.at); b.writeUInt16LE(20, 0); b.writeUInt16LE(0x0800, 2); b.writeUInt16LE(e.method, 4); b.writeUInt16LE(time, 6); b.writeUInt16LE(date, 8); b.writeUInt32LE(e.crc, 10); b.writeUInt32LE(e.packed, 14); b.writeUInt32LE(e.size, 18); b.writeUInt16LE(e.nameBytes.length, 22); b.writeUInt16LE(9, 24); return b; }
const stamp = (at) => { const b = Buffer.alloc(9); b.writeUInt16LE(0x5455, 0); b.writeUInt16LE(5, 2); b[4] = 1; b.writeInt32LE(Math.min(2147483647, Math.floor(at / 1000)), 5); return b; };
export function crcOfFile(path) { return new Promise((ok, bad) => { let c = 0; createReadStream(path).on('data', (d) => { c = crc32(d, c); }).on('error', bad).on('end', () => ok(c)); }); }
/** entries: [{ name, at, size, blob? | data?, mime? }], a name ending in / is a folder. `data` is a Buffer. */
export async function* zipStream(entries) {
  let offset = 0; const central = [];
  for (const it of entries) {
    const e = { ...it, nameBytes: Buffer.from(it.name, 'utf8'), method: 0, crc: 0, packed: 0, size: 0, offset }; let data = null; let path = null;
    if (it.data) { data = it.data; e.size = data.length; e.crc = crc32(data); if (data.length > 64) { const z = await deflate(data); if (z.length < data.length) { data = z; e.method = 8; } } e.packed = data.length; }
    if (it.blob) {
      path = F.blobFile(it.blob); e.size = it.size;
      if (it.size <= 16 * MB) { const raw = await readFile(path); e.size = raw.length; e.crc = crc32(raw); data = raw; if (raw.length > 64 && !PACKED.test(it.mime || '')) { const z = await deflate(raw); if (z.length < raw.length) { data = z; e.method = 8; } } e.packed = data.length; }
      else { e.crc = await crcOfFile(path); e.packed = it.size; }
    }
    const sig = Buffer.from([0x50, 0x4b, 3, 4]); const head = Buffer.concat([sig, fields(e), e.nameBytes, stamp(e.at)]);
    yield head; if (data) { if (data.length) yield data; } else if (path) yield* createReadStream(path);
    offset += head.length + e.packed; central.push(e);
  }
  const start = offset;
  for (const e of central) {
    const tail = Buffer.alloc(14); // comment length, disk, attributes, offset of the local header
    if (e.name.endsWith('/')) tail.writeUInt32LE(((0o40755 << 16) | 0x10) >>> 0, 6); else tail.writeUInt32LE((0o100644 << 16) >>> 0, 6);
    tail.writeUInt32LE(e.offset, 10);
    const b = Buffer.concat([Buffer.from([0x50, 0x4b, 1, 2, 0x14, 3]), fields(e), tail, e.nameBytes, stamp(e.at)]); offset += b.length; yield b;
  }
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length, 8); end.writeUInt16LE(central.length, 10); end.writeUInt32LE(offset - start, 12); end.writeUInt32LE(start, 16); yield end;
}
function collect(userId, ids) {
  const entries = []; const used = new Set(); let total = 0;
  const free = (name) => { let n = name; for (let i = 2; used.has(n.toLowerCase()); i++) n = name.replace(/(\.[^.]*)?$/, (ext) => ` ${i}${ext}`); used.add(n.toLowerCase()); return n; };
  const walk = (n, name) => {
    if (entries.length >= 60000) fail(413, 'too_large', 'That is too much for one zip file.');
    if (n.kind === 'folder') { entries.push({ name: `${name}/`, at: n.modified_at }); for (const k of F.children(userId, n.id)) walk(k, `${name}/${k.name}`); return; }
    total += n.size; if (total > MAX_OUT) fail(413, 'too_large', 'That is too much for one zip file (3.5 GB at most).');
    entries.push({ name, at: n.modified_at, size: n.size, blob: n.blob, mime: n.mime });
  };
  for (const id of new Set(ids)) { const n = F.need(userId, id); if (n.trashed_at) notFound('That item'); if (!n.parent_id) for (const k of F.children(userId, n.id)) walk(k, free(k.name)); else walk(n, free(n.name)); }
  return entries;
}

// ---- reading
const CP437 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';
const nameText = (b) => { try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return [...b].map((c) => (c < 128 ? String.fromCharCode(c) : CP437[c - 128])).join(''); } };
const broken = () => fail(400, 'bad_zip', 'This zip file is damaged or not a zip file.');
export function readDirectory(fd, size) {
  const read = (pos, len) => { if (pos < 0 || len < 0 || pos + len > size) broken(); const b = Buffer.alloc(len); let n = 0; while (n < len) { const k = readSync(fd, b, n, len - n, pos + n); if (!k) broken(); n += k; } return b; };
  if (size < 22) broken();
  const tailLen = Math.min(size, 65557); const tail = read(size - tailLen, tailLen); let i = tail.length - 22;
  while (i >= 0 && !(tail.readUInt32LE(i) === 0x06054b50 && i + 22 + tail.readUInt16LE(i + 20) <= tail.length)) i--; if (i < 0) broken();
  let count = tail.readUInt16LE(i + 10); let len = tail.readUInt32LE(i + 12); let start = tail.readUInt32LE(i + 16);
  if ((count === 0xffff || len === 0xffffffff || start === 0xffffffff) && i >= 20 && tail.readUInt32LE(i - 20) === 0x07064b50) { const z = read(Number(tail.readBigUInt64LE(i - 12)), 56); if (z.readUInt32LE(0) !== 0x06064b50) broken(); count = Number(z.readBigUInt64LE(32)); len = Number(z.readBigUInt64LE(40)); start = Number(z.readBigUInt64LE(48)); }
  if (count > MAX_ENTRIES) fail(413, 'too_large', `This zip file holds more than ${MAX_ENTRIES} things. Unpack it on your computer instead.`);
  if (len > 64 * MB) broken();
  const dir = read(start, len); const out = []; let p = 0; let total = 0;
  for (let k = 0; k < count; k++) {
    if (p + 46 > dir.length || dir.readUInt32LE(p) !== 0x02014b50) broken();
    const e = { flags: dir.readUInt16LE(p + 8), method: dir.readUInt16LE(p + 10), crc: dir.readUInt32LE(p + 16), packed: dir.readUInt32LE(p + 20), size: dir.readUInt32LE(p + 24), attr: dir.readUInt32LE(p + 38), offset: dir.readUInt32LE(p + 42) };
    const nl = dir.readUInt16LE(p + 28); const xl = dir.readUInt16LE(p + 30); const cl = dir.readUInt16LE(p + 32); if (p + 46 + nl + xl + cl > dir.length) broken();
    e.name = nameText(dir.subarray(p + 46, p + 46 + nl));
    const x = dir.subarray(p + 46 + nl, p + 46 + nl + xl); let j = 0;
    while (j + 4 <= x.length) { const id = x.readUInt16LE(j); const l = x.readUInt16LE(j + 2); if (id === 1) { let o = j + 4; const big = () => { if (o + 8 > x.length) broken(); const v = Number(x.readBigUInt64LE(o)); o += 8; return v; }; if (e.size === 0xffffffff) e.size = big(); if (e.packed === 0xffffffff) e.packed = big(); if (e.offset === 0xffffffff) e.offset = big(); } j += 4 + l; }
    p += 46 + nl + xl + cl; total += e.size; out.push(e);
  }
  if (total > MAX_BYTES) fail(413, 'too_large', 'What is in this zip file is larger than 500 MB.');
  return { entries: out, read };
}
/** Where an entry goes, as clean folder and file names, or null when it must not be unpacked. */
function place(e) {
  if (((e.attr >>> 16) & 0o170000) === 0o120000) return null; // a link to somewhere else
  const parts = e.name.replace(/\\/g, '/').split('/').filter((s) => s && s !== '.'); if (!parts.length || parts.includes('..') || parts.length > 60) return null;
  if (parts[0] === '__MACOSX' || /^(\.DS_Store|Thumbs\.db)$/.test(parts.at(-1))) return undefined;
  if (/^[A-Za-z]:$/.test(parts[0])) parts.shift();
  try { return parts.length ? parts.map(F.cleanName) : null; } catch { return null; }
}
export async function unzip(userId, id, from) {
  const src = F.need(userId, id, 'file'); if (src.trashed_at) fail(400, 'in_trash', 'That file is in the Trash.');
  const path = F.blobFile(src.blob); const got = []; let skipped = 0; let left = MAX_BYTES; let fd; try { fd = openSync(path, 'r'); } catch { notFound('The content'); }
  try {
    const { entries, read } = readDirectory(fd, src.size);
    for (const e of entries) {
      const parts = place(e); if (!parts) { if (parts === null) skipped++; continue; }
      if (/[\\/]$/.test(e.name)) { got.push({ parts, folder: true }); continue; }
      if (e.flags & 1) fail(400, 'encrypted', 'This zip file has a password. It cannot be unpacked here.');
      if (e.method !== 0 && e.method !== 8) fail(400, 'bad_zip', 'This zip file uses a packing method that is not known here.');
      const h = read(e.offset, 30); if (h.readUInt32LE(0) !== 0x04034b50) broken();
      const at = e.offset + 30 + h.readUInt16LE(26) + h.readUInt16LE(28); if (at + e.packed > src.size) broken();
      let crc = 0; let size = 0; const limit = Math.min(left, e.size); // never trust what the zip says about itself: count what really comes out
      const check = new Transform({ transform(c, _, cb) { size += c.length; if (size > limit) { cb(Object.assign(new Error('bomb'), { bomb: true })); return; } crc = crc32(c, crc); cb(null, c); } });
      const raw = e.packed ? createReadStream(path, { start: at, end: at + e.packed - 1 }) : Readable.from([]);
      const steps = e.method === 8 ? [raw, createInflateRaw(), check] : [raw, check];
      const run = pipeline(...steps).catch((err) => { check.destroy(err); throw err; }); let blob;
      try { [blob] = await Promise.all([F.saveStream(check), run]); } catch { broken(); }
      if (size !== e.size || crc !== e.crc) broken();
      left -= size; got.push({ parts, blob });
    }
  } finally { closeSync(fd); }
  if (!got.length) fail(400, 'empty', 'There is nothing to unpack in this zip file.');
  return tx(() => {
    const now = F.need(userId, id, 'file'); if (now.trashed_at) fail(400, 'in_trash', 'That file is in the Trash.'); // it may have moved while we were unpacking
    const name = now.name.replace(/\.zip$/i, '') || 'Unpacked';
    // An archive with a single folder of the same name inside does not get a folder in a folder.
    const one = got.every((g) => g.parts[0] === got[0].parts[0] && (g.parts.length > 1 || g.folder)) && got[0].parts[0].toLowerCase() === name.toLowerCase();
    const top = F.mkdir(userId, now.parent_id, F.freeName(userId, now.parent_id, name), from, true); const dirs = new Map([['', top.id]]); let files = 0;
    const dir = (parts) => { const key = parts.join('/').toLowerCase(); if (dirs.has(key)) return dirs.get(key); const p = dir(parts.slice(0, -1)); const d = F.mkdir(userId, p, F.freeName(userId, p, parts.at(-1)), from, true); dirs.set(key, d.id); return d.id; };
    for (const g of got) { const parts = one ? g.parts.slice(1) : g.parts; if (!parts.length) continue; if (g.folder) dir(parts); else { F.create(userId, dir(parts.slice(0, -1)), parts.at(-1), g.blob, { quiet: true }); files++; } }
    F.changed(userId, 'created', F.row(userId, top.id), from); return { node: F.view(F.row(userId, top.id)), files, skipped };
  });
}

export default function zip(app) {
  app.get('/api/files/zip', async (ctx) => {
    const ids = (ctx.query.get('ids') || '').split(',').filter(Boolean); if (!ids.length) fail(400, 'invalid', 'Choose something first.');
    const entries = collect(ctx.user.id, ids); const only = ids.length === 1 ? F.row(ctx.user.id, ids[0]) : null; const name = `${only?.parent_id ? only.name : 'Rolltop files'}.zip`;
    ctx.res.writeHead(200, { 'Content-Type': 'application/zip', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}` });
    if (ctx.req.method === 'HEAD') { ctx.res.end(); return; }
    try { await pipeline(Readable.from(zipStream(entries), { objectMode: false, highWaterMark: 256 * 1024 }), ctx.res); } catch (e) { if (e?.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error('zip', e); ctx.res.destroy(); }
  });
  app.post('/api/files/item/:id/unzip', (ctx) => unzip(ctx.user.id, ctx.params.id, ctx.client));
}

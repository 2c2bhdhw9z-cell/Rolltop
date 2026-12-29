// The cabinet: saving, conflicts, versions, trash, names, ranges, zip.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, crc32 } from 'node:zlib';
import { request } from 'node:http';
import { startServer, until } from './helper.mjs';
let s, ana;
before(async () => { s = await startServer(); ana = await s.user('ana'); });
after(() => s.stop());
const list = async (ref = 'root') => (await ana.get(`files/list?in=${encodeURIComponent(ref)}`)).body.items.map((n) => n.name);
const text = async (id) => (await ana.get(`files/item/${id}/content`)).buf.toString();

test('conflict: an old rev gives 409 and the newer text stays', async () => {
  const f = await ana.file('a.md', 'one'); const w = await ana.write(f.id, 'two', `rev=${f.rev}`); assert.equal(w.body.node.rev, 2);
  const bad = await ana.write(f.id, 'three', `rev=${f.rev}`); assert.equal(bad.status, 409); assert.equal(bad.body.error, 'conflict'); assert.equal(bad.body.node.rev, 2); assert.equal(await text(f.id), 'two');
  assert.equal((await ana.write(f.id, 'three', 'rev=2')).status, 200);
  const both = await Promise.all([ana.write(f.id, 'x1', 'rev=3'), ana.write(f.id, 'x2', 'rev=3')]); assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
});
test('versions: earlier copies can be read and brought back', async () => {
  const f = await ana.file('v.md', 'a long first text'); await ana.write(f.id, 'short'); await ana.write(f.id, 'short and more', 'keep');
  const v = (await ana.get(`files/item/${f.id}/versions`)).body; assert.deepEqual(v.versions.map((x) => x.rev), [2, 1]); assert.equal((await ana.get(`files/item/${f.id}/versions/1`)).buf.toString(), 'a long first text');
  const r = (await ana.post(`files/item/${f.id}/versions/1/restore`)).body.node; assert.equal(r.rev, 4); assert.equal(await text(f.id), 'a long first text'); assert.equal((await ana.get(`files/item/${f.id}/versions/3`)).buf.toString(), 'short and more'); assert.equal((await ana.get(`files/item/${f.id}/versions/99`)).status, 404);
});
test('trash and restore with a name clash, inside folders, and emptying', async () => {
  const f = await ana.file('t.txt', 'old'); await ana.post(`files/item/${f.id}/trash`); const g = await ana.file('t.txt', 'new'); const r = await ana.post(`files/item/${f.id}/restore`); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.node.name, 't 2.txt'); assert.equal(await text(f.id), 'old'); assert.equal(await text(g.id), 'new');
  const d = (await ana.post('files/folder', { parentId: 'root', name: 'Box' })).body.node; const x = await ana.file('x.txt', 'x', d.id); const y = await ana.file('y.txt', 'y', d.id);
  await ana.post(`files/item/${x.id}/trash`); await ana.post(`files/item/${d.id}/trash`); assert.deepEqual((await ana.get('files/trash')).body.items.map((n) => n.name).sort(), ['Box', 'x.txt']); assert.equal((await ana.write(y.id, 'no')).status, 400);
  await ana.del(`files/item/${d.id}`); assert.deepEqual((await ana.get('files/trash')).body.items.map((n) => n.name), ['x.txt'], 'a file thrown away on its own stays'); await ana.post(`files/item/${x.id}/restore`); assert.deepEqual(await list('/Box'), ['x.txt']);
  await ana.post(`files/item/${x.id}/trash`); const box = (await ana.get('files/path?path=/Box')).body.node; await ana.del(`files/item/${box.id}`); await ana.file('Box', 'a file now'); assert.equal((await ana.post(`files/item/${x.id}/restore`)).body.node.path, '/x.txt', 'the folder cannot be made again: the cabinet itself');
  const e = (await ana.post('files/folder', { parentId: 'root', name: 'E' })).body.node; const inner = await ana.file('i.txt', 'i', e.id); await ana.post(`files/item/${inner.id}/trash`); await ana.post(`files/item/${e.id}/trash`); assert.equal((await ana.post(`files/item/${inner.id}/copy`)).status, 400);
  assert.equal((await ana.del('files/trash')).status, 200); assert.equal((await ana.get('files/trash')).body.items.length, 0);
});
test('names: path tricks, clashes, loops', async () => {
  for (const n of ['..', '.', '', '   ', 'a/b', '../../etc/passwd', '\u0000', 'x'.repeat(300)]) assert.equal((await ana.call('POST', `files/create?in=root&name=${encodeURIComponent(n)}`, 'x', { raw: true })).status, 400, JSON.stringify(n));
  assert.equal((await ana.post('files/ensure', { path: '/ok/../../x' })).status, 400); assert.equal((await ana.get('files/item/..%2F..%2Frolltop.db/content')).status, 404);
  const a = (await ana.post('files/folder', { parentId: 'root', name: 'A' })).body.node; assert.equal((await ana.post('files/folder', { parentId: 'root', name: 'a' })).status, 409); const b = (await ana.post('files/folder', { parentId: a.id, name: 'B' })).body.node; assert.equal((await ana.patch(`files/item/${a.id}`, { parentId: b.id })).status, 400); assert.equal((await ana.patch(`files/item/${a.id}`, { parentId: { x: 1 } })).status, 400);
  const odd = await ana.file('ünï “x” ;\r\n.txt', 'x'); assert.equal((await ana.get(`files/item/${odd.id}/content?download`)).status, 200);
  const raw = (path) => new Promise((ok, bad) => { const r = request({ host: '127.0.0.1', port: s.port, path }, (res) => { let t = ''; res.on('data', (d) => { t += d; }).on('end', () => ok({ status: res.statusCode, t })); }); r.on('error', bad); r.end(); });
  for (const p of ['/../server/main.js', '/..%2f..%2fetc%2fpasswd', '/%2e%2e/%2e%2e/etc/passwd', '//', '/%ff', '/api/%ff']) { const r = await raw(p); assert.ok(!/root:|createServer/.test(r.t), p); assert.ok(r.status >= 200 && r.status < 500, p); } assert.ok(s.alive);
});
test('range requests, HEAD, etag, and nothing that is uploaded can run', async () => {
  const f = await ana.file('film.bin', '0123456789'); const get = (range, method = 'GET') => ana.call(method, `files/item/${f.id}/content`, undefined, { headers: { range } });
  let r = await get('bytes=2-4'); assert.equal(r.status, 206); assert.equal(r.buf.toString(), '234'); assert.equal(r.headers.get('content-range'), 'bytes 2-4/10'); assert.equal((await get('bytes=7-')).buf.toString(), '789'); assert.equal((await get('bytes=-3')).buf.toString(), '789'); assert.equal((await get('bytes=5-99')).buf.toString(), '56789'); assert.equal((await get('bytes=10-')).status, 416); assert.equal((await get('bytes=0-1', 'HEAD')).buf.length, 0);
  r = await ana.get(`files/item/${f.id}/content`); assert.equal((await ana.get(`files/item/${f.id}/content`, { headers: { 'if-none-match': r.headers.get('etag') } })).status, 304);
  const h = await ana.file('page.html', '<script>1</script>'); r = await ana.get(`files/item/${h.id}/content`); assert.match(r.headers.get('content-security-policy'), /^sandbox; default-src 'none'/); assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
});
test('two changes to one record at the same moment both stay', async () => {
  await ana.post('records/tasks.items', { item: { id: 'r', a: 0, b: 0 } }); await Promise.all([ana.patch('records/tasks.items/r', { a: 1 }), ana.patch('records/tasks.items/r', { b: 1 }), ana.patch('records/tasks.items/r', { c: 1 })]);
  const r = (await ana.get('records/tasks.items')).body.items[0]; assert.deepEqual([r.a, r.b, r.c], [1, 1, 1]); assert.equal((await ana.call('PATCH', 'records/tasks.items/r', 'null', { raw: true })).status, 400);
});

// ---- zip
const makeZip = (files) => { // [{ name, data, size?, crc?, attr?, flags? }]
  const parts = []; const dir = []; let at = 0;
  for (const f of files) { const n = Buffer.from(f.name); const z = deflateRawSync(f.data || ''); const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(f.flags ?? 0x800, 6); h.writeUInt16LE(8, 8); h.writeUInt32LE(f.crc ?? crc32(f.data || ''), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(f.size ?? Buffer.byteLength(f.data || ''), 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); h.copy(c, 6, 4, 30); c.writeUInt32LE((f.attr ?? 0) >>> 0, 38); c.writeUInt32LE(at, 42); parts.push(h, n, z); at += 30 + n.length + z.length; dir.push(c, n); }
  const d = Buffer.concat(dir); const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([...parts, d, e]);
};
const unzip = async (buf, name = 'z.zip') => { const f = await ana.file(name, buf); return ana.post(`files/item/${f.id}/unzip`); };
test('zip and unzip give the same files back', async () => {
  const d = (await ana.post('files/folder', { parentId: 'root', name: 'Reise' })).body.node; const sub = (await ana.post('files/folder', { parentId: d.id, name: 'Fotos Köln' })).body.node; await ana.post('files/folder', { parentId: d.id, name: 'leer' });
  const big = Buffer.alloc(300000, 'abc '); await ana.file('größe.txt', big, sub.id); await ana.file('bild.png', Buffer.from([1, 2, 3, 4]), sub.id); await ana.file('nichts.txt', '', d.id); const z = await ana.get(`files/zip?ids=${d.id}`);
  assert.equal(z.status, 200); assert.equal(z.headers.get('content-type'), 'application/zip'); assert.match(z.headers.get('content-disposition'), /Reise\.zip/); assert.ok(z.buf.length < 5000);
  const page = await ana.live(); const r = await unzip(z.buf, 'Neu.zip'); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.files, 3); assert.equal(r.body.node.name, 'Neu'); assert.equal(page.of('files').filter((m) => m.verb === 'created').length, 2, 'the zip and one folder'); page.close();
  assert.deepEqual(await list('/Neu/Reise/Fotos Köln'), ['bild.png', 'größe.txt']); assert.deepEqual(await list('/Neu/Reise'), ['Fotos Köln', 'leer', 'nichts.txt']); const g = (await ana.get(`files/path?path=${encodeURIComponent('/Neu/Reise/Fotos Köln/größe.txt')}`)).body.node; assert.ok((await ana.get(`files/item/${g.id}/content`)).buf.equals(big));
  const same = await unzip(z.buf, 'Reise.zip'); assert.equal(same.body.node.name, 'Reise 2'); assert.deepEqual(await list('/Reise 2'), ['Fotos Köln', 'leer', 'nichts.txt'], 'no folder in a folder');
  assert.equal((await ana.get('files/zip?ids=nope')).status, 404); assert.equal((await ana.get('files/zip?ids=')).status, 400);
});
test('unzip refuses tricks and bombs', async () => {
  const before = (await list()).filter((n) => !n.endsWith('.zip')).length; const S = 0o120777 * 65536;
  const r = await unzip(makeZip([{ name: '../../evil.txt', data: 'x' }, { name: '/abs/ok.txt', data: 'ok' }, { name: 'a\\..\\..\\b.txt', data: 'x' }, { name: 'link', data: '/etc/passwd', attr: S }, { name: '__MACOSX/x', data: 'x' }, { name: 'A.txt', data: '1' }, { name: 'a.TXT', data: '2' }]), 'tricks.zip');
  assert.equal(r.body.skipped, 3); assert.equal(r.body.files, 3); assert.deepEqual(await list('/tricks'), ['abs', 'a 2.TXT', 'A.txt']); assert.equal((await list()).filter((n) => !n.endsWith('.zip')).length, before + 1);
  assert.equal((await unzip(makeZip([{ name: 'bomb', data: Buffer.alloc(5e6), size: 100 }]))).body.error, 'bad_zip'); assert.equal((await unzip(makeZip([{ name: 'big', data: 'x', size: 600 * 1024 * 1024 }]))).status, 413); assert.equal((await unzip(makeZip([{ name: 'bad', data: 'x', crc: 5 }]))).status, 400); assert.equal((await unzip(makeZip(Array.from({ length: 2001 }, (_, i) => ({ name: `${i}` }))))).status, 413); assert.equal((await unzip(makeZip([{ name: 'secret', data: 'x', flags: 1 }]))).body.error, 'encrypted');
  for (const b of ['', 'not a zip at all, really not', Buffer.concat([makeZip([{ name: 'a', data: 'x' }]).subarray(5)])]) assert.equal((await unzip(b)).status, 400); assert.ok(s.alive);
  await until(async () => (await list()).filter((n) => !n.endsWith('.zip')).length === before + 1, 1000, 'nothing half unpacked');
});

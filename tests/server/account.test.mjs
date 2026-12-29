// Export of everything, storage, deleting an account.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from './helper.mjs';
let s, ana, ben;
before(async () => { s = await startServer(); ana = await s.user('ana'); ben = await s.user('ben'); });
after(() => s.stop());
const unzip = (buf) => { const d = mkdtempSync(join(tmpdir(), 'rolltop-zip-')); const f = join(d, 'a.zip'); writeFileSync(f, buf); execFileSync('unzip', ['-q', '-o', f, '-d', join(d, 'out')]); return { dir: join(d, 'out'), read: (p) => execFileSync('cat', [join(d, 'out', p)]).toString(), has: (p) => existsSync(join(d, 'out', p)), done: () => rmSync(d, { recursive: true, force: true }) }; };
const blobOf = (text) => { const h = createHash('sha256').update(text).digest('hex'); return join(s.dir, 'blobs', h.slice(0, 2), h); };

test('export: files, trash, records, settings, but no secrets and nothing of others', async () => {
  const n = await ana.file('Plan ä.txt', 'first'); await ana.write(n.id, 'second, longer', 'keep'); const t = await ana.file('old.txt', 'binned'); await ana.post(`files/item/${t.id}/trash`);
  await ana.post('records/tasks.items', { item: { title: 'Water the fern' } }); await ana.patch('settings', { 'desk.accent': 'moss' }); await ana.post('carbon', { text: 'copied words' }); await ben.post('records/tasks.items', { item: { title: 'Secret of Ben' } });
  const r = await ana.get('account/export?copies=1'); assert.equal(r.status, 200); const z = unzip(r.buf);
  assert.equal(z.read('Cabinet/Plan ä.txt'), 'second, longer'); assert.equal(z.read('Trash/old.txt'), 'binned'); assert.equal(JSON.parse(z.read('Data/tasks.items.json'))[0].title, 'Water the fern');
  assert.equal(JSON.parse(z.read('Data/settings.json'))['desk.accent'], 'moss'); assert.equal(JSON.parse(z.read('Data/carbon.json'))[0].text, 'copied words'); assert.ok(z.has('Earlier copies/Plan ä.txt'));
assert.equal(spawnSync('grep', ['-rlE', 'Secret of Ben|s1\\$|"token"', z.dir], { encoding: 'utf8' }).stdout, ''); z.done();
});

test('storage counts what is there and old copies can be cleared', async () => {
  const r = (await ana.get('account/storage')).body; assert.equal(r.kinds.documents.files, 1); assert.equal(r.trash.files, 1); assert.equal(r.copies.files, 1); assert.equal(r.biggest[0].name, 'Plan ä.txt');
  assert.equal((await ana.post('account/copies/clear', { olderThanDays: 30 })).body.removed, 0); assert.equal((await ana.post('account/copies/clear', {})).status, 400);
  assert.equal((await ana.post('account/copies/clear', { olderThanDays: 0 })).body.removed, 1); assert.equal(existsSync(blobOf('first')), false); assert.equal(existsSync(blobOf('second, longer')), true);
});

test('delete: needs the password, ends every session, leaves nothing behind, others keep theirs', async () => {
  await ben.file('same.txt', 'second, longer'); await ana.file('only.txt', 'only Ana had this'); const page = await ana.live();
  assert.equal((await ana.post('account/delete', { password: 'nope' })).status, 401); assert.equal((await ana.get('me')).body.user.username, 'ana');
  assert.equal((await ana.post('account/delete', { password: 'secret1' })).status, 200); await page.wait('signed-out');
  assert.equal((await ana.get('me')).body.user, null); assert.equal((await s.client().post('auth/login', { username: 'ana', password: 'secret1' })).status, 401);
  assert.equal(existsSync(blobOf('only Ana had this')), false); assert.equal(existsSync(blobOf('second, longer')), true); assert.equal((await ben.get('users')).body.users.length, 1);
  const again = await s.user('ana'); assert.equal((await again.get('files/recent')).body.items.length, 0); assert.equal((await again.get('files/search?q=only')).body.items.length, 0);
});

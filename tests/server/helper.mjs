// Starts the real server as a child process with its own data folder and port, and gives small clients that keep their cookie.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
export async function until(fn, ms = 5000, what = 'something') { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`waited too long for ${what}`); await sleep(40); } }

export async function startServer({ env = {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'rolltop-test-')); const dist = mkdtempSync(join(tmpdir(), 'rolltop-dist-')); writeFileSync(join(dist, 'index.html'), '<!doctype html><title>Rolltop</title>');
  const port = await freePort(); const base = `http://127.0.0.1:${port}`; let child; let log = '';
  const run = async () => {
    child = spawn(process.execPath, ['server/main.js'], { cwd: new URL('../../', import.meta.url).pathname, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dir, DIST_DIR: dist, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (d) => { log += d; }); child.stderr.on('data', (d) => { log += d; });
    await until(async () => { if (child.exitCode !== null) throw new Error(`server ended: ${log}`); try { return (await fetch(`${base}/api/health`)).ok; } catch { return false; } }, 15000, `the server\n${log}`);
  };
  const end = (signal = 'SIGTERM') => new Promise((ok) => { if (!child || child.exitCode !== null || child.signalCode) return ok(); child.once('exit', ok); child.kill(signal); });
  await run();
  const s = {
    base, port, dir, get log() { return log; }, get alive() { return child.exitCode === null; }, end, start: run,
    async stop() { await end('SIGKILL'); rmSync(dir, { recursive: true, force: true }); rmSync(dist, { recursive: true, force: true }); },
    client: (cookie) => makeClient(s, cookie),
    async user(username, password = 'secret1') { const c = makeClient(s); const r = await c.post('auth/register', { username, password }); if (r.status !== 200) throw new Error(JSON.stringify(r.body)); c.id = r.body.user.id; c.name = username; return c; },
  };
  return s;
}
function makeClient(server, cookie = '') {
  const c = {
    cookie, server,
    async call(method, path, body, { headers = {}, raw = false } = {}) {
      const h = { ...(c.cookie ? { cookie: c.cookie } : {}), ...headers }; let payload; if (body !== undefined) { if (raw) payload = body; else { payload = JSON.stringify(body); h['content-type'] = 'application/json'; } }
      const res = await fetch(`${server.base}/api/${path}`, { method, headers: h, body: payload });
      const set = res.headers.getSetCookie()[0]; if (set) { c.cookie = set.split(';')[0]; if (/=$/.test(c.cookie)) c.cookie = ''; }
      const buf = Buffer.from(await res.arrayBuffer()); let out = buf; if ((res.headers.get('content-type') || '').startsWith('application/json') && !(method === 'GET' && /\/content|chat\/files|post\/files/.test(path))) try { out = JSON.parse(buf.toString()); } catch {}
      return { status: res.status, body: out, headers: res.headers, buf };
    },
    get: (p, o) => c.call('GET', p, undefined, o), post: (p, b = {}, o) => c.call('POST', p, b, o), put: (p, b = {}, o) => c.call('PUT', p, b, o), patch: (p, b = {}, o) => c.call('PATCH', p, b, o), del: (p, o) => c.call('DELETE', p, undefined, o),
    async file(name, data, parent = 'root', conflict = 'rename') { const r = await c.call('POST', `files/create?in=${encodeURIComponent(parent)}&name=${encodeURIComponent(name)}&conflict=${conflict}`, data, { raw: true }); if (r.status !== 200) throw new Error(`${name}: ${JSON.stringify(r.body)}`); return r.body.node; },
    write: (id, data, q = '') => c.call('PUT', `files/item/${id}/content?${q}`, data, { raw: true }),
    /** An open page: keeps every message it was sent. */
    live: (client = 'test') => new Promise((ok, bad) => {
      const ws = new WebSocket(`ws://127.0.0.1:${server.port}/api/live?client=${client}`, { headers: { cookie: c.cookie } }); const got = [];
      const page = { ws, got, closed: false, send: (m) => ws.send(JSON.stringify(m)), wait: (type, test = () => true, ms = 4000) => until(() => got.find((m) => m.type === type && test(m)), ms, `the message ${type}`), of: (type) => got.filter((m) => m.type === type), close: () => ws.close() };
      ws.on('message', (d) => { const m = JSON.parse(d.toString()); got.push(m); if (m.type === 'hello') ok(page); }); ws.on('close', (code) => { page.closed = code || true; }); ws.on('error', bad);
    }),
  };
  return c;
}

import { createServer } from 'node:http';
import { readdirSync, existsSync, createReadStream, statSync } from 'node:fs';
import { join, extname, dirname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { Router, HttpError, readJson, readBody } from './http.js';
import { db } from './db.js';
import auth, { PORT, sameOrigin, sessionFromCookie, userById } from './auth.js';
import { live, attachLive } from './live.js';

const here = dirname(fileURLToPath(import.meta.url));
const DIST = process.env.DIST_DIR || join(here, '..', 'dist');
const HOST = process.env.HOST || '127.0.0.1';
const app = new Router();
const started = Date.now();

app.get('/api/health', () => ({ ok: true, name: 'Rolltop', uptime: Math.round((Date.now() - started) / 1000) }), { open: true, locked: true });
auth(app, { live });
for (const f of readdirSync(join(here, 'routes')).filter((f) => f.endsWith('.js')).sort()) {
  const mod = await import(`./routes/${f}`);
  await mod.default(app, { live });
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.wasm': 'application/wasm', '.map': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
// The page itself: own scripts only. Files a user uploads are sandboxed in routes/files.js.
const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss: data: blob:; frame-src 'self' blob: data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'";
const packed = new Map();
function serveStatic(req, res, path) {
  let file = normalize(join(DIST, path));
  if (!file.startsWith(join(DIST, sep))) { res.writeHead(404).end(); return; }
  const isAsset = existsSync(file) && statSync(file).isFile();
  if (!isAsset) { if (extname(path)) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found'); return; } file = join(DIST, 'index.html'); }
  const ext = extname(file); const type = TYPES[ext] || 'application/octet-stream';
  const headers = { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'Cache-Control': /-[A-Z0-9]{8}\.\w+$/.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache' };
  if (ext === '.html') headers['Content-Security-Policy'] = CSP;
  const accept = String(req.headers['accept-encoding'] || '');
  const enc = /\.(html|js|css|svg|json|webmanifest|txt)$/.test(file) ? (accept.includes('br') ? 'br' : accept.includes('gzip') ? 'gzip' : '') : '';
  if (enc) {
    const mtime = statSync(file).mtimeMs; const key = `${enc}:${file}`; let hit = packed.get(key);
    if (!hit || hit.mtime !== mtime) { const raw = readFileSync(file); hit = { mtime, body: enc === 'br' ? brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }) : gzipSync(raw) }; packed.set(key, hit); }
    res.writeHead(200, { ...headers, 'Content-Encoding': enc, Vary: 'Accept-Encoding', 'Content-Length': hit.body.length }); res.end(req.method === 'HEAD' ? undefined : hit.body); return;
  }
  res.writeHead(200, { ...headers, 'Content-Length': statSync(file).size });
  if (req.method === 'HEAD') res.end(); else pipeline(createReadStream(file), res, () => {});
}

const server = createServer(async (req, res) => {
  let url; try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400).end(); return; }
  const send = (status, body) => { if (res.headersSent) { res.end(); return; } const t = JSON.stringify(body); res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(t); };
  try {
    if (!url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, { error: 'method', message: 'Not allowed.' });
      let p; try { p = decodeURIComponent(url.pathname); } catch { return send(400, { error: 'bad_request' }); }
      return serveStatic(req, res, p === '/' ? '/index.html' : p);
    }
    const hit = app.match(req.method, url.pathname);
    if (!hit) return send(404, { error: 'not_found', message: 'There is nothing at this address.' });
    if (hit.wrongMethod) return send(405, { error: 'method', message: 'Not allowed.' });
    if (req.method !== 'GET' && req.method !== 'HEAD' && !sameOrigin(req)) return send(403, { error: 'origin', message: 'This request did not come from the desk.' });
    const session = sessionFromCookie(req);
    if (!session && !hit.opts.open) return send(401, { error: 'signed_out', message: 'Sign in first.' });
    if (session?.locked && !hit.opts.locked) return send(423, { error: 'locked', message: 'The lid is down. Unlock it first.' });
    const ctx = { req, res, url, params: hit.params, query: url.searchParams, session, user: session ? userById(session.user_id) : null, client: String(req.headers['x-rolltop-client'] || '').slice(0, 40), json: (limit) => readJson(req, limit), raw: (limit) => readBody(req, limit) };
    const out = await hit.handler(ctx);
    if (out !== undefined) send(200, out);
  } catch (e) {
    if (e instanceof HttpError) return send(e.status, { error: e.code, message: e.message, ...e.extra });
    if (e?.code === 'ERR_INVALID_ARG_TYPE') { console.error(req.method, url.pathname, e.message, String(e.stack).split('\n').slice(2, 5).join(' ')); return send(400, { error: 'invalid', message: 'Something in the request has the wrong form.' }); }
    if (e?.code === 'ECONNRESET' || e?.code === 'ERR_STREAM_PREMATURE_CLOSE') return;
    console.error(req.method, url.pathname, e);
    send(500, { error: 'server', message: 'Something went wrong on the desk’s side. Try again.' });
  }
});
attachLive(server);
server.requestTimeout = 3600000; // big uploads over slow lines
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already used by another program.` : e); process.exit(1); });
server.listen(PORT, HOST, () => console.log(`Rolltop is ready at http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}/`));
const stop = () => { server.close(); try { db.close(); } catch {} process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
process.on('unhandledRejection', (e) => console.error('unhandled', e));
process.on('uncaughtException', (e) => console.error('uncaught', e)); // one bad request must not close everybody's desk

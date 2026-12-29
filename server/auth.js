import { scrypt, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { q, uid, now, tx, json } from './db.js';
import { fail, parseCookies, str } from './http.js';
import { live } from './live.js';

const derive = promisify(scrypt);
export const PORT = Number(process.env.PORT || 8080);
const COOKIE = `rolltop_${PORT}`;
const MAX_AGE = 60 * 60 * 24 * 60; // 60 days
const COLOURS = ['moss', 'sky', 'plum', 'rust', 'brass', 'rose', 'teal', 'ink'];
const hashToken = (t) => createHash('sha256').update(t).digest('hex');

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, 32, { N: 16384, r: 8, p: 1 });
  return `s1$${salt.toString('base64')}$${key.toString('base64')}`;
}
export async function checkPassword(password, stored) {
  const [, salt, key] = String(stored).split('$');
  const got = await derive(String(password ?? ''), Buffer.from(salt || '', 'base64'), 32, { N: 16384, r: 8, p: 1 });
  const want = Buffer.from(key || '', 'base64');
  return want.length === got.length && timingSafeEqual(got, want);
}

/** Requests that change something must come from this page itself. */
export function sameOrigin(req) {
  const site = req.headers['sec-fetch-site'];
  if (site && !['same-origin', 'none'].includes(site)) return false;
  const o = req.headers.origin;
  if (!o) return true;
  try { return new URL(o).host === (req.headers['x-forwarded-host'] || req.headers.host); } catch { return false; }
}
export function sessionFromCookie(req) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (!token) return null;
  const s = q('SELECT * FROM sessions WHERE token = ?').get(hashToken(token));
  if (!s) return null;
  if (now() - s.seen_at > MAX_AGE * 1000) { q('DELETE FROM sessions WHERE id = ?').run(s.id); return null; }
  if (now() - s.seen_at > 60000) q('UPDATE sessions SET seen_at = ? WHERE id = ?').run(now(), s.id);
  return s;
}
const setCookie = (ctx, value, age) => ctx.res.setHeader('Set-Cookie', `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${ctx.req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`);
export const publicUser = (u) => u && { id: u.id, username: u.username, displayName: u.display_name, colour: u.colour, picture: u.picture || null, createdAt: u.created_at };
export const userById = (id) => q('SELECT * FROM users WHERE id = ?').get(id);

// Wrong passwords: after 8 in a row for one name, wait a little longer each time.
const tries = new Map();
const guard = (key) => { const t = tries.get(key); if (t && t.until > now()) fail(429, 'slow_down', `Too many wrong passwords. Try again in ${Math.ceil((t.until - now()) / 1000)} seconds.`); };
// Every try is counted before the password is checked, so that many tries at the same moment do not slip through.
const wrong = (key) => { const t = tries.get(key) || { n: 0, until: 0 }; t.n++; if (t.n >= 8) t.until = now() + Math.min(300, 10 * 2 ** (t.n - 8)) * 1000; tries.set(key, t); };
setInterval(() => { for (const [k, t] of tries) if (t.until < now() - 600000) tries.delete(k); }, 600000).unref();

/** For steps that need the password again. Counts wrong tries like signing in does. */
export async function confirmPassword(ctx, password) {
  const key = `ok:${ctx.user.id}`; guard(key); wrong(key);
  if (!(await checkPassword(password, ctx.user.pass))) fail(401, 'wrong', 'That is not your password.');
  tries.delete(key);
}
export const endCookie = (ctx) => setCookie(ctx, '', 0);

const onNewUser = [];
/** Other parts can prepare something for a brand-new account: fn(userRow) */
export const newUser = (fn) => onNewUser.push(fn);

export async function createUser({ username, password, displayName }) {
  username = str(username, 'The username', { max: 24 }).trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{2,23}$/.test(username)) fail(400, 'bad_username', 'Use 3 to 24 letters, numbers, dots, dashes or underscores, starting with a letter or number.');
  str(password, 'The password', { max: 200 });
  if (password.length < 6) fail(400, 'weak_password', 'Use at least 6 characters for the password.');
  if (q('SELECT 1 FROM users WHERE username = ?').get(username)) fail(409, 'taken', 'That username is taken.');
  const id = uid(); const pass = await hashPassword(password);
  const colour = COLOURS[Math.floor(Math.random() * COLOURS.length)];
  const name = (displayName || '').trim().slice(0, 60) || username;
  tx(() => {
    if (q('SELECT 1 FROM users WHERE username = ?').get(username)) fail(409, 'taken', 'That username is taken.');
    q('INSERT INTO users (id, username, display_name, colour, pass, created_at) VALUES (?,?,?,?,?,?)').run(id, username, name, colour, pass, now());
  });
  const row = userById(id);
  for (const fn of onNewUser) await fn(row);
  return row;
}
function startSession(ctx, user) {
  // Signing in on top of an open session ends that one, in every tab that still shows it.
  if (ctx.session) { q('DELETE FROM sessions WHERE id = ?').run(ctx.session.id); live.dropSession(ctx.session.id, 'signed-out'); }
  const token = randomBytes(32).toString('base64url');
  q('INSERT INTO sessions (id, token, user_id, created_at, seen_at, agent) VALUES (?,?,?,?,?,?)').run(uid(), hashToken(token), user.id, now(), now(), String(ctx.req.headers['user-agent'] || '').slice(0, 300));
  setCookie(ctx, token, MAX_AGE);
}

export default function auth(app) {
  const open = { open: true };
  app.get('/api/me', (ctx) => {
    if (!ctx.session) return { user: null, demo: !!q("SELECT 1 FROM users WHERE username = 'demo'").get() };
    const look = Object.fromEntries(q("SELECT key, value FROM settings WHERE user_id = ? AND key IN ('desk.light','desk.accent','desk.finish','desk.scale','desk.motion','desk.contrast','desk.lampHours','desk.ownFinish')").all(ctx.user.id).map((r) => [r.key.slice(5), json(r.value, null)]));
    return { user: publicUser(ctx.user), locked: !!ctx.session.locked, look };
  }, { open: true, locked: true });
  app.post('/api/auth/register', async (ctx) => {
    const b = await ctx.json();
    const user = await createUser(b);
    startSession(ctx, user);
    live.all({ type: 'users' });
    return { user: publicUser(user), fresh: true };
  }, open);
  app.post('/api/auth/login', async (ctx) => {
    const b = await ctx.json();
    const name = str(b.username, 'The username', { max: 60 }).trim();
    const key = `in:${name.toLowerCase()}`; guard(key); wrong(key);
    const u = q('SELECT * FROM users WHERE username = ?').get(name);
    const ok = await checkPassword(b.password, u?.pass || 's1$AAAA$AAAA');
    if (!u || !ok || userById(u.id)?.pass !== u.pass) { fail(401, 'wrong', 'Wrong username or password.'); }
    tries.delete(key);
    startSession(ctx, u);
    return { user: publicUser(u) };
  }, open);
  app.post('/api/auth/logout', (ctx) => {
    if (ctx.session) { q('DELETE FROM sessions WHERE id = ?').run(ctx.session.id); live.dropSession(ctx.session.id, 'signed-out'); }
    setCookie(ctx, '', 0); return { ok: true };
  }, { open: true, locked: true });
  app.post('/api/auth/lock', (ctx) => {
    q('UPDATE sessions SET locked = 1 WHERE id = ?').run(ctx.session.id);
    live.dropSession(ctx.session.id, 'locked'); return { ok: true };
  }, { locked: true });
  app.post('/api/auth/unlock', async (ctx) => {
    const b = await ctx.json(); const key = `un:${ctx.session.id}`; guard(key); wrong(key);
    if (!(await checkPassword(b.password, ctx.user.pass))) { fail(401, 'wrong', 'Wrong password. The lid stays down.'); }
    tries.delete(key); q('UPDATE sessions SET locked = 0 WHERE id = ?').run(ctx.session.id); return { ok: true };
  }, { locked: true });
  app.post('/api/auth/password', async (ctx) => {
    const b = await ctx.json(); const key = `pw:${ctx.user.id}`; guard(key); wrong(key);
    if (!(await checkPassword(b.current, ctx.user.pass))) { fail(401, 'wrong', 'The current password is not right.'); }
    tries.delete(key); str(b.next, 'The new password', { max: 200 }); if (b.next.length < 6) fail(400, 'weak_password', 'Use at least 6 characters for the password.');
    q('UPDATE users SET pass = ? WHERE id = ?').run(await hashPassword(b.next), ctx.user.id);
    for (const s of q('SELECT id FROM sessions WHERE user_id = ? AND id <> ?').all(ctx.user.id, ctx.session.id)) { q('DELETE FROM sessions WHERE id = ?').run(s.id); live.dropSession(s.id, 'signed-out'); }
    return { ok: true };
  });
  app.patch('/api/me', async (ctx) => {
    const b = await ctx.json(); const u = ctx.user;
    const name = b.displayName === undefined ? u.display_name : str(b.displayName, 'The name', { min: 1, max: 60 }).trim();
    const colour = COLOURS.includes(b.colour) ? b.colour : u.colour;
    const picture = b.picture === undefined ? u.picture : b.picture === null ? null : /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(b.picture) && b.picture.length < 200000 ? b.picture : fail(400, 'invalid', 'That picture cannot be used.');
    q('UPDATE users SET display_name = ?, colour = ?, picture = ? WHERE id = ?').run(name, colour, picture, u.id);
    live.all({ type: 'users' });
    return { user: publicUser(userById(u.id)) };
  });
  app.get('/api/sessions', (ctx) => ({ sessions: q('SELECT id, created_at, seen_at, locked, agent FROM sessions WHERE user_id = ? ORDER BY seen_at DESC').all(ctx.user.id).map((s) => ({ id: s.id, createdAt: s.created_at, seenAt: s.seen_at, locked: !!s.locked, agent: s.agent, current: s.id === ctx.session.id })) }));
  app.del('/api/sessions/:id', (ctx) => {
    const r = q('DELETE FROM sessions WHERE id = ? AND user_id = ?').run(ctx.params.id, ctx.user.id);
    if (!r.changes) fail(404, 'not_found', 'That session is already closed.');
    live.dropSession(ctx.params.id, 'signed-out'); return { ok: true };
  });
  app.get('/api/users', () => ({ users: q('SELECT * FROM users ORDER BY display_name COLLATE NOCASE').all().map((u) => ({ ...publicUser(u), online: live.online(u.id) })) }));
}

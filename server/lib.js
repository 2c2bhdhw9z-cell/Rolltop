// Small helpers shared by the routes.
import { q, json, now } from './db.js';
import { fail } from './http.js';

/** A setting of one user, or the default. */
export const setting = (userId, key, d = null) => { const r = q('SELECT value FROM settings WHERE user_id = ? AND key = ?').get(userId, key); const v = r ? json(r.value, d) : d; return v ?? d; };
/** Lower case, no accents: for comparing what people type. */
export const fold = (s) => { s = String(s ?? ''); return (/^[\x00-\x7f]*$/.test(s) ? s : s.normalize('NFD').replace(/\p{M}+/gu, '').replace(/ß/g, 'ss').replace(/[øØ]/g, 'o').replace(/[łŁ]/g, 'l').replace(/[æÆ]/g, 'ae').replace(/[œŒ]/g, 'oe')).toLowerCase(); };
export const wordsOf = (s, max = 12) => [...new Set(fold(s).match(/[\p{L}\p{N}]+/gu) || [])].slice(0, max);
/** Text from outside: must be a string (or missing), is cut to max. */
export const text = (v, max, name = 'The text', { need = false } = {}) => {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') fail(400, 'invalid', `${name} must be text.`);
  const s = v.replace(/\u0000/g, '').trim(); if (need && !s) fail(400, 'invalid', `${name} is missing.`);
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};
export const appId = (v) => (typeof v === 'string' && /^[a-z][a-z0-9-]{0,40}$/.test(v) ? v : null);
/** What an app wants to be opened with: a small plain object, stored as JSON. */
export const argsJson = (v) => {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'object' || Array.isArray(v)) fail(400, 'invalid', 'args must be an object.');
  const s = JSON.stringify(v); if (s.length > 16000) fail(413, 'too_large', 'args are too large.');
  return s;
};
export const idList = (v, max = 5000) => { if (!Array.isArray(v)) fail(400, 'invalid', 'A list of ids is missing.'); return [...new Set(v.filter((x) => typeof x === 'string' && x))].slice(0, max); };
export const int = (v, d, min, max) => { const n = v === null || v === undefined || v === '' ? NaN : Math.trunc(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };
/** Runs `run` when `next()` (ms, or null) is due, and looks at least every 20 seconds: clocks can be changed, machines can sleep. Call the answer after a change. */
export function scheduler(name, next, run) {
  let t; const arm = () => { clearTimeout(t); let at = null; try { run(); at = next(); } catch (e) { console.error(name, e); } t = setTimeout(arm, at === null ? 20000 : Math.min(20000, Math.max(50, at - now()))); t.unref(); };
  t = setTimeout(arm, 300); t.unref(); return () => { clearTimeout(t); t = setTimeout(arm, 0); t.unref(); };
}

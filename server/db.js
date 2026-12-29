import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';

// node:sqlite still prints one "experimental" warning; keep the console clean.
const emit = process.emitWarning;
process.emitWarning = (w, ...a) => (String(w).includes('SQLite') ? undefined : emit.call(process, w, ...a));
const { DatabaseSync } = await import('node:sqlite');

export const DATA_DIR = resolve(process.env.DATA_DIR || 'data');
mkdirSync(join(DATA_DIR, 'blobs'), { recursive: true });
mkdirSync(join(DATA_DIR, 'tmp'), { recursive: true });

export const db = new DatabaseSync(join(DATA_DIR, 'rolltop.db'));
db.exec(`
PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 4000;
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, display_name TEXT NOT NULL, colour TEXT NOT NULL,
  pass TEXT NOT NULL, created_at INTEGER NOT NULL, picture TEXT);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL, seen_at INTEGER NOT NULL, locked INTEGER NOT NULL DEFAULT 0, agent TEXT);
CREATE TABLE IF NOT EXISTS nodes (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, parent_id TEXT,
  name TEXT NOT NULL, kind TEXT NOT NULL, mime TEXT, size INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL DEFAULT 1, blob TEXT,
  starred INTEGER NOT NULL DEFAULT 0, tags TEXT NOT NULL DEFAULT '[]', meta TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL, modified_at INTEGER NOT NULL, trashed_at INTEGER, trash_root INTEGER NOT NULL DEFAULT 0, trash_path TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS nodes_name ON nodes(user_id, parent_id, name COLLATE NOCASE) WHERE trashed_at IS NULL;
CREATE INDEX IF NOT EXISTS nodes_parent ON nodes(user_id, parent_id);
CREATE INDEX IF NOT EXISTS nodes_recent ON nodes(user_id, modified_at);
CREATE TABLE IF NOT EXISTS versions (
  node_id TEXT NOT NULL REFERENCES nodes(id) ON DELETE CASCADE, rev INTEGER NOT NULL, blob TEXT NOT NULL, size INTEGER NOT NULL,
  mime TEXT, saved_at INTEGER NOT NULL, PRIMARY KEY (node_id, rev));
CREATE VIRTUAL TABLE IF NOT EXISTS files_fts USING fts5(node_id UNINDEXED, user_id UNINDEXED, name, body, tokenize='unicode61 remove_diacritics 2', prefix='2 3');
CREATE TABLE IF NOT EXISTS records (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, collection TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (user_id, collection, id));
CREATE TABLE IF NOT EXISTS settings (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, key TEXT NOT NULL, value TEXT NOT NULL, updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, key));
`);

const cache = new Map();
// node:sqlite takes an object in first place as named parameters and shifts all others: never let one from a request through.
const plain = (a) => { for (const v of a) if (v === undefined || (v !== null && typeof v === 'object' && !ArrayBuffer.isView(v))) throw Object.assign(new TypeError('Only plain values can go into a query.'), { code: 'ERR_INVALID_ARG_TYPE' }); return a; };
/** Prepared statement, cached by its text. */
export const q = (sql) => {
  let s = cache.get(sql); if (s) return s;
  const p = db.prepare(sql); s = { get: (...a) => p.get(...plain(a)), all: (...a) => p.all(...plain(a)), run: (...a) => p.run(...plain(a)), iterate: (...a) => p.iterate(...plain(a)) };
  cache.set(sql, s); return s;
};
let depth = 0;
/** Run fn in a transaction (nested calls join the outer one). fn must be synchronous. */
export function tx(fn) {
  if (depth) return fn();
  db.exec('BEGIN IMMEDIATE'); depth++;
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } finally { depth--; }
}
export const uid = (n = 10) => randomBytes(n).toString('base64url').replace(/[-_]/g, 'x');
export const now = () => Date.now();
export const json = (s, d) => { try { return JSON.parse(s); } catch { return d; } };

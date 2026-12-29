// Chess between two people of this desk. The server keeps the board and the clocks: it checks who may move, and every move by the rules.
// Whoever is not one of the two players gets 404, as if the game did not exist.
import { db, q, uid, now, tx } from '../db.js';
import { fail, notFound } from '../http.js';
import { live } from '../live.js';
import { userById } from '../auth.js';
import { notify, unnotify } from './notices.js';
import { scheduler, int } from '../lib.js';
import { Position, fromUci, verdict, canWin, san } from '../../web/apps/chess/rules.js';

db.exec(`
CREATE TABLE IF NOT EXISTS chess_games (
  id TEXT PRIMARY KEY, white_id TEXT REFERENCES users(id) ON DELETE SET NULL, black_id TEXT REFERENCES users(id) ON DELETE SET NULL, from_id TEXT, status TEXT NOT NULL DEFAULT 'open',
  moves TEXT NOT NULL DEFAULT '', base INTEGER NOT NULL DEFAULT 0, inc INTEGER NOT NULL DEFAULT 0, left_w INTEGER NOT NULL DEFAULT 0, left_b INTEGER NOT NULL DEFAULT 0, turn_at INTEGER NOT NULL DEFAULT 0,
  result TEXT NOT NULL DEFAULT '*', reason TEXT, draw_by TEXT, back_by TEXT, after_id TEXT, hidden_w INTEGER NOT NULL DEFAULT 0, hidden_b INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS chess_white ON chess_games(white_id, updated_at);
CREATE INDEX IF NOT EXISTS chess_black ON chess_games(black_id, updated_at);
CREATE INDEX IF NOT EXISTS chess_timed ON chess_games(status) WHERE base > 0;
`);
const list = (g) => (g.moves ? g.moves.split(' ') : []);
const nameOf = (id) => (id && userById(id)?.display_name) || 'Somebody who left';
const sideOf = (g, me) => (g.white_id === me ? 0 : 1);
const otherOf = (g, me) => (g.white_id === me ? g.black_id : g.white_id);
const row = (id) => q('SELECT * FROM chess_games WHERE id = ?').get(id);
function board(g) { const p = new Position(); const keys = [p.key()]; for (const u of list(g)) { p.make(fromUci(p, u)); keys.push(p.key()); } return { p, keys }; }
/** Each player's first move is free: the clock starts after both have moved once. */
const ticking = (g) => g.status === 'playing' && g.base > 0 && list(g).length >= 2;
const leftNow = (g, side, t = now()) => { const left = side ? g.left_b : g.left_w; return ticking(g) && list(g).length % 2 === side ? Math.max(0, left - (t - g.turn_at)) : left; };
function view(g) {
  const gone = g.status === 'playing' && (!g.white_id || !g.black_id); const n = list(g);
  return { id: g.id, white: g.white_id, black: g.black_id, whiteName: nameOf(g.white_id), blackName: nameOf(g.black_id), from: g.from_id, status: gone ? 'done' : g.status, moves: n, base: g.base, inc: g.inc, left: [leftNow(g, 0), leftNow(g, 1)], ticking: ticking(g) && !gone, result: g.result, reason: gone ? 'left' : g.reason, drawBy: g.draw_by, backBy: g.back_by, after: g.after_id, createdAt: g.created_at, updatedAt: g.updated_at };
}
const tell = (g, from) => live.sendMany([g.white_id, g.black_id].filter(Boolean), { type: 'chess', game: view(g), at: now() }, from);
const looking = new Map(); // which open page looks at which game
const looks = (userId, id) => { for (const [c, g] of looking) { if (c.dropped || c.ws.readyState !== 1) { looking.delete(c); continue; } if (c.userId === userId && g === id) return true; } return false; };
const ring = (g, to, title, body) => { if (to && !looks(to, g.id)) notify(to, { title, body, app: 'chess', args: { game: g.id }, key: `chess:${g.id}` }); };
const REASON = { mate: 'by checkmate', stalemate: 'by stalemate', material: 'neither side can give mate', repetition: 'the same position three times', fifty: 'fifty moves without a capture or a pawn move', time: 'on time', timeDraw: 'time ran out, but nobody could give mate', agreed: 'agreed', resigned: 'by resignation' };

function end(id, { result, reason }) { q("UPDATE chess_games SET status = 'done', result = ?, reason = ?, draw_by = NULL, back_by = NULL, updated_at = ? WHERE id = ?").run(result, reason, now(), id); return row(id); }
const said = (g, me) => (g.result === '*' ? 'The game was called off.' : g.result === '1/2-1/2' ? `Draw: ${REASON[g.reason]}` : `You ${(g.result === '1-0') === (g.white_id === me) ? 'won' : 'lost'} ${REASON[g.reason]}`);
/** Ends a game whose clock has run out. Returns the game as it is now. */
function flag(g) {
  if (!ticking(g)) return g; const side = list(g).length % 2; const left = leftNow(g, side); if (left > 0) return g;
  const { p } = board(g); q(`UPDATE chess_games SET ${side ? 'left_b' : 'left_w'} = 0 WHERE id = ?`).run(g.id); const d = canWin(p, side ^ 1) ? { result: side ? '1-0' : '0-1', reason: 'time' } : { result: '1/2-1/2', reason: 'timeDraw' }; const e = end(g.id, d); tell(e);
  for (const u of [e.white_id, e.black_id]) ring(e, u, `Chess with ${nameOf(otherOf(e, u))}`, said(e, u)); return e;
}
const timed = () => q("SELECT * FROM chess_games WHERE status = 'playing' AND base > 0").all().filter(ticking);
const again = scheduler('chess clocks', () => { let at = null; for (const g of timed()) { const t = g.turn_at + (list(g).length % 2 ? g.left_b : g.left_w) + 30; if (at === null || t < at) at = t; } return at; }, () => timed().forEach(flag));

export default function chess(app) {
  const me = (ctx) => ctx.user.id;
  const mine = (ctx) => { const g = q('SELECT * FROM chess_games WHERE id = ? AND (white_id = ? OR black_id = ?)').get(ctx.params.id, me(ctx), me(ctx)); if (!g || (sideOf(g, me(ctx)) ? g.hidden_b : g.hidden_w)) notFound('That game'); return flag(g); };
  const playing = (ctx) => { const g = mine(ctx); if (g.status !== 'playing') fail(409, 'over', g.status === 'open' ? 'The game has not started yet.' : 'This game is over.', { game: view(g) }); if (!otherOf(g, me(ctx))) fail(409, 'over', 'The other player has left this desk.', { game: view(g) }); return g; };
  const answer = (g) => ({ game: view(g), at: now() });

  app.get('/api/chess/games', (ctx) => ({ games: q('SELECT * FROM chess_games WHERE (white_id = ? AND hidden_w = 0) OR (black_id = ? AND hidden_b = 0) ORDER BY updated_at DESC LIMIT 500').all(me(ctx), me(ctx)).map(flag).map(view), at: now() }));
  app.get('/api/chess/games/:id', (ctx) => { const g = mine(ctx); unnotify(me(ctx), `chess:${g.id}`); return answer(g); });

  const challenge = (from, to, side, base, inc, after = null) => {
    if (q("SELECT COUNT(*) c FROM chess_games WHERE from_id = ? AND status = 'open'").get(from).c >= 20) fail(429, 'too_many', 'You have many challenges waiting already. Take some back first.');
    const id = uid(); const t = now(); q("INSERT INTO chess_games (id, white_id, black_id, from_id, base, inc, left_w, left_b, after_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)").run(id, side ? to : from, side ? from : to, from, base, inc, base, base, after, t, t);
    const g = row(id); tell(g); ring(g, to, `${nameOf(from)} wants to play chess`, `You would have the ${side ? 'white' : 'black'} pieces.${base ? ` ${base / 60000} minutes each.` : ''}`); return g;
  };
  app.post('/api/chess/games', async (ctx) => {
    const b = await ctx.json(); if (typeof b.to !== 'string' || !userById(b.to)) notFound('That person'); if (b.to === me(ctx)) fail(400, 'self', 'Choose somebody else, or play both sides on one board.');
    return answer(challenge(me(ctx), b.to, b.colour === 'white' ? 0 : b.colour === 'black' ? 1 : Math.random() < 0.5 ? 0 : 1, int(b.minutes, 0, 0, 180) * 60000, b.minutes ? int(b.seconds, 0, 0, 60) * 1000 : 0));
  });
  app.post('/api/chess/games/:id/accept', (ctx) => {
    const g = mine(ctx); if (g.status !== 'open') fail(409, 'over', 'This challenge is no longer open.', { game: view(g) }); if (g.from_id === me(ctx)) fail(409, 'own', 'The other person has to accept it.'); if (!g.from_id || !userById(g.from_id)) fail(409, 'over', 'The other player has left this desk.');
    q("UPDATE chess_games SET status = 'playing', turn_at = ?, updated_at = ? WHERE id = ?").run(now(), now(), g.id); const n = row(g.id); unnotify(me(ctx), `chess:${g.id}`); tell(n); ring(n, otherOf(n, me(ctx)), `${nameOf(me(ctx))} plays with you`, n.white_id === me(ctx) ? 'You have the black pieces.' : 'You have the white pieces and begin.'); return answer(n);
  });
  // Said no by the one who was asked, or taken back by the one who asked.
  app.post('/api/chess/games/:id/decline', (ctx) => {
    const g = mine(ctx); if (g.status !== 'open') fail(409, 'over', 'This challenge is no longer open.', { game: view(g) }); const other = otherOf(g, me(ctx)); const own = g.from_id === me(ctx);
    unnotify(me(ctx), `chess:${g.id}`); if (other) unnotify(other, `chess:${g.id}`); q('DELETE FROM chess_games WHERE id = ?').run(g.id); live.sendMany([me(ctx), other].filter(Boolean), { type: 'chess', gone: g.id });
    if (!own && other) notify(other, { title: `${nameOf(me(ctx))} does not want to play now`, app: 'chess', args: {}, key: `chess:${g.id}` }); return { ok: true };
  });
  app.post('/api/chess/games/:id/move', async (ctx) => {
    const b = await ctx.json(); if (typeof b.move !== 'string' || !Number.isInteger(b.ply)) fail(400, 'invalid', 'A move and its number are needed.');
    const g = playing(ctx); const moves = list(g); const side = moves.length % 2; const mySide = sideOf(g, me(ctx));
    if (b.ply === moves.length - 1 && side !== mySide && moves.at(-1) === b.move) return answer(g); // sent again after a lost answer
    if (side !== mySide) fail(409, 'not_your_turn', 'It is the other player’s move.', { game: view(g) }); if (b.ply !== moves.length) fail(409, 'stale', 'The board has changed in the meantime.', { game: view(g) });
    const { p, keys } = board(g); const m = fromUci(p, b.move); if (!m) fail(422, 'illegal', 'That move is not allowed here.', { game: view(g) }); const text = san(p, m);
    const n = tx(() => {
      const t = now(); let left = side ? g.left_b : g.left_w; if (ticking(g)) left = Math.max(0, left - (t - g.turn_at)) + g.inc; p.make(m); keys.push(p.key());
      q(`UPDATE chess_games SET moves = ?, ${side ? 'left_b' : 'left_w'} = ?, turn_at = ?, back_by = NULL, draw_by = CASE WHEN draw_by = ? THEN draw_by ELSE NULL END, updated_at = ? WHERE id = ?`).run([...moves, b.move].join(' '), left, t, me(ctx), t, g.id); const v = verdict(p, keys); return v ? end(g.id, v) : row(g.id);
    });
    again(); tell(n, ctx.client); const other = otherOf(n, me(ctx)); ring(n, other, n.status === 'done' ? `Chess with ${nameOf(me(ctx))}` : `${nameOf(me(ctx))} played ${text}`, n.status === 'done' ? said(n, other) : 'It is your move.'); return answer(n);
  });
  app.post('/api/chess/games/:id/resign', (ctx) => {
    const g = playing(ctx); const n = end(g.id, list(g).length < 2 ? { result: '*', reason: 'off' } : { result: sideOf(g, me(ctx)) ? '1-0' : '0-1', reason: 'resigned' }); tell(n); const o = otherOf(n, me(ctx)); ring(n, o, `Chess with ${nameOf(me(ctx))}`, said(n, o)); return answer(n);
  });
  // Offer a draw or ask to take a move back. The same request by the other player is a yes.
  app.post('/api/chess/games/:id/draw', (ctx) => {
    const g = playing(ctx); const o = otherOf(g, me(ctx)); if (list(g).length < 2) fail(409, 'early', 'Both sides have to move first.'); if (g.draw_by === o) { const n = end(g.id, { result: '1/2-1/2', reason: 'agreed' }); tell(n); ring(n, o, `Chess with ${nameOf(me(ctx))}`, 'Your offer was accepted. Draw.'); return answer(n); }
    q('UPDATE chess_games SET draw_by = ? WHERE id = ?').run(me(ctx), g.id); const n = row(g.id); tell(n); ring(n, o, `${nameOf(me(ctx))} offers a draw`, 'Open the game to answer.'); return answer(n);
  });
  app.post('/api/chess/games/:id/back', (ctx) => {
    const g = playing(ctx); const o = otherOf(g, me(ctx)); const moves = list(g);
    if (g.back_by === o) { const cut = moves.length % 2 === sideOf(g, o) ? 2 : 1; if (moves.length < cut) fail(409, 'early', 'There is no move to take back.'); q('UPDATE chess_games SET moves = ?, back_by = NULL, draw_by = NULL, turn_at = ?, updated_at = ? WHERE id = ?').run(moves.slice(0, -cut).join(' '), now(), now(), g.id); const n = row(g.id); again(); tell(n); ring(n, o, `Chess with ${nameOf(me(ctx))}`, 'You may take your move back. It is your move.'); return answer(n); }
    if (moves.length < 1 + sideOf(g, me(ctx))) fail(409, 'early', 'You have not moved yet.'); q('UPDATE chess_games SET back_by = ? WHERE id = ?').run(me(ctx), g.id); const n = row(g.id); tell(n); ring(n, o, `${nameOf(me(ctx))} asks to take a move back`, 'Open the game to answer.'); return answer(n);
  });
  app.post('/api/chess/games/:id/no', (ctx) => { const g = playing(ctx); q('UPDATE chess_games SET back_by = NULL, draw_by = NULL WHERE id = ?').run(g.id); const n = row(g.id); tell(n); return answer(n); });
  app.post('/api/chess/games/:id/again', (ctx) => {
    const g = mine(ctx); if (g.status !== 'done') fail(409, 'playing', 'This game is not over yet.'); const o = otherOf(g, me(ctx)); if (!o) fail(409, 'over', 'The other player has left this desk.');
    const open = q("SELECT * FROM chess_games WHERE after_id = ? AND status = 'open'").get(g.id); if (open?.from_id === me(ctx)) return answer(open);
    if (open) { q("UPDATE chess_games SET status = 'playing', turn_at = ?, updated_at = ? WHERE id = ?").run(now(), now(), open.id); const n = row(open.id); unnotify(me(ctx), `chess:${n.id}`); tell(n); ring(n, o, `${nameOf(me(ctx))} plays with you again`, 'The colours are swapped.'); return answer(n); }
    return answer(challenge(me(ctx), o, sideOf(g, me(ctx)) ? 0 : 1, g.base, g.inc, g.id));
  });
  // A finished game leaves only the own list; the other player keeps it.
  app.del('/api/chess/games/:id', (ctx) => {
    const g = mine(ctx); if (g.status !== 'done' && otherOf(g, me(ctx))) fail(409, 'playing', 'Finish or give up the game first.'); const s = sideOf(g, me(ctx)); q(`UPDATE chess_games SET ${s ? 'hidden_b' : 'hidden_w'} = 1 WHERE id = ?`).run(g.id);
    q('DELETE FROM chess_games WHERE id = ? AND (hidden_w = 1 OR white_id IS NULL) AND (hidden_b = 1 OR black_id IS NULL)').run(g.id); unnotify(me(ctx), `chess:${g.id}`); live.send(me(ctx), { type: 'chess', gone: g.id }); return { ok: true };
  });
  live.on('chess.look', (conn, m) => { if (typeof m.id === 'string' && q('SELECT 1 FROM chess_games WHERE id = ? AND (white_id = ? OR black_id = ?)').get(m.id, conn.userId, conn.userId)) { looking.set(conn, m.id); unnotify(conn.userId, `chess:${m.id}`); } else looking.delete(conn); });
}

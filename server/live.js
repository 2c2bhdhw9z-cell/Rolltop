import { WebSocketServer } from 'ws';
import { sessionFromCookie, sameOrigin } from './auth.js';

const sockets = new Set(); // { ws, userId, sessionId, client }
const handlers = new Map(); // messages from the page: type -> fn(conn, msg)
const watchers = new Set();

export const live = {
  /** To every open page of one user. `from` is the client id that caused it, so that page can skip it. */
  send(userId, msg, from) { const t = JSON.stringify(from ? { ...msg, from } : msg); for (const c of sockets) if (c.userId === userId && c.ws.readyState === 1) c.ws.send(t); },
  sendMany(userIds, msg, from) { for (const id of new Set(userIds)) live.send(id, msg, from); },
  all(msg) { const t = JSON.stringify(msg); for (const c of sockets) if (c.ws.readyState === 1) c.ws.send(t); },
  on(type, fn) { handlers.set(type, fn); },
  /** fn(userId, online) when a user's first page opens or last page closes. */
  onPresence(fn) { watchers.add(fn); },
  online: (userId) => [...sockets].some((c) => c.userId === userId),
  /** The open pages of one person, for the Engine room. */
  pagesOf: (userId) => [...sockets].filter((c) => c.userId === userId).map((c) => ({ sessionId: c.sessionId, client: c.client, since: c.since })),
  count: () => sockets.size,
  onlineIds: () => new Set([...sockets].map((c) => c.userId)),
  dropSession(sessionId, reason) { for (const c of sockets) if (c.sessionId === sessionId) { c.dropped = true; try { c.ws.send(JSON.stringify({ type: reason })); } catch {} c.ws.close(4001, reason); } },
};

export function attachLive(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    let url; try { url = new URL(req.url, 'http://x'); } catch { socket.destroy(); return; }
    socket.on('error', () => {});
    const s = url.pathname === '/api/live' && sameOrigin(req) ? sessionFromCookie(req) : null;
    if (!s || s.locked) { socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'); socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const conn = { ws, userId: s.user_id, sessionId: s.id, client: url.searchParams.get('client') || '', alive: true, since: Date.now() };
      const first = !live.online(conn.userId);
      sockets.add(conn);
      if (first) watchers.forEach((f) => f(conn.userId, true));
      ws.on('pong', () => { conn.alive = true; });
      ws.on('message', (data) => {
        if (conn.dropped) return; // locked or signed out: nothing more is taken from this page
        let m; try { m = JSON.parse(data.toString()); } catch { return; }
        try { handlers.get(m?.type)?.(conn, m); } catch (e) { console.error('live message failed', e); }
      });
      ws.on('error', () => {});
      ws.on('close', () => { sockets.delete(conn); if (!live.online(conn.userId)) watchers.forEach((f) => f(conn.userId, false)); });
      ws.send(JSON.stringify({ type: 'hello' }));
    });
  });
  setInterval(() => { for (const c of sockets) { if (!c.alive) { c.ws.terminate(); continue; } c.alive = false; c.ws.ping(); } }, 25000).unref();
}

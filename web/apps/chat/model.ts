import { useCallback, useEffect, useRef, useState } from 'react';
import { api, formatDay, formatTime, dayKey, addDays, newId, os, useLive, type User } from '@rt/sdk';
export interface Enc { id: string; name: string; mime: string | null; size: number }
export interface Message { id: string; seq: number; conversationId: string; userId: string | null; kind: 'text' | 'system'; text: string; replyTo: { id: string; seq: number; userId: string; text: string; deleted: boolean } | null; files: Enc[]; reactions: { emoji: string; userIds: string[] }[]; createdAt: number; editedAt: number | null; deleted: boolean; key?: string; state?: 'sending' | 'failed'; send?: any }
export interface Conv { id: string; kind: 'room' | 'direct'; name: string; topic: string; open: boolean; otherId?: string | null; members: { userId: string; owner: boolean; joinedAt: number; readSeq: number }[]; owner: boolean; muted: boolean; pinned: boolean; hidden: boolean; readSeq: number; unread: number; firstUnreadSeq: number | null; last: Message | null; createdBy: string | null; createdAt: number; lastAt: number }
export interface Page { list: Message[]; more: boolean; moreAfter: boolean }
export const fileUrl = (id: string, download = false) => `/api/chat/files/${id}${download ? '?download' : ''}`;
export const dayName = (t: number) => { const k = dayKey(t); return k === dayKey() ? 'Today' : k === dayKey(addDays(new Date(), -1)) ? 'Yesterday' : new Date(t).getFullYear() === new Date().getFullYear() ? formatDay(t) : new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric' }).format(t); };
export const shortWhen = (t: number) => { const k = dayKey(t); return k === dayKey() ? formatTime(t) : k === dayKey(addDays(new Date(), -1)) ? 'Yesterday' : new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(t); };
export const oneLine = (m: { text: string; files?: Enc[]; deleted?: boolean }) => (m.deleted ? 'Deleted' : m.text.replace(/```/g, ' ').replace(/[*`~]+/g, '').replace(/\s+/g, ' ').trim() || (m.files?.length === 1 ? m.files[0].name : m.files?.length ? `${m.files.length} files` : ''));
export const nameIn = (users: User[], id: string | null | undefined) => users.find((u) => u.id === id)?.displayName ?? 'Somebody who left';
const merge = (list: Message[], add: Message[]) => { const m = new Map(list.map((x) => [x.id, x])); for (const a of add) { if (a.key) for (const [k, x] of m) if (x.key === a.key && k !== a.id) m.delete(k); m.set(a.id, a); } return [...m.values()].sort((a, b) => a.seq - b.seq); };

/** Conversations and the messages of those that were looked at, kept right by what the server tells. */
export function useChat(meId: string, openId: string | null) {
  const [convs, setConvs] = useState<Conv[]>([]); const [ready, setReady] = useState(false); const [error, setError] = useState<any>(null); const [pages, setPages] = useState<Record<string, Page>>({}); const [pageError, setPageError] = useState<any>(null); const [typing, setTyping] = useState<Record<string, Record<string, number>>>({});
  const ref = useRef({ pages, openId }); ref.current = { pages, openId }; const timer = useRef<any>(0);
  const load = useCallback(async () => { try { const r = await api.get('chat'); setConvs(r.conversations); setError(null); } catch (e) { setError(e); } setReady(true); }, []);
  const soon = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(load, 120); }, [load]); useEffect(() => { load(); return () => clearTimeout(timer.current); }, [load]);
  const edit = useCallback((id: string, f: (p: Page) => Page) => setPages((all) => (all[id] ? { ...all, [id]: f(all[id]) } : all)), []);
  const open = useCallback(async (id: string, around?: number) => { try { const r = await api.get(`chat/rooms/${id}/messages?limit=60${around ? `&around=${around}` : ''}`); setPageError(null); setPages((all) => ({ ...all, [id]: { list: merge((all[id]?.list ?? []).filter((m) => m.state), r.messages), more: r.more, moreAfter: around ? r.moreAfter : false } })); return true; } catch (e) { setPageError(e); return false; } }, []);
  const older = useCallback(async (id: string) => { const p = ref.current.pages[id]; const first = p?.list.find((m) => !m.state); if (!p?.more || !first) return; const r = await api.get(`chat/rooms/${id}/messages?limit=60&before=${first.seq}`); edit(id, (x) => ({ ...x, list: merge(x.list, r.messages), more: r.more })); }, [edit]);
  const newer = useCallback(async (id: string) => { const p = ref.current.pages[id]; const last = [...(p?.list ?? [])].reverse().find((m) => !m.state); if (!p?.moreAfter || !last) return; const r = await api.get(`chat/rooms/${id}/messages?limit=60&after=${last.seq}`); edit(id, (x) => ({ ...x, list: merge(x.list, r.messages), moreAfter: r.moreAfter })); }, [edit]);

  useLive('chat', (m) => {
    const id = m.conversationId as string;
    if (m.event === 'message') { edit(id, (p) => (p.moreAfter ? p : { ...p, list: merge(p.list, [m.message]) })); setTyping((t) => (t[id]?.[m.message.userId] ? { ...t, [id]: { ...t[id], [m.message.userId]: 0 } } : t)); setConvs((c) => c.map((x) => (x.id === id && m.message.kind === 'text' ? { ...x, last: m.message, lastAt: m.message.createdAt, hidden: false } : x))); }
    else if (m.event === 'changed') edit(id, (p) => ({ ...p, list: p.list.map((x) => (x.id === m.message.id ? m.message : x.replyTo?.id === m.message.id ? { ...x, replyTo: { ...x.replyTo!, text: m.message.text.slice(0, 200), deleted: m.message.deleted } } : x)) }));
    else if (m.event === 'read') setConvs((c) => c.map((x) => (x.id === id ? { ...x, members: x.members.map((y) => (y.userId === m.userId ? { ...y, readSeq: m.seq } : y)) } : x)));
    else if (m.event === 'conversation') setConvs((c) => (c.some((x) => x.id === id) ? c.map((x) => (x.id === id ? m.conversation : x)) : [m.conversation, ...c]));
    else if (m.event === 'gone') { setConvs((c) => c.filter((x) => x.id !== id)); setPages((p) => { const { [id]: _, ...r } = p; return r; }); return; }
    soon();
  });
  useLive('resync', () => { load(); const id = ref.current.openId; setPages((p) => (id && p[id] ? { [id]: p[id] } : {})); if (id) open(id); });
  useLive('chat.typing', (m) => { if (m.userId !== meId) setTyping((t) => ({ ...t, [m.conversationId]: { ...t[m.conversationId], [m.userId]: Date.now() + 4500 } })); });
  useEffect(() => { const next = Math.min(...Object.values(typing).flatMap((x) => Object.values(x)).filter((x) => x > Date.now())); if (!Number.isFinite(next)) return; const t = setTimeout(() => setTyping((x) => ({ ...x })), next - Date.now() + 30); return () => clearTimeout(t); }, [typing]);
  const writing = (id: string) => Object.entries(typing[id] ?? {}).filter(([, t]) => t > Date.now()).map(([u]) => u);

  const post = async (m: Message) => { edit(m.conversationId, (p) => ({ ...p, list: merge(p.list.filter((x) => x.id !== m.id), [{ ...m, state: 'sending' }]) })); try { const r = await api.post(`chat/rooms/${m.conversationId}/messages`, m.send); edit(m.conversationId, (p) => ({ ...p, list: merge(p.list.filter((x) => x.id !== m.id), [r.message]) })); soon(); } catch (e: any) { edit(m.conversationId, (p) => ({ ...p, list: p.list.map((x) => (x.id === m.id ? { ...m, state: 'failed' } : x)) })); if (e.status) os.fail(e, 'The message was not sent.'); } };
  /** Shows at once; if the desk cannot be reached it stays with "Try again". */
  const say = async (c: Conv, text: string, files: Enc[], replyTo: Message | null) => {
    if (ref.current.pages[c.id]?.moreAfter) await open(c.id); const key = newId();
    return post({ id: `new-${key}`, key, seq: 9e15 + Date.now() % 1e12, conversationId: c.id, userId: meId, kind: 'text', text, files, reactions: [], replyTo: replyTo ? { id: replyTo.id, seq: replyTo.seq, userId: replyTo.userId!, text: replyTo.text, deleted: false } : null, createdAt: Date.now(), editedAt: null, deleted: false, send: { text, files: files.map((f) => f.id), replyTo: replyTo?.id, key } });
  };
  const forget = (m: Message) => edit(m.conversationId, (p) => ({ ...p, list: p.list.filter((x) => x.id !== m.id) }));
  const put = (m: Message) => edit(m.conversationId, (p) => ({ ...p, list: p.list.map((x) => (x.id === m.id ? m : x)) }));
  const setConv = (c: Conv) => setConvs((l) => (l.some((x) => x.id === c.id) ? l.map((x) => (x.id === c.id ? c : x)) : [c, ...l]));
  const read = async (id: string, seq?: number, unread = false) => { try { const r = await api.post(`chat/rooms/${id}/read`, { seq, unread }); setConvs((l) => l.map((x) => (x.id === id ? { ...x, unread: r.unread, readSeq: r.readSeq } : x))); } catch {} };
  return { convs, ready, error, load, pages, pageError, open, older, newer, writing, say, again: post, forget, put, setConv, read };
}
export type Chat = ReturnType<typeof useChat>;

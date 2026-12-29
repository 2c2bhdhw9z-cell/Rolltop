import { api, dayKey, formatTime, formatWhen, fromDayKey, os, type Tone, type User } from '@rt/sdk';
export interface Person { id: string; username: string; displayName: string; colour: Tone }
export interface Enclosure { id: string; name: string; mime: string | null; size: number }
export interface Letter {
  id: string; threadId: string; folder: string; side: 'in' | 'out'; state: 'draft' | 'held' | 'sent'; from: Person; to: Person[]; cc: Person[]; bcc?: Person[]; blind?: boolean; subject: string; preview: string; body: string; files: Enclosure[];
  read: boolean; starred: boolean; labels: string[]; at: number; sentAt: number | null; sendAt?: number; scheduled?: boolean; threadCount?: number;
}
export interface Folders { folders: { id: string; count: number; unread: number }[]; labels: { name: string; count: number; unread: number }[]; starred: number; unread: number }
export interface Init { to?: string[]; cc?: string[]; bcc?: string[]; subject?: string; body?: string; replyTo?: string; attach?: string[]; fromLetters?: string[] }
/** One line of the list: a letter, or several letters of one thread in the same place. */
export interface Line { id: string; ids: string[]; letter: Letter; unread: boolean; starred: boolean; count: number }
export interface Rule { id: string; field: 'from' | 'subject' | 'body'; has: string; then: { label?: string; star?: boolean; archive?: boolean; read?: boolean }; off?: boolean }
export interface Template { id: string; name: string; subject: string; body: string }

export const PLACES: [string, string, string][] = [['inbox', 'Inbox', 'inbox'], ['starred', 'Starred', 'star'], ['drafts', 'Drafts', 'draft'], ['outbox', 'Leaving soon', 'outbox'], ['sent', 'Sent', 'send'], ['archive', 'Archive', 'archive'], ['trash', 'Trash', 'trash']];
export const TONES: Tone[] = ['sky', 'moss', 'plum', 'rust', 'teal', 'rose', 'brass', 'ink'];
export const labelTone = (name: string, set: Record<string, Tone>): Tone => set[name] ?? TONES[[...name].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7) % TONES.length];
export const nameList = (l: Person[], me: string) => l.map((p) => (p.id === me ? 'me' : p.displayName)).join(', ');
export const titleOf = (l: { subject: string }) => l.subject || 'Without a subject';
export const fileUrl = (id: string, download = false) => `/api/post/files/${id}${download ? '?download' : ''}`;
export const isPicture = (f: Enclosure) => /^image\/(png|jpe?g|gif|webp|avif|bmp)$/.test(f.mime ?? '');
export const enclosureIcon = (f: Enclosure) => { const m = f.mime ?? ''; const e = /\.[^.]+$/.exec(f.name)?.[0].toLowerCase() ?? ''; return m.startsWith('image/') ? 'file-image' : m.startsWith('audio/') ? 'file-audio' : m.startsWith('video/') ? 'file-video' : e === '.pdf' ? 'file-pdf' : /^\.(zip|gz|tar)$/.test(e) ? 'file-zip' : /^\.(csv|xlsx|sheet)$/.test(e) ? 'file-sheet' : /^\.(md|txt|doc|docx)$/.test(e) ? 'file-text' : 'file'; };
export const when = (t: number) => formatWhen(t);
/** "today at 18:00", "tomorrow at 8:00", "Mon 4 Jan at 8:00" */
export const leaves = (t: number) => { const s = formatWhen(t); if (dayKey(t) === dayKey()) return `today at ${s}`; return s.startsWith('Tomorrow') ? s.replace('Tomorrow', 'tomorrow at') : `${s} at ${formatTime(t)}`; };
/** Names, user names or ids: whatever an app gives. */
export function findPeople(list: unknown, users: User[]): { ids: string[]; lost: string[] } {
  const ids: string[] = []; const lost: string[] = []; for (const x of Array.isArray(list) ? list : typeof list === 'string' ? list.split(/[,;]/) : []) { const s = String(x?.id ?? x ?? '').trim(); if (!s) continue; const l = s.replace(/^@/, '').toLowerCase(); const u = users.find((v) => v.id === s) ?? users.find((v) => v.username.toLowerCase() === l) ?? users.find((v) => v.displayName.toLowerCase() === l); if (u) ids.push(u.id); else lost.push(s); }
  return { ids: [...new Set(ids)], lost };
}
/** The server knows moments, a person writes days: `after:2026-12-01` is that day's beginning here. */
export const forServer = (q: string) => q.replace(/(^|\s)(before|after):(\d{4}-\d\d?-\d\d?|today|yesterday)(?=\s|$)/gi, (m, sp, op, d) => { const x = /^\d/.test(d) ? fromDayKey(d) : new Date(new Date().setHours(0, 0, 0, 0) - (/^y/i.test(d) ? 86400000 : 0)); return Number.isNaN(+x) ? m : `${sp}${op}:${+x}`; });
export const bulk = (ids: string[], op: string, label?: string) => api.post('post/bulk', { ids, op, label });
export const openEnclosure = async (f: Enclosure) => { try { const { node } = await api.post(`post/files/${f.id}/save`); os.toast(`${node.name} is in your Downloads`); os.openFile(node); } catch (e) { os.fail(e, 'The file could not be opened.'); } };
export const saveEnclosure = async (f: Enclosure) => { try { const { node } = await api.post(`post/files/${f.id}/save`); os.toast(`Saved ${node.name} in Downloads`, { action: { label: 'Show', run: () => os.open('files', { folderId: node.parentId, selectId: node.id }) } }); } catch (e) { os.fail(e, 'The file was not saved.'); } };
/** Saving a draft that is still under way: whoever opens it next waits for it. */
export const under = { way: Promise.resolve() as Promise<any> };

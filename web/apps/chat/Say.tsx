import { Fragment, type ReactNode } from 'react';
import type { User } from '@rt/sdk';
// What people type in a chat: a few signs become formatting, addresses become links, @names stand out. Everything else is plain text.
const PART = /(`[^`\n]+`)|(\*\*[^\s*](?:[^*\n]*[^\s*])?\*\*)|(~~[^\s~](?:[^~\n]*[^\s~])?~~)|((?<![\p{L}\p{N}*])\*[^\s*](?:[^*\n]*[^\s*])?\*(?![\p{L}\p{N}*])|(?<![\p{L}\p{N}_])_[^\s_](?:[^_\n]*[^\s_])?_(?![\p{L}\p{N}_]))|(https?:\/\/[^\s<>"]+)|((?<![\p{L}\p{N}._-])@[\p{L}\p{N}][\p{L}\p{N}._-]*)/gu;
function inline(text: string, users: User[], me: string, depth = 0): ReactNode[] {
  const out: ReactNode[] = []; let at = 0; let k = 0;
  for (const m of text.matchAll(PART)) {
    const i = m.index!; let s = m[0]; let node: ReactNode = null;
    if (m[1]) node = <code>{s.slice(1, -1)}</code>; else if (m[2] && depth < 3) node = <strong>{inline(s.slice(2, -2), users, me, depth + 1)}</strong>; else if (m[3] && depth < 3) node = <s>{inline(s.slice(2, -2), users, me, depth + 1)}</s>; else if (m[4] && depth < 3) node = <em>{inline(s.slice(1, -1), users, me, depth + 1)}</em>;
    else if (m[5]) { s = s.replace(/[.,;:!?'"]+$/, ''); while (s.endsWith(')') && (s.match(/\)/g) ?? []).length > (s.match(/\(/g) ?? []).length) s = s.slice(0, -1); node = <a href={s} target="_blank" rel="noopener noreferrer">{s}</a>; }
    else if (m[6]) { let n = s.slice(1); let u; while (n && !(u = users.find((x) => x.username.toLowerCase() === n.toLowerCase()))) { if (!/[._-]$/.test(n)) break; n = n.slice(0, -1); } if (u) { s = `@${n}`; node = <b className={u.id === me ? 'chat-at is-me' : 'chat-at'} title={u.displayName}>@{u.displayName}</b>; } }
    if (!node) continue; if (i > at) out.push(text.slice(at, i)); out.push(<Fragment key={k++}>{node}</Fragment>); at = i + s.length;
  }
  if (at < text.length) out.push(text.slice(at)); return out;
}
const small = /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|\s){1,12}$/u;
export function Say({ text, users, me }: { text: string; users: User[]; me: string }) {
  if (small.test(text) && /\p{Extended_Pictographic}/u.test(text)) return <div className="chat-text is-big">{text}</div>;
  const parts = text.split(/^```[^\n]*\n([\s\S]*?)\n?```\s*$/m);
  return <div className="chat-text">{parts.map((p, i) => { if (i % 2) return <pre key={i}>{p}</pre>; const t = p.replace(/^\n|\n$/g, ''); if (!t) return null; const rows: { q: boolean; l: string[] }[] = []; for (const l of t.split('\n')) { const q = /^>\s?/.test(l); const last = rows[rows.length - 1]; const v = q ? l.replace(/^>\s?/, '') : l; if (last?.q === q) last.l.push(v); else rows.push({ q, l: [v] }); } return rows.map((r, j) => (r.q ? <blockquote key={`${i}-${j}`}>{inline(r.l.join('\n'), users, me)}</blockquote> : <p key={`${i}-${j}`}>{inline(r.l.join('\n'), users, me)}</p>)); })}</div>;
}
export const SIGNS = ['👍', '❤️', '😂', '🎉', '😮', '🙏'];
export const ALL_SIGNS = ['👍', '👎', '👏', '🙌', '🙏', '💪', '👋', '🤝', '✌️', '👌', '🤞', '👀', '😀', '😄', '😂', '🤣', '😊', '😉', '😍', '😘', '😎', '🤔', '😐', '🙄', '😮', '😴', '😅', '😢', '😭', '😡', '🥳', '🤯', '🤷', '🤦', '❤️', '💚', '💙', '💛', '💔', '🔥', '✨', '⭐', '🎉', '🎁', '🎂', '🌹', '🌻', '🌱', '☀️', '🌧️', '❄️', '☕', '🍰', '🍕', '🍎', '🍷', '✅', '❌', '❗', '❓', '💡', '📌', '📎', '🚀'];

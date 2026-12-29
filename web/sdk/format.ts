// Dates and sizes, always in the person's own time zone and language.
const lang = undefined;
const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(lang, o);
const time = f({ hour: 'numeric', minute: '2-digit' }); const day = f({ weekday: 'short', day: 'numeric', month: 'short' }); const full = f({ day: 'numeric', month: 'long', year: 'numeric' }); const long = f({ weekday: 'long', day: 'numeric', month: 'long' });
const pad = (n: number) => String(n).padStart(2, '0');
/** Local date as YYYY-MM-DD. */
export const dayKey = (d: Date | number = new Date()) => { const x = new Date(d); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
export const fromDayKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const timeKey = (d: Date | number = new Date()) => { const x = new Date(d); return `${pad(x.getHours())}:${pad(x.getMinutes())}`; };
export const addDays = (d: Date | number, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const formatTime = (d: Date | number) => time.format(d); export const formatDay = (d: Date | number) => day.format(d); export const formatDate = (d: Date | number) => full.format(d); export const formatLongDay = (d: Date | number) => long.format(d);
/** "14:02", "Yesterday 14:02", "Mon 3 Mar", "3 March 2025" */
export function formatWhen(d: number | Date) { const t = +new Date(d); const k = dayKey(t); const n = new Date(); if (k === dayKey(n)) return time.format(t); if (k === dayKey(addDays(n, -1))) return `Yesterday ${time.format(t)}`; if (k === dayKey(addDays(n, 1))) return `Tomorrow ${time.format(t)}`; return new Date(t).getFullYear() === n.getFullYear() ? day.format(t) : full.format(t); }
export function formatAgo(t: number) { const s = Math.round((Date.now() - t) / 1000); if (s < 45) return 'just now'; if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`; if (s < 86400) return `${Math.round(s / 3600)} h ago`; return formatWhen(t); }
export function formatSize(b: number) { if (b < 1000) return `${b} B`; const u = ['kB', 'MB', 'GB', 'TB']; let i = -1; do { b /= 1000; i++; } while (b >= 999.5 && i < 3); return `${b < 10 ? b.toFixed(1) : Math.round(b)} ${u[i]}`; }
export function formatSpan(sec: number) { sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600); const m = Math.floor((sec % 3600) / 60); const s = sec % 60; return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`; }
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const stem = (name: string) => name.replace(/\.[^.]+$/, ''); export const ending = (name: string) => (/\.[^.]+$/.exec(name)?.[0] || '').toLowerCase();
/** The next sensible moment for something new: the next full or half hour, never in the past. */
export function nextSlot(base = new Date(), stepMin = 30) { const x = new Date(base); x.setSeconds(0, 0); x.setMinutes(Math.ceil((x.getMinutes() + 1) / stepMin) * stepMin); return x; }

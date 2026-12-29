import { formatTime } from '@rt/sdk';
import { dateOf, daysBetween, keyOf, type T } from './logic';
const f = (o: Intl.DateTimeFormatOptions) => { const x = new Intl.DateTimeFormat(undefined, o); return (k: string) => x.format(dateOf(k)); };
const weekday = f({ weekday: 'long' }); const short = f({ weekday: 'short' }); const dm = f({ day: 'numeric', month: 'short' }); const dmy = f({ day: 'numeric', month: 'short', year: 'numeric' }); const long = f({ day: 'numeric', month: 'long' }); const wlong = f({ weekday: 'long', day: 'numeric', month: 'long' }); const month = f({ month: 'long' }); const monthYear = f({ month: 'long', year: 'numeric' });
export const today = () => keyOf(new Date());
const year = (k: string) => k.slice(0, 4) !== today().slice(0, 4);
/** Today, Tomorrow, Friday, 3 Mar */
export function dayName(k: string): string { const n = daysBetween(today(), k); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n > 1 && n < 7 ? weekday(k) : year(k) && Math.abs(n) > 60 ? dmy(k) : dm(k); }
export const inWords = (k: string) => { const n = daysBetween(today(), k); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n > 1 && n < 7 ? `on ${weekday(k)}` : `on ${year(k) ? dmy(k) : dm(k)}`; };
export const longDay = wlong; export const shortWeekday = short; export const dayMonth = dm;
export const names = { day: (k: string) => { const n = daysBetween(today(), k); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : weekday(k); }, sub: (k: string) => (year(k) ? f({ day: 'numeric', month: 'long', year: 'numeric' })(k) : long(k)), month: (k: string) => (year(k) ? monthYear(k) : month(k)) };
export const clock = (t: string) => formatTime(new Date(2024, 0, 1, +t.slice(0, 2), +t.slice(3)));
/** "Tomorrow 9:00", or only the time when the day is clear from the heading */
export const whenOf = (t: Pick<T, 'due' | 'time'>, noDay = false) => (t.due ? [noDay ? '' : dayName(t.due), t.time ? clock(t.time) : ''].filter(Boolean).join(' ') : '');
export const monthFirst = (() => { const p = new Intl.DateTimeFormat().formatToParts(new Date()).map((x) => x.type); return p.indexOf('month') < p.indexOf('day'); })();
export const REMIND = (timed: boolean) => (timed ? [[-1, 'No reminder'], [0, 'At the time'], [10, '10 minutes before'], [30, '30 minutes before'], [60, '1 hour before'], [1440, 'The day before']] : [[-1, 'No reminder'], [0, 'That day at 9:00'], [1440, 'The day before at 9:00'], [10080, 'A week before']]) as [number, string][];

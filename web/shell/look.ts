// Light, accent colour, desk finish and text size.
import { useEffect } from 'react';
import { useSetting } from '../sdk/data';
export const FINISHES: { id: string; name: string; day: string; lamp: string; cabinet: [string, string]; cabinetLamp: [string, string] }[] = [
  { id: 'blotter', name: 'Blotter pink', day: '#E8B4B4', lamp: '#33232B', cabinet: ['#1F4A41', '#2C6156'], cabinetLamp: ['#13302B', '#1C433B'] },
  { id: 'baize', name: 'Billiard green', day: '#5E9A7C', lamp: '#18332A', cabinet: ['#4A2A21', '#65402F'], cabinetLamp: ['#2B1A15', '#40281F'] },
  { id: 'carbon', name: 'Carbon violet', day: '#A9A3D6', lamp: '#25213F', cabinet: ['#2B2756', '#3E3975'], cabinetLamp: ['#1A1836', '#2A2750'] },
  { id: 'manila', name: 'Manila', day: '#E7CF97', lamp: '#352B17', cabinet: ['#23405C', '#345877'], cabinetLamp: ['#142637', '#203B52'] },
  { id: 'slate', name: 'Slate', day: '#9DB0BA', lamp: '#1B262C', cabinet: ['#2A363D', '#3E4E57'], cabinetLamp: ['#161E22', '#263238'] },
  { id: 'airmail', name: 'Airmail blue', day: '#A8CBE3', lamp: '#17293A', cabinet: ['#7A2331', '#98394A'], cabinetLamp: ['#451520', '#5F2430'] },
];
export const ACCENTS = [['ink', '#24418E', '#9DB5FF'], ['moss', '#1F6B4A', '#7FD3A8'], ['plum', '#7A2F78', '#E3A3E0'], ['rust', '#A33A1C', '#FFAA8C'], ['teal', '#0E6470', '#7CD0DC'], ['graphite', '#3A4352', '#C3CCD8']] as const;
const lum = (h: string) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
export const contrast = (a: string, b: string) => { const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** Black or white, whichever reads better on this colour. */
export const readable = (bg: string) => (contrast(bg, '#FFFFFF') >= contrast(bg, '#10151F') ? '#FFFFFF' : '#10151F');
const mix = (h: string, to: string, t: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - t) + parseInt(to.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')}`;
/** Moves a colour until it can be read as text on the paper. */
const legible = (h: string, paper: string, dark: boolean) => { let c = h; for (let i = 0; i < 12 && contrast(c, paper) < 4.5; i++) c = mix(c, dark ? '#FFFFFF' : '#000000', 0.12); return c; };
export interface OwnFinish { desk: string; cabinet: string }
export interface Look { light?: string; accent?: string; finish?: string; scale?: number; motion?: string; contrast?: string; lampHours?: [string, string]; ownFinish?: OwnFinish }
export const LAMP_HOURS: [string, string] = ['19:00', '07:00'];
export const OWN_FINISH: OwnFinish = { desk: '#C9D3A4', cabinet: '#4B3A5E' };
const HEX = /^#[0-9a-f]{6}$/i;
/** Is it lamplight now? "hours" goes by this device's clock, also across midnight. */
export function isLamp(l: Look, at = new Date()) {
  if (l.light === 'lamp') return true; if (l.light === 'auto') return matchMedia('(prefers-color-scheme: dark)').matches; if (l.light !== 'hours') return false;
  const [from, to] = l.lampHours || LAMP_HOURS; const t = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`; return from === to ? false : from < to ? t >= from && t < to : t >= from || t < to;
}
/** The colours of a finish. A person's own colours are moved until the writing on them can be read. */
export function finishColours(l: Look, dark: boolean): { desk: string; cabinet: string; cabinet2: string } {
  if (l.finish === 'own') {
    const o = l.ownFinish || OWN_FINISH; let d = HEX.test(o.desk) ? o.desk : OWN_FINISH.desk; let c = HEX.test(o.cabinet) ? o.cabinet : OWN_FINISH.cabinet;
    if (dark) { d = mix(d, '#000000', 0.72); c = mix(c, '#000000', 0.45); } else for (let i = 0; i < 14 && contrast(d, '#1A2338') < 4.6; i++) d = mix(d, '#FFFFFF', 0.12);
    for (let i = 0; i < 14 && contrast(mix(c, '#FFFFFF', 0.12), '#C5D8D1') < 4.6; i++) c = mix(c, '#000000', 0.12);
    return { desk: d, cabinet: c, cabinet2: mix(c, '#FFFFFF', 0.12) };
  }
  const f = FINISHES.find((x) => x.id === l.finish) || FINISHES[0]; const cab = dark ? f.cabinetLamp : f.cabinet; return { desk: dark ? f.lamp : f.day, cabinet: cab[0], cabinet2: cab[1] };
}
export function accentOf(l: Look, dark: boolean) { const named = ACCENTS.find((a) => a[0] === (l.accent || 'ink')); const raw = named ? named[dark ? 2 : 1] : HEX.test(l.accent || '') ? l.accent! : ACCENTS[0][dark ? 2 : 1]; return legible(raw, dark ? '#1D2226' : '#FCFCFA', dark); }
export function applyLook(l: Look) {
  const e = document.documentElement; const dark = isLamp(l); e.dataset.light = dark ? 'lamp' : 'day'; const f = finishColours(l, dark);
  e.style.setProperty('--desk', f.desk); e.style.setProperty('--cabinet', f.cabinet); e.style.setProperty('--cabinet-2', f.cabinet2);
  const acc = accentOf(l, dark);
  e.style.setProperty('--accent', acc); e.style.setProperty('--on-accent', readable(acc)); e.style.setProperty('--accent-soft', `color-mix(in srgb, ${acc} ${dark ? 24 : 14}%, var(--paper))`);
  const scale = Number(l.scale); e.style.setProperty('--scale', String(scale >= 0.8 && scale <= 1.6 ? scale : 1)); e.dataset.motion = l.motion || 'full'; e.dataset.contrast = l.contrast || 'normal';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', f.cabinet);
}
export function useLook() {
  const [light] = useSetting('desk.light', 'day'); const [accent] = useSetting('desk.accent', 'ink'); const [finish] = useSetting('desk.finish', 'blotter'); const [scale] = useSetting('desk.scale', 1); const [motion] = useSetting('desk.motion', 'full');
  const [contrastMode] = useSetting('desk.contrast', 'normal'); const [lampHours] = useSetting('desk.lampHours', LAMP_HOURS); const [ownFinish] = useSetting('desk.ownFinish', OWN_FINISH);
  useEffect(() => {
    const go = () => applyLook({ light, accent, finish, scale, motion, contrast: contrastMode, lampHours, ownFinish }); go();
    const m = matchMedia('(prefers-color-scheme: dark)'); m.addEventListener('change', go); const t = light === 'hours' ? setInterval(go, 15000) : 0;
    return () => { m.removeEventListener('change', go); clearInterval(t); };
  }, [light, accent, finish, scale, motion, contrastMode, lampHours, ownFinish]);
  return { light, accent, finish, scale, motion };
}

// Ctrl+K: apps, new things, open windows, files, tasks, events, letters, sums and desk commands.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@rt/kit';
import { api, files, os, setSetting, getSetting, formatWhen } from '@rt/sdk';
import * as D from './state';
import { signOut } from './Desk';

export interface Hit { key: string; group: string; title: string; detail?: string; icon: string; app?: string; tone?: string; run: () => void }
/** Small safe calculator for the search box: + - * / ^ % ( ) and a few functions. */
export function sum(src: string): number | null {
  const s = src.replace(/^=/, '').replace(/,(?=\d{3}\b)/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').toLowerCase(); let i = 0; if (!/\d/.test(s) || !/[-+*/^%(]/.test(s)) return null;
  const ws = () => { while (s[i] === ' ') i++; }; const fns: any = { sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, ln: Math.log, log: Math.log10, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil };
  const atom = (): number => { ws(); if (s[i] === '-') { i++; return -power(); } if (s[i] === '+') { i++; return power(); } if (s[i] === '(') { i++; const v = add(); ws(); if (s[i] !== ')') throw 0; i++; return v; } const n = /^\d*\.?\d+(e[+-]?\d+)?/.exec(s.slice(i)); if (n) { i += n[0].length; return Number(n[0]); } const f = /^[a-z]+/.exec(s.slice(i)); if (f) { i += f[0].length; if (f[0] === 'pi') return Math.PI; ws(); if (fns[f[0]] && s[i] === '(') { i++; const v = add(); ws(); if (s[i] !== ')') throw 0; i++; return fns[f[0]](v); } } throw 0; };
  const post = (): number => { let v = atom(); ws(); while (s[i] === '%' && !/^\s*[\d(]/.test(s.slice(i + 1))) { v /= 100; i++; ws(); } return v; };
  const power = (): number => { const b = post(); ws(); if (s[i] === '^') { i++; return b ** power(); } return b; };
  const mul = (): number => { let v = power(); for (;;) { ws(); if (s[i] === '*') { i++; v *= power(); } else if (s[i] === '/') { i++; v /= power(); } else if (s[i] === '%') { i++; v %= power(); } else return v; } };
  const add = (): number => { let v = mul(); for (;;) { ws(); if (s[i] === '+') { i++; v += mul(); } else if (s[i] === '-') { i++; v -= mul(); } else return v; } };
  try { const v = add(); ws(); return i === s.length && Number.isFinite(v) ? Number(v.toPrecision(12)) : null; } catch { return null; }
}
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const score = (text: string, q: string) => { const t = fold(text); if (t === q) return 100; if (t.startsWith(q)) return 80; if (t.split(/[\s-]+/).some((w) => w.startsWith(q))) return 60; if (t.includes(q)) return 40; let i = 0; for (const c of t) if (c === q[i]) i++; return i === q.length && q.length > 2 ? 10 : 0; };

export function Find({ close, lock }: { close: () => void; lock: () => void }) {
  const [q, setQ] = useState(''); const [more, setMore] = useState<Hit[]>([]); const [recent, setRecent] = useState<Hit[]>([]); const [at, setAt] = useState(0); const [wait, setWait] = useState(false); const n = useRef(0); const list = useRef<HTMLDivElement>(null); const box = useRef<HTMLDivElement>(null);
  const fileHit = (f: any, group: string): Hit => ({ key: `f${f.id}`, group, title: f.name, detail: f.snippet ? f.snippet.replace(/[\u0001\u0002]/g, '') : `${f.path.slice(0, f.path.lastIndexOf('/')) || 'Cabinet'}, ${formatWhen(f.modifiedAt)}`, icon: f.kind === 'folder' ? 'folder' : D.appsFor(f)[0]?.icon || 'file', run: () => os.openFile(f) });
  useEffect(() => { files.recent(6).then((l) => setRecent(l.map((f) => fileHit(f, 'Lately'))), () => {}); }, []);
  useEffect(() => { const my = ++n.current; const t = q.trim(); if (t.length < 2) { setMore([]); setWait(false); return; } setWait(true); const h = setTimeout(async () => { try { const r = await api.get(`search?q=${encodeURIComponent(t)}&limit=30`); if (my !== n.current) return; setMore(r.groups.flatMap((g: any) => g.items.map((x: any, i: number) => ({ key: `${g.type}${i}${x.title}`, group: g.label, title: x.title, detail: x.detail, icon: x.icon || D.appById.get(x.app)?.icon || 'file', run: () => (x.app === 'file' || x.args?.node ? os.openFile(x.args.node) : D.open(x.app, x.args || {})) })))); } catch { if (my === n.current) setMore([]); } finally { if (my === n.current) setWait(false); } }, 130); return () => clearTimeout(h); }, [q]);
  const hits = useMemo(() => {
    const t = fold(q.trim()); const out: Hit[] = []; const apps = D.allApps(); const dark = getSetting<string>('desk.light', 'day') === 'lamp';
    const app = (m: any): Hit => ({ key: `a${m.id}`, group: 'Apps', title: m.name, detail: m.blurb, icon: m.icon, app: m.id, tone: m.tone, run: () => D.open(m.id) });
    if (!t) { const used = [...new Set([...D.get().wins].sort((a, b) => b.z - a.z).map((w) => w.app))]; return [...recent, ...[...used.map((i) => D.appById.get(i)!), ...apps.filter((a) => D.pins().includes(a.id) && !used.includes(a.id))].slice(0, 7).map(app)]; }
    const v = sum(q.trim()); if (v !== null) out.push({ key: 'sum', group: 'Sum', title: String(v), detail: 'Press Enter to copy', icon: 'calculator', run: () => { os.copy(String(v)); os.toast(`Copied ${v}`); } });
    out.push(...apps.map((m) => ({ m, s: Math.max(score(m.name, t), ...(m.keywords || []).map((k) => score(k, t) - 15), score(m.blurb, t) >= 60 ? 30 : 0) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 6).map((x) => app(x.m)));
    out.push(...apps.filter((m) => m.creates).map((m) => ({ m, s: score(m.creates!.label, t) })).filter((x) => x.s >= 40).slice(0, 4).map(({ m }) => ({ key: `n${m.id}`, group: 'Start something', title: m.creates!.label, icon: m.icon, tone: m.tone, run: () => D.open(m.id, m.creates!.args) })));
    out.push(...D.get().wins.filter((w) => w.title !== D.appById.get(w.app)?.name && score(w.title, t) >= 40).slice(0, 4).map((w) => ({ key: `w${w.id}`, group: 'On the desk', title: w.title, detail: D.get().drawers.find((d) => d.id === w.drawer)?.name, icon: D.appById.get(w.app)!.icon, run: () => D.focus(w.id) })));
    const cmd: Omit<Hit, 'group'>[] = [{ key: 'lock', title: 'Pull down the lid', detail: 'Lock the desk', icon: 'lid', run: lock }, { key: 'light', title: dark ? 'Daylight' : 'Lamplight', detail: dark ? 'Switch to the light look' : 'Switch to the dark look', icon: dark ? 'sun' : 'lamp', run: () => setSetting('desk.light', dark ? 'day' : 'lamp') }, { key: 'drawer', title: 'New drawer', detail: 'A fresh workspace', icon: 'drawer', run: () => { D.addDrawer(); } }, { key: 'out', title: 'Sign out', icon: 'key', run: signOut }, ...D.get().drawers.map((d) => ({ key: `d${d.id}`, title: `Go to ${d.name}`, detail: 'Drawer', icon: 'drawer', run: () => D.goDrawer(d.id) }))];
    const words: any = { lock: 'lock', light: 'dark mode light theme night', out: 'log out logout', drawer: 'workspace desktop' }; const fits = cmd.filter((c) => score(c.title, t) >= 40 || (words[c.key] || '').split(' ').some((w: string) => w.startsWith(t))).map((c) => ({ ...c, group: 'Desk' }));
    // A desk command that begins with what was typed comes before apps that only mention it.
    const best = Math.max(0, ...apps.map((m) => score(m.name, t))); if (t.length > 2 && best < 80 && fits.some((c) => score(c.title, t) >= 80)) out.unshift(...fits.filter((c) => score(c.title, t) >= 80)); out.push(...fits.filter((c) => !out.some((o) => o.key === c.key)));
    return [...out, ...more];
  }, [q, more, recent]);
  useEffect(() => { setAt(0); }, [q]); useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }, [at]);
  const go = (h?: Hit) => { if (!h) return; close(); h.run(); };
  const key = (e: React.KeyboardEvent) => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt((a) => (hits.length ? (a + 1) % hits.length : 0)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => (hits.length ? (a - 1 + hits.length) % hits.length : 0)); } else if (e.key === 'Enter') { e.preventDefault(); go(hits[at]); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (q) setQ(''); else close(); } };
  let last = '';
  return <div className="rt-find-back" onPointerDown={(e) => { if (!box.current?.contains(e.target as Node)) close(); }}><div className="rt-find" ref={box} role="dialog" aria-label="Find anything" onKeyDown={key}>
    <div className="rt-find-box"><Icon name="search" /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an app, a file, a word in a note, or type a sum" role="combobox" aria-expanded aria-controls="rt-find-list" aria-activedescendant={hits[at] ? `h-${at}` : undefined} aria-label="Find anything" spellCheck={false} />{wait && <span className="rt-spin" />}</div>
    <div id="rt-find-list" ref={list} role="listbox" className="rt-find-list">{hits.map((h, i) => { const head = h.group !== last ? h.group : null; last = h.group; return <div key={h.key + i}>{head && <h3>{head}</h3>}<div role="option" id={`h-${i}`} aria-selected={i === at} data-app={h.app} onPointerMove={() => at !== i && setAt(i)} onClick={() => go(h)}><span className="rt-find-icon" style={h.tone ? ({ '--tone': `var(--tone-${h.tone})` } as any) : undefined}><Icon name={h.icon as any} size={18} /></span><b>{h.title}</b>{h.detail && <small>{h.detail}</small>}</div></div>; })}{!hits.length && !wait && <p className="rt-find-none">Nothing called “{q.trim()}”. Try fewer letters or another word.</p>}</div>
  </div></div>;
}

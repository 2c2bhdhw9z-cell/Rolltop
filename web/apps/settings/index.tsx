import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Avatar, Icon, IconButton, SearchField, cx } from '@rt/kit';
import { useKeys, useMe, type AppProps } from '@rt/sdk';
import { ALIAS, GROUPS, INDEX, PAGES, type PageId } from './pages';
import { Nav } from './parts';
import { Look } from './pages/Look';
import { Drawers, Holes, Notices, Opening } from './pages/Desk';
import { LidPage, Memory, You } from './pages/You';
import { About, Storage, Take } from './pages/Data';
import './style.css';

const BODY: Record<PageId, React.ComponentType> = { look: Look, holes: Holes, drawers: Drawers, notices: Notices, opening: Opening, you: You, lid: LidPage, memory: Memory, storage: Storage, data: Take, about: About };
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const search = (q: string) => { const w = fold(q).split(/\s+/).filter(Boolean); if (!w.length) return []; return INDEX.map((x) => { const t = fold(x.title); const all = `${t} ${x.words} ${fold(PAGES.find((p) => p.id === x.page)!.name)}`; return { ...x, score: w.every((k) => all.includes(k)) ? (t.startsWith(w[0]) ? 3 : t.includes(w[0]) ? 2 : new RegExp(`\\b${w[0].replace(/[^\p{L}\p{N}]/gu, '')}`, 'u').test(x.words) ? 1 : 0.5) : 0 }; }).filter((x) => x.score).sort((a, b) => b.score - a.score); };

export default function Settings({ win, args }: AppProps) {
  const me = useMe(); const narrow = win.width < 620; const first = useRef(true); const box = useRef<HTMLDivElement>(null); const finder = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState<PageId | null>(() => (win.state.page !== undefined ? win.state.page : ALIAS[args.page] || null)); const [q, setQ] = useState(''); const [at, setAt] = useState(0); const [flash, setFlash] = useState<string | null>(null);
  const shown: PageId | null = page && BODY[page] ? page : narrow ? null : 'look'; const info = PAGES.find((p) => p.id === shown); const hits = useMemo(() => search(q), [q]);
  const go = useCallback((p: PageId | null, id?: string) => { setPage(p); win.setState({ page: p }); setFlash(null); if (id) setTimeout(() => { setFlash(id); box.current?.querySelector(`[data-set="${id}"]`)?.scrollIntoView({ block: 'center' }); }, 60); else box.current?.scrollTo(0, 0); }, [win.id]);
  useEffect(() => { if (first.current) { first.current = false; if (win.state.page === undefined && args.at) go(ALIAS[args.page] || null, args.at); return; } const p = ALIAS[args.page]; if (p) { setQ(''); go(p, args.at); } }, [args]);
  useEffect(() => { win.setTitle(info ? `Settings: ${info.name}` : 'Settings'); }, [info?.id]);
  useEffect(() => { if (!flash) return; const t = setTimeout(() => setFlash(null), 2400); return () => clearTimeout(t); }, [flash]);
  useEffect(() => { setAt(0); }, [q]);
  useKeys(win, { 'mod+f': () => { finder.current?.querySelector('input')?.focus(); }, '/': () => { finder.current?.querySelector('input')?.focus(); } });
  const pick = (h: (typeof hits)[number]) => { setQ(''); go(h.page, h.id); };
  const nav = useMemo(() => ({ go, flash, narrow }), [go, flash, narrow]); const Body = shown ? BODY[shown] : null;
  const side = <nav className="set-side" aria-label="Settings">
    <div ref={finder} className="set-find"><SearchField value={q} onChange={setQ} placeholder="Find a setting" onKeyDown={(e) => { if (!hits.length) return; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((n) => (n + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length); } else if (e.key === 'Enter') { e.preventDefault(); pick(hits[at] || hits[0]); } }} /></div>
    <div className="set-side-list">{q.trim() ? (hits.length ? <ul className="set-hits" aria-label="Settings found">{hits.map((h, i) => <li key={h.id}><button type="button" className={cx(i === at && 'is-at')} onPointerMove={() => setAt(i)} onClick={() => pick(h)}><b>{h.title}</b><small>{PAGES.find((p) => p.id === h.page)!.name}</small></button></li>)}</ul> : <p className="set-side-none">No setting matches “{q.trim()}”.</p>)
      : GROUPS.map((g) => <section key={g.name}><h2>{g.name}</h2>{g.pages.map((p) => <button type="button" key={p.id} className={cx('set-front', shown === p.id && 'is-open')} aria-current={shown === p.id ? 'page' : undefined} onClick={() => go(p.id)}>{p.id === 'you' ? <Avatar user={me} size={20} /> : <Icon name={p.icon} size={20} />}<span>{p.name}{narrow && <small>{p.blurb}</small>}</span>{narrow && <Icon name="chevron-right" size={16} />}</button>)}</section>)}</div>
  </nav>;
  return <Nav.Provider value={nav}><div className={cx('app-settings', narrow && 'is-narrow')}>
    {(!narrow || !shown) && side}
    {shown && Body && <main className="set-main"><header className="set-head">{narrow && <IconButton icon="chevron-left" label="All settings" onClick={() => go(null)} />}<h1>{info!.name}</h1></header><div className="set-page" ref={box} key={shown}><div className="set-page-in"><Body /></div></div></main>}
  </div></Nav.Provider>;
}

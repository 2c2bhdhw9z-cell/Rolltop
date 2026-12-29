// The slatted lid: signing in, creating an account, and the lock.
import { useEffect, useRef, useState } from 'react';
import { Avatar, Button, Icon } from '@rt/kit';
import { request } from '../sdk/core';
import { formatLongDay, formatTime } from '../sdk/format';
import type { User } from '../sdk/types';

export function Slats({ children, state }: { children?: any; state: 'down' | 'up' | 'falling' | 'rising' }) {
  return <div className={`rt-lid is-${state}`} aria-hidden={state === 'up'}><div className="rt-slats">{Array.from({ length: 26 }, (_, i) => <i key={i} />)}</div><div className="rt-lid-foot"><span className="rt-lid-pull" /></div>{children}</div>;
}
export const useClock = () => { const [t, set] = useState(() => new Date()); useEffect(() => { const i = setInterval(() => set(new Date()), 1000); return () => clearInterval(i); }, []); return t; };

export function Lid({ mode, user, demo, onIn, onRetry }: { mode: 'out' | 'locked' | 'offline'; user?: User; demo?: boolean; onIn?: (u: User, fresh?: boolean) => void; onRetry?: () => void }) {
  return <Slats state="down"><main className="rt-plate">{mode === 'locked' ? <Locked user={user!} onIn={onIn!} /> : mode === 'offline' ? <div className="rt-plate-in"><h1>The desk cannot be reached</h1><p>Check that Rolltop is running and that you are connected, then try again.</p><Button variant="primary" onClick={onRetry}>Try again</Button></div> : <SignIn demo={demo} onIn={onIn!} />}</main></Slats>;
}
function Locked({ user, onIn }: { user: User; onIn: (u: User) => void }) {
  const [pw, setPw] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false); const now = useClock(); const box = useRef<HTMLInputElement>(null);
  const go = async (e: any) => { e.preventDefault(); if (!pw || busy) return; setBusy(true); try { await request('POST', '/api/auth/unlock', { password: pw }); onIn(user); } catch (x: any) { setMsg(x.message); setPw(''); setBusy(false); box.current?.focus(); } };
  const out = async () => { await request('POST', '/api/auth/logout', {}).catch(() => {}); location.replace('/'); };
  return <form className="rt-plate-in" onSubmit={go}>
    <p className="rt-lid-time">{formatTime(now)}</p><p className="rt-lid-day">{formatLongDay(now)}</p>
    <div className="rt-lid-who"><Avatar user={user} size={44} /><div><h1>{user.displayName}</h1><p>The lid is down. Your desk is as you left it.</p></div></div>
    <label className="rt-field"><span>Password</span><input ref={box} type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus autoComplete="current-password" aria-invalid={!!msg} /></label>
    {msg && <p className="rt-wrong" role="alert">{msg}</p>}
    <Button variant="primary" type="submit" busy={busy}>Roll up the lid</Button>
    <button type="button" className="rt-textlink" onClick={out}>Sign in as somebody else</button>
  </form>;
}
function SignIn({ demo, onIn }: { demo?: boolean; onIn: (u: User, fresh?: boolean) => void }) {
  const [fresh, setFresh] = useState(false); const [v, set] = useState({ username: '', password: '', displayName: '' }); const [show, setShow] = useState(false); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const field = (k: keyof typeof v) => ({ value: v[k], onChange: (e: any) => { set({ ...v, [k]: e.target.value }); setMsg(''); } });
  const send = async (path: string, body: any) => { setBusy(true); try { const r = await request('POST', `/api/auth/${path}`, body); onIn(r.user, r.fresh); } catch (x: any) { setMsg(x.message); setBusy(false); } };
  const go = (e: any) => { e.preventDefault(); if (busy) return; if (!v.username.trim() || !v.password) { setMsg(v.username.trim() ? 'Type your password.' : 'Type your username.'); return; } send(fresh ? 'register' : 'login', v); };
  return <form className="rt-plate-in" onSubmit={go}>
    <h1 className="rt-wordmark">Rolltop</h1><p>{fresh ? 'A new desk of your own. Nobody else can open it.' : 'Your desk is where you left it.'}</p>
    <label className="rt-field"><span>Username</span><input {...field('username')} autoFocus autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={24} /></label>
    {fresh && <label className="rt-field"><span>Your name (optional)</span><input {...field('displayName')} autoComplete="name" maxLength={60} /></label>}
    <label className="rt-field"><span>Password</span><span className="rt-field-row"><input {...field('password')} type={show ? 'text' : 'password'} autoComplete={fresh ? 'new-password' : 'current-password'} /><button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide the password' : 'Show the password'} title={show ? 'Hide the password' : 'Show the password'}><Icon name={show ? 'eye-off' : 'eye'} /></button></span></label>
    {fresh && !msg && <p className="rt-hint">At least 6 characters. There is no way to recover it, so keep it safe.</p>}
    {msg && <p className="rt-wrong" role="alert">{msg}</p>}
    <Button variant="primary" type="submit" busy={busy}>{fresh ? 'Create account' : 'Sign in'}</Button>
    <button type="button" className="rt-textlink" onClick={() => { setFresh(!fresh); setMsg(''); }}>{fresh ? 'I already have an account' : 'Create an account'}</button>
    {demo && !fresh && <button type="button" className="rt-textlink" disabled={busy} onClick={() => send('login', { username: 'demo', password: 'demo-desk' })}>Try the demo desk</button>}
  </form>;
}

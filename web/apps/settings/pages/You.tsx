// Account, the lid, and what the desk remembers.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Avatar, Badge, Button, Dialog, ErrorState, Icon, Loading, Menu, Select, Slider, TextField, Toggle, clamp } from '@rt/kit';
import { api, files, formatAgo, formatDate, live, modKey, os, plural, useLive, useMe, useSetting, type Tone } from '@rt/sdk';
import { setMe } from '../../../sdk/core';
import { Group, Row } from '../parts';

const TONES: Tone[] = ['moss', 'sky', 'plum', 'rust', 'brass', 'rose', 'teal', 'ink'];
const patchMe = async (b: any) => { const r = await api.patch('me', b); setMe(r.user); return r.user; };

export function You() {
  const me = useMe(); const [name, setName] = useState(me.displayName); const [state, setState] = useState<'' | 'busy' | 'saved'>(''); const [wrong, setWrong] = useState(''); const [crop, setCrop] = useState<Blob | null>(null); const input = useRef<HTMLInputElement>(null); const typing = useRef(false);
  useEffect(() => { if (!typing.current) setName(me.displayName); }, [me.displayName]);
  const keep = async () => { typing.current = false; const v = name.trim(); if (!v) { setWrong('Your name cannot be empty.'); return; } if (v === me.displayName) { setName(v); return; } setState('busy'); try { await patchMe({ displayName: v }); setState('saved'); } catch (e: any) { setState(''); setWrong(e.message); } };
  const latest = useRef(keep); latest.current = keep; useEffect(() => () => { if (typing.current) latest.current(); }, []);
  const colour = async (c: Tone) => { try { await patchMe({ colour: c }); } catch (e) { os.fail(e); } };
  const take = (b: Blob | null | undefined) => { if (!b) return; if (!b.type.startsWith('image/')) { os.toast('That is not a picture.', { tone: 'bad' }); return; } setCrop(b); };
  const fromDesk = async () => { const n = await os.pickFile({ title: 'Choose a picture', endings: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'] }); if (n) try { take(await files.readBlob(n.id)); } catch (e) { os.fail(e, 'That picture could not be opened.'); } };
  const drop = () => { const was = me.picture; patchMe({ picture: null }).then(() => os.toast('Your picture is gone. Your initials stand in for it.', { action: { label: 'Undo', run: () => { patchMe({ picture: was }).catch(os.fail); } } }), os.fail); };
  return <>
    <Group>
      <div className="set-me" data-set="picture" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); take(e.dataTransfer.files[0]); }}>
        <Avatar user={me} size={88} /><div><h2>{me.displayName}</h2><p>{me.username}, here since {formatDate(me.createdAt)}</p>
          <div className="set-buttons"><Menu trigger={<Button icon="image" iconAfter="chevron-down">{me.picture ? 'Change picture' : 'Add a picture'}</Button>} items={[{ label: 'From this computer', icon: 'upload', run: () => input.current?.click() }, { label: 'From the cabinet', icon: 'files', run: fromDesk }]} />{me.picture && <Button variant="quiet" onClick={drop}>Remove picture</Button>}</div></div>
        <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      <Row id="name" title="Your name" hint="What other people on this desk see in letters and chat."><TextField label="Your name" hideLabel value={name} maxLength={60} error={wrong} onChange={(v) => { typing.current = true; setName(v); setWrong(''); setState(''); }} onBlur={keep} onEnter={keep} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); } }} after={state === 'saved' ? <span className="set-saved" role="status"><Icon name="check" size={14} />Saved</span> : null} /></Row>
      <Row id="colour" title="Your colour" hint="Behind your initials, and for your name in chat."><div className="set-tones" role="radiogroup" aria-label="Your colour">{TONES.map((t) => <button type="button" role="radio" key={t} aria-checked={me.colour === t} aria-label={t[0].toUpperCase() + t.slice(1)} title={t[0].toUpperCase() + t.slice(1)} style={{ background: `var(--tone-${t})`, color: `var(--on-tone-${t})` }} onClick={() => colour(t)}>{me.colour === t && <Icon name="check" size={16} />}</button>)}</div></Row>
      <Row title="Username" hint="You sign in with this. It cannot be changed."><code className="set-code">{me.username}</code></Row>
    </Group>
    {crop && <Crop blob={crop} onClose={() => setCrop(null)} onDone={async (picture) => { await patchMe({ picture }); setCrop(null); }} />}
  </>;
}

const VIEW = 264; const OUT = 320;
function Crop({ blob, onClose, onDone }: { blob: Blob; onClose: () => void; onDone: (data: string) => Promise<void> }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null); const [bad, setBad] = useState(false); const [v, setV] = useState({ zoom: 1, x: 0, y: 0 }); const [busy, setBusy] = useState(false); const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const url = URL.createObjectURL(blob); const i = new Image(); i.onload = () => (i.naturalWidth ? setImg(i) : setBad(true)); i.onerror = () => setBad(true); i.src = url; return () => URL.revokeObjectURL(url); }, [blob]);
  const base = img ? VIEW / Math.min(img.naturalWidth, img.naturalHeight) : 1;
  const fit = useCallback((n: { zoom: number; x: number; y: number }) => { if (!img) return n; const zoom = clamp(n.zoom, 1, 5); const mx = (img.naturalWidth * base * zoom - VIEW) / 2; const my = (img.naturalHeight * base * zoom - VIEW) / 2; return { zoom, x: clamp(n.x, -mx, mx), y: clamp(n.y, -my, my) }; }, [img, base]);
  useEffect(() => { const el = box.current; if (!el) return; const w = (e: WheelEvent) => { e.preventDefault(); setV((p) => { const z = clamp(p.zoom * Math.exp(-e.deltaY / 400), 1, 5); return fit({ zoom: z, x: (p.x * z) / p.zoom, y: (p.y * z) / p.zoom }); }); }; el.addEventListener('wheel', w, { passive: false }); return () => el.removeEventListener('wheel', w); }, [fit, img]);
  const drag = (e: React.PointerEvent) => { if (e.button !== 0) return; const el = e.currentTarget as HTMLElement; el.setPointerCapture(e.pointerId); const s = { x: e.clientX, y: e.clientY, v }; const m = (p: PointerEvent) => setV(fit({ ...s.v, x: s.v.x + p.clientX - s.x, y: s.v.y + p.clientY - s.y })); const u = () => { el.removeEventListener('pointermove', m); el.removeEventListener('pointerup', u); el.removeEventListener('pointercancel', u); }; el.addEventListener('pointermove', m); el.addEventListener('pointerup', u); el.addEventListener('pointercancel', u); };
  const keys = (e: React.KeyboardEvent) => { const d = e.shiftKey ? 20 : 4; const by = ({ ArrowLeft: [d, 0], ArrowRight: [-d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] } as any)[e.key]; if (by) { e.preventDefault(); setV((p) => fit({ ...p, x: p.x + by[0], y: p.y + by[1] })); } };
  const save = async () => {
    if (!img || busy) return; setBusy(true); const c = document.createElement('canvas'); c.width = c.height = OUT; const g = c.getContext('2d')!; g.fillStyle = '#FCFCFA'; g.fillRect(0, 0, OUT, OUT); g.imageSmoothingQuality = 'high'; const k = OUT / VIEW; const w = img.naturalWidth * base * v.zoom * k; const h = img.naturalHeight * base * v.zoom * k; g.drawImage(img, OUT / 2 + v.x * k - w / 2, OUT / 2 + v.y * k - h / 2, w, h);
    let q = 0.9; let out = c.toDataURL('image/jpeg', q); while (out.length > 180000 && q > 0.3) { q -= 0.15; out = c.toDataURL('image/jpeg', q); }
    try { await onDone(out); os.toast('Your picture is in place.'); } catch (e) { os.fail(e); setBusy(false); }
  };
  return <Dialog open onClose={onClose} title="Place your picture" width={340} actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} disabled={!img} onClick={save}>Use this picture</Button></>}>
    {bad ? <p>This picture could not be read. Try a PNG or JPEG file.</p> : !img ? <Loading label="Opening the picture" /> : <div className="set-crop"><div ref={box} className="set-crop-view" tabIndex={0} role="application" aria-label="Your picture. Drag it, or use the arrow keys, until it sits right in the circle." onPointerDown={drag} onKeyDown={keys} style={{ width: VIEW, height: VIEW }}><img src={img.src} alt="" draggable={false} style={{ width: img.naturalWidth * base * v.zoom, height: img.naturalHeight * base * v.zoom, transform: `translate(calc(-50% + ${v.x}px), calc(-50% + ${v.y}px))` }} /><i /></div><Slider label="Closer" min={1} max={5} step={0.01} value={v.zoom} format={(z) => `${Math.round(z * 100)}%`} onChange={(z) => setV((p) => fit({ zoom: z, x: (p.x * z) / p.zoom, y: (p.y * z) / p.zoom }))} /></div>}
  </Dialog>;
}

/** "Firefox on Windows" from what the browser says about itself. */
export function deviceName(ua: string) {
  const b = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /HeadlessChrome/.test(ua) ? 'Chrome (automated)' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) && /Version\//.test(ua) ? 'Safari' : 'A browser';
  const o = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : '';
  return { name: o ? `${b} on ${o}` : b, icon: /iPhone|Android.*Mobile/.test(ua) ? 'phone-device' : 'desktop' };
}
export interface Session { id: string; createdAt: number; seenAt: number; locked: boolean; agent: string; current: boolean }
export function useSessions() {
  const [list, setList] = useState<Session[] | null>(null); const [error, setError] = useState<any>(null);
  const load = useCallback(() => api.get('sessions').then((r) => { setList(r.sessions); setError(null); }, setError), []);
  useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); }, []); useLive('presence', load);
  const close = async (s: Session) => { if (!(await os.confirm({ title: 'Sign out there?', body: `${deviceName(s.agent).name} goes back to the sign-in page. What was being typed there is saved first.`, action: 'Sign it out' }))) return; try { await api.del(`sessions/${s.id}`); os.toast(`${deviceName(s.agent).name} is signed out.`); } catch (e) { os.fail(e); } load(); };
  const closeOthers = async () => { const o = (list || []).filter((s) => !s.current); if (!o.length || !(await os.confirm({ title: `Sign out ${o.length === 1 ? 'the other place' : `${o.length} other places`}?`, body: 'Only this browser stays signed in.', action: 'Sign out everywhere else' }))) return; const r = await Promise.allSettled(o.map((s) => api.del(`sessions/${s.id}`))); const bad = r.filter((x) => x.status === 'rejected' && (x.reason as any)?.status !== 404).length; os.toast(bad ? `${plural(bad, 'session')} could not be closed. Try again.` : 'Only this browser is signed in now.', bad ? { tone: 'bad' } : {}); load(); };
  return { list, error, load, close, closeOthers };
}
export function Sessions() {
  const { list, error, load, close, closeOthers } = useSessions();
  return <Group id="sessions" title="Where you are signed in" tools={(list?.length || 0) > 1 ? <Button size="s" icon="sign-out" onClick={closeOthers}>Sign out everywhere else</Button> : undefined}>
    {error && !list ? <ErrorState error={error} retry={load} /> : !list ? <Loading /> : <ul className="set-plain">{list.map((s) => { const d = deviceName(s.agent); return <li key={s.id}><Icon name={d.icon as any} size={22} /><span className="set-sort-text"><b>{d.name}</b><small>Signed in {formatAgo(s.createdAt)}, {s.current ? 'in use now' : `last used ${formatAgo(s.seenAt)}`}</small></span>{s.locked && <Badge>Lid down</Badge>}{s.current ? <Badge tone="accent">This browser</Badge> : <Button size="s" onClick={() => close(s)} aria-label={`Sign out ${d.name}`}>Sign out</Button>}</li>; })}</ul>}
  </Group>;
}

export function LidPage() {
  const [after, setAfter] = useSetting('desk.lockAfter', 0);
  return <>
    <Group>
      <Row title="Pull the lid down" hint={`Also with ${modKey} Shift L, or the slatted handle at the top left. Without your password nobody gets past it, not even with a reload.`}><Button icon="lid" onClick={() => live.emit('desk.lock', {})}>Pull it down now</Button></Row>
      <Row id="lock-after" title="By itself" hint="When nobody has touched the desk for a while."><Select label="Pull the lid down by itself" hideLabel value={after} onChange={(v) => setAfter(Number(v))} options={[{ value: 0, label: 'Never' }, ...[1, 3, 5, 10, 15, 30, 60].map((m) => ({ value: m, label: m === 60 ? 'After an hour' : `After ${plural(m, 'minute')}` }))]} /></Row>
    </Group>
    <Password /><Sessions />
  </>;
}
function Password() {
  const none = { current: '', next: '', again: '' }; const [v, set] = useState(none); const [show, setShow] = useState(false); const [bad, setBad] = useState<{ at: string; text: string } | null>(null); const [busy, setBusy] = useState(false);
  const field = (k: keyof typeof none) => ({ value: v[k], onChange: (t: string) => { set({ ...v, [k]: t }); setBad(null); }, error: bad?.at === k ? bad.text : '', type: show ? 'text' : 'password' });
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); if (busy) return; const miss = !v.current ? { at: 'current', text: 'Type the password you use now.' } : v.next.length < 6 ? { at: 'next', text: 'Use at least 6 characters.' } : v.next === v.current ? { at: 'next', text: 'That is the password you have already.' } : v.next !== v.again ? { at: 'again', text: 'The two new passwords are not the same.' } : null; if (miss) { setBad(miss); return; }
    setBusy(true); try { await api.post('auth/password', { current: v.current, next: v.next }); set(none); setShow(false); os.toast('Your password is changed. Everywhere else you are signed out.'); } catch (x: any) { setBad({ at: x.code === 'wrong' ? 'current' : 'next', text: x.message }); } setBusy(false);
  };
  return <Group id="password" title="Change your password"><form className="set-form" onSubmit={go}>
    <TextField label="Password now" autoComplete="current-password" {...field('current')} /><TextField label="New password" autoComplete="new-password" hint="At least 6 characters. A few words in a row are easier to remember and harder to guess." {...field('next')} /><TextField label="New password again" autoComplete="new-password" {...field('again')} />
    <div className="set-buttons"><Button type="submit" variant="primary" busy={busy}>Change password</Button><Button icon={show ? 'eye-off' : 'eye'} variant="quiet" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</Button></div>
    <p className="set-note">Nobody can look a password up or send you a new one, so keep it somewhere safe.</p></form></Group>;
}

const day0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return +d; };
export function Memory() {
  const [bookOff, setBookOff] = useSetting('daybook.paused', false); const [carbonOff, setCarbonOff] = useSetting('carbon.paused', false); const [n, setN] = useState<{ book: number; carbon: number; pinned: number } | null>(null);
  const load = useCallback(() => { Promise.all([api.get('daybook/days'), api.get('carbon?short')]).then(([a, b]) => setN({ book: a.days.reduce((s: number, d: any) => s + d.count, 0), carbon: b.items.length, pinned: b.items.filter((x: any) => x.pinned).length }), () => {}); }, []);
  useEffect(() => { load(); }, []); useLive('daybook', load); useLive('carbon', load);
  const tear = async (from: number, what: string) => { if (!(await os.confirm({ title: `Tear out ${what}?`, body: 'These lines of the daybook are gone for good. Your files and what you wrote yourself are not touched.', action: 'Tear out', danger: true }))) return; try { const r = await api.del(`daybook?from=${from}&to=${Date.now() + 60000}`); os.toast(r.removed ? `${plural(r.removed, 'line')} torn out.` : 'There was nothing to tear out.'); load(); } catch (e) { os.fail(e); } };
  const burn = async () => { if (!(await os.confirm({ title: 'Throw away the carbon copies?', body: 'Pinned copies stay.', action: 'Throw away', danger: true }))) return; try { const r = await api.del('carbon'); os.toast(r.removed ? `${plural(r.removed, 'copy', 'copies')} thrown away.` : 'There was nothing to throw away.'); load(); } catch (e) { os.fail(e); } };
  return <>
    <Group title="Daybook">
      <Row id="daybook" title="Keep a daybook" hint="Notes which files and things you worked on, so you can find your way back to them. Only you can see it."><Toggle label="Keep a daybook" hideLabel checked={!bookOff} onChange={(v) => setBookOff(!v)} /></Row>
      <Row id="clear-daybook" title="Tear pages out" hint={n ? (n.book ? `${plural(n.book, 'line')} so far.` : 'Nothing is written in it yet.') : ' '}><Menu trigger={<Button icon="trash" iconAfter="chevron-down" disabled={!n?.book}>Tear out</Button>} align="end" items={[{ label: 'The last hour', run: () => tear(Date.now() - 3600000, 'the last hour') }, { label: 'Today', run: () => tear(day0(), 'today') }, { label: 'The last 7 days', run: () => tear(day0() - 6 * 86400000, 'the last 7 days') }, '-', { label: 'Everything', danger: true, run: () => tear(0, 'everything') }]} /></Row>
      <Row title="Read it"><Button icon="daybook" onClick={() => os.open('daybook')} disabled={!os.apps().some((a) => a.id === 'daybook')}>Open the daybook</Button></Row>
    </Group>
    <Group title="Carbon copies">
      <Row id="carbon" title="Keep what you copy" hint="Text you copy inside the desk is kept, so you can paste it again later. The newest 100, and those you pin."><Toggle label="Keep what you copy" hideLabel checked={!carbonOff} onChange={(v) => setCarbonOff(!v)} /></Row>
      <Row title="Throw them away" hint={n ? (n.carbon ? `${plural(n.carbon, 'copy', 'copies')}${n.pinned ? `, ${n.pinned} pinned` : ''}.` : 'There are none.') : ' '}><Button icon="trash" disabled={!n || n.carbon === n.pinned} onClick={burn}>Throw away</Button></Row>
    </Group>
  </>;
}

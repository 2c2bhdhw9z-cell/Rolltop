import { useEffect, useState } from 'react';
import { Button, ColourField, Icon, Segmented, TimeField, Toggle, cx } from '@rt/kit';
import { os, getSetting, setSetting, useSetting } from '@rt/sdk';
import { ACCENTS, FINISHES, LAMP_HOURS, OWN_FINISH, accentOf, finishColours, isLamp, readable, type Look as LookT } from '@rt/shell/look';
import { Group, Row } from '../parts';

/** A small picture of the desk in given colours: pigeonholes, a paper window, drawers. */
function MiniDesk({ look, dark, half }: { look: LookT; dark: boolean; half?: boolean }) {
  const draw = (d: boolean) => {
    const f = finishColours(look, d); const ink = accentOf(look, d); const paper = d ? '#1D2226' : '#FCFCFA'; const line = d ? '#4A5560' : '#C3CBC8';
    return <><rect width="96" height="60" fill={f.desk} /><rect width="96" height="12" fill={f.cabinet} />{[0, 1, 2, 3, 4].map((i) => <rect key={i} x={6 + i * 11} y="2.5" width="9" height="7.5" rx="1" fill={f.cabinet2} />)}<rect y="54" width="96" height="6" fill={f.cabinet} /><rect x="4" y="54" width="20" height="4.5" rx=".8" fill={paper} /><rect x="27" y="54" width="20" height="4.5" rx=".8" fill={f.cabinet2} />
      <rect x="22" y="19" width="54" height="29" rx="1.2" fill="#000" opacity=".16" /><rect x="20" y="17" width="54" height="29" rx="1.2" fill={paper} /><rect x="25" y="22" width="22" height="2.4" rx="1" fill={d ? '#E9ECEF' : '#1A2338'} /><rect x="25" y="28" width="43" height="1.6" rx=".8" fill={line} /><rect x="25" y="32" width="37" height="1.6" rx=".8" fill={line} /><rect x="25" y="37" width="14" height="5" rx="1.2" fill={ink} /></>;
  };
  return <svg viewBox="0 0 96 60" aria-hidden="true" className="set-mini">{half ? <><defs><clipPath id="set-half"><path d="M58 0H96V60H38z" /></clipPath></defs>{draw(false)}<g clipPath="url(#set-half)">{draw(true)}</g></> : draw(dark)}</svg>;
}
function Tiles({ label, value, onChange, options }: { label: string; value: string; onChange: (v: any) => void; options: { value: string; label: string; look: LookT; dark: boolean; half?: boolean }[] }) {
  const move = (e: React.KeyboardEvent<HTMLDivElement>) => { const by = /ArrowRight|ArrowDown/.test(e.key) ? 1 : /ArrowLeft|ArrowUp/.test(e.key) ? -1 : 0; if (!by) return; e.preventDefault(); const i = (options.findIndex((o) => o.value === value) + by + options.length) % options.length; onChange(options[i].value); e.currentTarget.querySelectorAll<HTMLElement>('button')[i]?.focus(); };
  return <div className="set-tiles" role="radiogroup" aria-label={label} onKeyDown={move}>{options.map((o) => <button type="button" role="radio" key={o.value} aria-checked={o.value === value} tabIndex={o.value === value ? 0 : -1} className={cx('set-tile', o.value === value && 'is-on')} onClick={() => onChange(o.value)}><MiniDesk look={o.look} dark={o.dark} half={o.half} /><span>{o.value === value && <Icon name="check" size={14} />}{o.label}</span></button>)}</div>;
}
const KEYS = ['desk.light', 'desk.lampHours', 'desk.finish', 'desk.ownFinish', 'desk.accent', 'desk.scale', 'desk.contrast', 'desk.motion'];

export function Look() {
  const [light, setLight] = useSetting('desk.light', 'day'); const [hours, setHours] = useSetting<[string, string]>('desk.lampHours', LAMP_HOURS); const [finish, setFinish] = useSetting('desk.finish', 'blotter'); const [own, setOwn] = useSetting('desk.ownFinish', OWN_FINISH);
  const [accent, setAccent] = useSetting('desk.accent', 'ink'); const [scale, setScale] = useSetting('desk.scale', 1); const [contrast, setContrast] = useSetting('desk.contrast', 'normal'); const [motion, setMotion] = useSetting('desk.motion', 'full');
  const [, tick] = useState(0); useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 15000); const m = matchMedia('(prefers-color-scheme: dark)'); const go = () => tick((n) => n + 1); m.addEventListener('change', go); return () => { clearInterval(i); m.removeEventListener('change', go); }; }, []);
  const look: LookT = { light, lampHours: hours, finish, ownFinish: own, accent }; const dark = isLamp(look);
  const ownInk = accent.startsWith('#'); const shown = accentOf(look, dark); const moved = ownInk && shown.toLowerCase() !== accent.toLowerCase();
  const changed = KEYS.some((k) => getSetting<any>(k, null) !== null) && !(light === 'day' && finish === 'blotter' && accent === 'ink' && scale === 1 && contrast === 'normal' && motion === 'full');
  const reset = () => { const was = KEYS.map((k) => [k, getSetting<any>(k, null)] as const); KEYS.forEach((k) => setSetting(k, null)); os.toast('The desk looks as it did on the first day.', { action: { label: 'Undo', run: () => was.forEach(([k, v]) => setSetting(k, v)) } }); };
  return <>
    <Group>
      <Row id="light" title="Light" stack hint={light === 'auto' ? `Follows this device, which is ${dark ? 'dark' : 'light'} right now.` : light === 'hours' ? `By this device’s clock. It is ${dark ? 'lamplight' : 'daylight'} now.` : undefined}>
        <Tiles label="Light" value={light} onChange={setLight} options={[{ value: 'day', label: 'Daylight', look, dark: false }, { value: 'lamp', label: 'Lamplight', look, dark: true }, { value: 'auto', label: 'As this device', look, dark: false, half: true }, { value: 'hours', label: 'By the clock', look, dark: false, half: true }]} />
        {light === 'hours' && <div className="set-inline"><span>Light the lamp at</span><TimeField label="Light the lamp at" hideLabel value={hours[0]} onChange={(v: string) => v && setHours([v, hours[1]])} /><span>and put it out at</span><TimeField label="Put the lamp out at" hideLabel value={hours[1]} onChange={(v: string) => v && setHours([hours[0], v])} /></div>}
      </Row>
      <Row id="finish" title="Desk finish" stack>
        <Tiles label="Desk finish" value={finish} onChange={setFinish} options={[...FINISHES.map((f) => ({ value: f.id, label: f.name, look: { ...look, finish: f.id }, dark })), { value: 'own', label: 'Your own', look: { ...look, finish: 'own' }, dark }]} />
        {finish === 'own' && <div className="set-inline"><ColourField label="Surface" value={own.desk} onChange={(desk) => setOwn({ ...own, desk })} swatches={['#C9D3A4', '#F0C9A0', '#D9B8D4', '#B7D4D0', '#D8D3C8', '#E7A79B', '#A9BFE3', '#C7C7CF']} /><ColourField label="Cabinet" value={own.cabinet} onChange={(cabinet) => setOwn({ ...own, cabinet })} swatches={['#4B3A5E', '#5C2E2E', '#2E4A5C', '#3D4A2A', '#5A4320', '#2B2B30', '#1F4A41', '#6B2F4E']} /><p className="set-note">Colours are nudged where the writing on them would be hard to read.</p></div>}
      </Row>
      <Row id="ink" title="Ink" stack hint={moved ? 'Your colour is moved a little so that text in it can be read on this paper.' : 'For buttons, links and whatever is chosen.'}>
        <div className="set-inks" role="radiogroup" aria-label="Ink colour">{ACCENTS.map((a) => { const c = a[dark ? 2 : 1]; const on = accent === a[0]; return <button type="button" role="radio" key={a[0]} aria-checked={on} aria-label={a[0][0].toUpperCase() + a[0].slice(1)} title={a[0][0].toUpperCase() + a[0].slice(1)} className={cx('set-ink', on && 'is-on')} style={{ background: c, color: readable(c) }} onClick={() => setAccent(a[0])}>{on && <Icon name="check" size={18} />}</button>; })}
          <ColourField label="Your own ink" hideLabel value={ownInk ? accent : shown} onChange={setAccent} className={cx('set-ownink', ownInk && 'is-on')} /></div>
        <div className="set-sample" aria-hidden="true"><span className="set-sample-key">A button</span><span className="set-sample-link">A link</span><span className="set-sample-row">Something chosen</span></div>
      </Row>
    </Group>
    <Group title="Reading and moving">
      <Row id="scale" title="Text size"><Segmented label="Text size" value={scale} onChange={setScale} options={[{ value: 0.9, label: 'Small' }, { value: 1, label: 'Normal' }, { value: 1.15, label: 'Large' }, { value: 1.3, label: 'Larger' }]} /></Row>
      <Row id="contrast" title="Stronger lines and text" hint="Darker writing and clearer edges around everything."><Toggle label="Stronger lines and text" hideLabel checked={contrast === 'more'} onChange={(v) => setContrast(v ? 'more' : 'normal')} /></Row>
      <Row id="motion" title="Motion" hint={motion === 'off' ? 'Nothing moves by itself.' : motion === 'calm' ? 'The lid and notices appear without sliding.' : 'Rolltop always follows this device when it asks for less motion.'}><Segmented label="Motion" value={motion} onChange={setMotion} options={[{ value: 'full', label: 'Full' }, { value: 'calm', label: 'Calm' }, { value: 'off', label: 'Off' }]} /></Row>
      <Row id="reset-look" title="Put the look back" hint="Everything on this page as it was on the first day."><Button icon="restore" disabled={!changed} onClick={reset}>Put it back</Button></Row>
    </Group>
  </>;
}

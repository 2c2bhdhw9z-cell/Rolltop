import { useEffect, useState } from 'react';
import { Button, Checkbox, Dialog, EmptyState, IconButton, Select, Tabs, TextField, Toggle } from '@rt/kit';
import { api, newId, os, plural, store, useCollection, useSetting } from '@rt/sdk';

import { bulk, type Letter, type Rule, type Template } from './model';
import { Pen } from './Pen';

const FIELDS = [{ value: 'from', label: 'The sender' }, { value: 'subject', label: 'The subject' }, { value: 'body', label: 'The text' }];
/** Rules, signature and templates. Everything is kept as soon as it is changed. */
export function PostSettings({ tab, onTab, onClose, labels, start }: { tab: string | null; onTab: (t: string) => void; onClose: () => void; labels: string[]; start?: Partial<Rule> | null }) {
  const [rules, setRules] = useSetting<Rule[]>('post.rules', []); const [sign, setSign] = useSetting<string>('post.signature', ''); const { items: templates } = useCollection<Template>('post.templates'); const [busy, setBusy] = useState('');
  useEffect(() => { if (tab === 'rules' && start) setRules((r) => [...r, { id: newId(), field: 'from', has: '', then: {}, ...start }]); }, [start]);
  const patch = (id: string, p: Partial<Rule>) => setRules((l) => l.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const useNow = async (r: Rule) => {
    setBusy(r.id); try { const q = `${r.field === 'body' ? '' : `${r.field}:`}"${r.has.replace(/"/g, '')}"`; const ids: string[] = []; let before = ''; do { const a = await api.get(`post/letters?folder=inbox&limit=200&q=${encodeURIComponent(q)}${before && `&before=${before}`}`); ids.push(...(a.letters as Letter[]).map((l) => l.id)); before = a.next; } while (before);
      if (ids.length) { if (r.then.label) await bulk(ids, 'label', r.then.label); if (r.then.star) await bulk(ids, 'star'); if (r.then.read) await bulk(ids, 'read'); if (r.then.archive) await bulk(ids, 'archive'); } os.toast(ids.length ? `Used on ${plural(ids.length, 'letter')} in the inbox` : 'No letter in the inbox fits this rule'); } catch (e) { os.fail(e); } setBusy('');
  };
  return <Dialog open={!!tab} onClose={onClose} title="Rules, signature and templates" width={620} actions={<Button variant="primary" onClick={onClose}>Done</Button>}>
    <div className="app-post-set"><Tabs value={tab ?? 'rules'} onChange={onTab} tabs={[{ id: 'rules', label: 'Rules', count: rules.length || undefined }, { id: 'signature', label: 'Signature' }, { id: 'templates', label: 'Templates', count: templates.length || undefined }]} />
      {tab === 'rules' ? <div className="post-rules">{rules.length ? null : <EmptyState icon="sort" title="No rules yet" body="A rule sorts letters as they arrive. For example: letters from Ben get the label Garden." />}
        {rules.map((r, i) => { const set = (p: Rule['then']) => patch(r.id, { then: { ...r.then, ...p } }); const does = r.then.label || r.then.star || r.then.archive || r.then.read; return <fieldset key={r.id} className={r.off ? 'is-off' : undefined}><legend className="post-sr">Rule {i + 1}</legend>
          <div className="post-rule-if"><Select label="When" hideLabel value={r.field} onChange={(v) => patch(r.id, { field: v as Rule['field'] })} options={FIELDS} /><span>has</span><TextField label="Words to look for" hideLabel value={r.has} onChange={(has) => patch(r.id, { has })} placeholder={r.field === 'from' ? 'Name of a person' : 'Words'} /><Toggle label="On" hideLabel checked={!r.off} onChange={(v) => patch(r.id, { off: !v })} /><IconButton icon="trash" label={`Delete rule ${i + 1}`} onClick={() => { const old = rules; setRules(rules.filter((x) => x.id !== r.id)); os.toast('Rule deleted', { action: { label: 'Undo', run: () => setRules(old) } }); }} /></div>
          <div className="post-rule-then"><Select label="Label" hideLabel value={r.then.label ?? ''} onChange={(v) => set({ label: v || undefined })} options={[{ value: '', label: 'No label' }, ...[...new Set([...labels, ...(r.then.label ? [r.then.label] : [])])].map((l) => ({ value: l, label: `Label ${l}` }))]} /><IconButton icon="plus" label="New label" onClick={async () => { const n = (await os.prompt({ title: 'New label', label: 'Name', action: 'Use it' }))?.trim(); if (n) set({ label: n.slice(0, 40) }); }} /><Checkbox label="Star" checked={!!r.then.star} onChange={(v) => set({ star: !!v })} /><Checkbox label="Mark as read" checked={!!r.then.read} onChange={(v) => set({ read: !!v })} /><Checkbox label="Archive" checked={!!r.then.archive} onChange={(v) => set({ archive: !!v })} /></div>
          <p>{!r.has.trim() ? 'Say what to look for.' : !does ? 'Choose what should happen.' : <Button size="s" variant="quiet" busy={busy === r.id} onClick={() => useNow(r)}>Use on the letters in the inbox now</Button>}</p></fieldset>; })}
        <Button icon="plus" onClick={() => setRules([...rules, { id: newId(), field: 'from', has: '', then: {} }])}>Add a rule</Button></div>
        : tab === 'signature' ? <div className="post-sign"><p>Stands under every new letter. You can still change it in each one.</p><Pen initial={sign} label="Signature" placeholder="For example: Best wishes, and your name" onChange={(t) => setSign(t())} /></div>
        : <div className="post-templates">{templates.length ? <ul>{[...templates].sort((a, b) => a.name.localeCompare(b.name)).map((t) => <li key={t.id}><div><TextField label="Name" hideLabel value={t.name} onChange={(name) => { store<Template>('post.templates').patch(t.id, { name }).catch(os.fail); }} /><IconButton icon="trash" label={`Delete ${t.name}`} onClick={() => { store('post.templates').remove(t.id); os.toast(`Deleted “${t.name}”`, { action: { label: 'Undo', run: () => { store('post.templates').put(t); } } }); }} /></div><small>{t.subject ? `${t.subject}: ` : ''}{t.body.replace(/\s+/g, ' ').slice(0, 140)}</small></li>)}</ul> : <EmptyState icon="stamp" title="No templates yet" body="Write a letter you often need, then choose the stamp under it and “Keep this letter as a template”." />}</div>}
    </div>
  </Dialog>;
}

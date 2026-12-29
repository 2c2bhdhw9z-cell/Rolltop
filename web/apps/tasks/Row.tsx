import { memo, useState } from 'react';
import { cx, Icon, IconButton, toneColour } from '@rt/kit';
import { describeRepeat } from '@rt/sdk';
import type { P, Row as RowData, T } from './logic';
import { whenOf } from './names';

export interface RowHandlers {
  toggle(t: T): void; open(t: T, e: React.MouseEvent | null): void; fold(t: T): void; menu(t: T, e: React.MouseEvent): void; edit(id: string | null): void; rename(t: T, title: string): void; focus(id: string): void;
}
export function Tick({ t, onClick, size = 20 }: { t: Pick<T, 'done' | 'title' | 'priority'>; onClick: () => void; size?: number }) {
  return <button type="button" role="checkbox" aria-checked={!!t.done} aria-label={`Done: ${t.title}`} tabIndex={-1} className={cx('tasks-tick', t.done && 'is-done', !!t.priority && `is-p${t.priority}`)} onClick={(e) => { e.stopPropagation(); onClick(); }} onDoubleClick={(e) => e.stopPropagation()}><span style={{ width: size, height: size }}><Icon name="check" size={size - 4} /></span></button>;
}
export const Marks = ({ n }: { n?: number }) => (n ? <span className={`tasks-prio is-p${n}`} role="img" aria-label={`${['', 'Low', 'Medium', 'High'][n]} priority`} title={`${['', 'Low', 'Medium', 'High'][n]} priority`}>{'!'.repeat(n)}</span> : null);

/** The title as a field, in its place. Escape and leaving it keep what was typed. */
export function TitleEdit({ t, h }: { t: T; h: RowHandlers }) {
  const [text, setText] = useState(t.title); const end = () => { if (text.trim() && text.trim() !== t.title) h.rename(t, text.trim()); h.edit(null); };
  return <input className="tasks-title-edit" data-nodrag autoFocus value={text} aria-label="Title" maxLength={500} onFocus={(e) => e.currentTarget.setSelectionRange(text.length, text.length)} onChange={(e) => setText(e.target.value)} onBlur={end} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onKeyDown={(e) => { e.stopPropagation(); if ((e.key === 'Enter' || e.key === 'Escape') && !e.nativeEvent.isComposing) { e.preventDefault(); end(); h.focus(t.id); } }} />;
}

interface Props { row: RowData; late: boolean; at: boolean; chosen: boolean; editing: boolean; fresh: boolean; steps: string; project?: P; parent?: string; noDay?: boolean; card?: boolean; fixed?: boolean; h: RowHandlers }
export const Row = memo(function Row({ row, late, at, chosen, editing, fresh, steps, project, parent, noDay, card, fixed, h }: Props) {
  const { t, depth } = row; const when = whenOf(t, noDay);
  const meta = <>
    {when ? <span className={cx('tasks-when', late && 'is-late')}>{when}</span> : null}
    {t.repeat ? <span className="tasks-bit" title={describeRepeat(t.repeat)}><Icon name="repeat" size={14} /><span className="tasks-sr">{describeRepeat(t.repeat)}</span></span> : null}
    {t.remind !== undefined && t.due && !t.done ? <span className="tasks-bit" title="Reminder set"><Icon name="bell" size={14} /></span> : null}
    {t.note ? <span className="tasks-bit" title="Has a note"><Icon name="text" size={14} /></span> : null}
    {(t.tags ?? []).slice(0, 3).map((x) => <span key={x} className="tasks-tag">#{x}</span>)}
    {project ? <span className="tasks-proj"><i style={{ background: toneColour(project.tone ?? 'ink') }} />{project.name}</span> : null}
  </>;
  return (
    <div
      role="listitem" data-task={t.id} data-depth={depth} data-fixed={fixed || undefined} tabIndex={at ? 0 : -1} aria-label={`${t.title}${t.done ? ', done' : ''}${when ? `, ${late ? 'overdue ' : ''}${when}` : ''}`} aria-current={chosen ? 'true' : undefined}
      className={cx(card ? 'tasks-card' : 'tasks-row', t.done && 'is-done', chosen && 'is-chosen', fresh && 'is-fresh')}
      onClick={(e) => h.open(t, e)} onDoubleClick={() => h.edit(t.id)} onContextMenu={(e) => h.menu(t, e)}
    >
      <Tick t={t} onClick={() => h.toggle(t)} size={card ? 17 : 20} />
      <div className="tasks-body" style={depth && !card ? { paddingLeft: 12 + depth * 24 } : undefined}>
        <div className="tasks-line"><Marks n={t.priority} />{editing ? <TitleEdit t={t} h={h} /> : <span className="tasks-title">{t.title}</span>}
          {steps && !card ? <button type="button" className="tasks-steps" tabIndex={-1} aria-expanded={!row.folded} aria-label={`${steps} steps done, ${row.folded ? 'show' : 'hide'} them`} onClick={(e) => { e.stopPropagation(); h.fold(t); }}>{steps}<Icon name={row.folded ? 'chevron-right' : 'chevron-down'} size={14} /></button> : steps ? <span className="tasks-steps">{steps}</span> : null}</div>
        {parent ? <div className="tasks-under">Step of {parent}</div> : null}
        <div className="tasks-meta">{meta}</div>
      </div>
      {card ? null : <IconButton icon="more" size="s" label={`More for ${t.title}`} tabIndex={-1} className="tasks-more" onClick={(e) => { e.stopPropagation(); h.menu(t, e); }} />}
    </div>
  );
});

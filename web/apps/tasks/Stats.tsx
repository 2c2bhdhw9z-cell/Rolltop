import { useMemo, useState } from 'react';
import { Button, cx, EmptyState, toneColour } from '@rt/kit';
import { plural } from '@rt/sdk';
import { statsOf, type Book } from './logic';
import { dayMonth, longDay } from './names';
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Counted from the tasks themselves, nothing is estimated. */
export function Stats({ book, open }: { book: Book; open: (view: string) => void }) {
  const [span, setSpan] = useState(28); const s = useMemo(() => statsOf(book, span), [book, span]); const [at, setAt] = useState<number | null>(null); const [table, setTable] = useState(false);
  if (!s.total) return <EmptyState icon="chart-bar" title="Nothing done yet" body="Tick off a task, and this page starts to count: how many a day, how many on time, and in which project." action={{ label: 'Go to Today', run: () => open('today') }} />;
  const top = Math.max(1, ...s.days.map((d) => d.n)); const wtop = Math.max(1, ...s.weekdays); const seen = at === null ? null : s.days[at]; const wait = s.wait === null ? '' : s.wait < 1 ? 'less than a day' : plural(Math.round(s.wait), 'day');
  return <div className="tasks-stats" data-scroll>
    <div className="tasks-figures"><div><b>{s.today}</b><span>done today</span></div><div><b>{s.week}</b><span>this week</span></div><div><b>{s.open}</b><span>still open</span></div><button type="button" onClick={() => open('today')}><b className={cx(s.late > 0 && 'is-late')}>{s.late}</b><span>overdue</span></button></div>
    <section><header><h2>Done each day</h2><div role="group" aria-label="Time span">{[28, 84].map((n) => <Button key={n} size="s" variant="quiet" active={span === n} onClick={() => { setSpan(n); setAt(null); }}>{n / 7} weeks</Button>)}<Button size="s" variant="quiet" active={table} onClick={() => setTable(!table)}>Table</Button></div></header>
      <p className="tasks-readout" aria-live="polite">{seen ? <><b>{plural(seen.n, 'task')}</b> on {longDay(seen.day)}</> : <><b>{plural(s.month, 'task')}</b> in {span / 7} weeks</>}</p>
      {table ? <table><thead><tr><th>Day</th><th>Done</th></tr></thead><tbody>{s.days.filter((d) => d.n).reverse().map((d) => <tr key={d.day}><td>{longDay(d.day)}</td><td>{d.n}</td></tr>)}</tbody></table>
        : <><div className="tasks-bars" onPointerLeave={() => setAt(null)} style={{ gridTemplateColumns: `repeat(${s.days.length}, 1fr)` }} role="img" aria-label={`Tasks done each day, at most ${top}. The Table button shows the numbers.`}><span className="tasks-bars-top">{top}</span>{s.days.map((d, i) => <i key={d.day} className={cx(at === i && 'is-at')} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)}><u style={{ height: d.n ? `max(4px, ${(d.n / top) * 100}%)` : 0 }} /></i>)}</div><div className="tasks-axis"><span>{dayMonth(s.days[0].day)}</span><span>Today</span></div></>}
    </section>
    <section className="tasks-facts"><h2>In these {span / 7} weeks</h2><ul>
      <li>{s.onTime.all ? <><b>{s.onTime.good} of {s.onTime.all}</b> tasks with a date were done on time.</> : 'No task with a date was done.'}</li>
      {wait ? <li>Half of the tasks were done within <b>{wait}</b> of writing them down.</li> : null}{s.best ? <li>The fullest day was <b>{longDay(s.best.day)}</b> with {plural(s.best.n, 'task')}.</li> : null}{s.run > 1 ? <li>Something was done on each of the last <b>{s.run} days</b>.</li> : null}</ul></section>
    <section><h2>By weekday</h2><div className="tasks-hbars">{s.weekdays.map((n, i) => <div key={i}><span>{WD[i]}</span><i><u style={{ width: `${(n / wtop) * 100}%` }} /></i><b>{n}</b></div>)}</div></section>
    {s.projects.length ? <section><h2>Projects so far</h2><div className="tasks-hbars is-projects">{s.projects.map((p) => <div key={p.id}><button type="button" onClick={() => open(`p:${p.id}`)}><i className="tasks-dot" style={{ background: toneColour(p.tone ?? 'ink') }} />{p.name}</button><i><u style={{ width: `${(p.done / (p.done + p.open)) * 100}%` }} /></i><b>{p.done} of {p.done + p.open}</b></div>)}</div></section> : null}
  </div>;
}

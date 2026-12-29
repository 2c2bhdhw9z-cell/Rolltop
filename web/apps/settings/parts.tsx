import { createContext, useContext, type ReactNode } from 'react';
import { cx } from '@rt/kit';
import type { PageId } from './pages';
export const Nav = createContext<{ go: (page: PageId, id?: string) => void; flash: string | null; narrow: boolean }>({ go: () => {}, flash: null, narrow: false });
/** One thing that can be set: what it is on the left, the control on the right, or under it with `stack`. */
export function Row({ id, title, hint, children, stack, className }: { id?: string; title: ReactNode; hint?: ReactNode; children?: ReactNode; stack?: boolean; className?: string }) {
  const { flash } = useContext(Nav);
  return <div className={cx('set-row', stack && 'is-stack', flash === id && !!id && 'is-found', className)} data-set={id}><div className="set-row-text"><h3>{title}</h3>{hint && <p>{hint}</p>}</div>{children && <div className="set-row-control">{children}</div>}</div>;
}
export const Group = ({ title, children, tools, id }: { title?: string; children: ReactNode; tools?: ReactNode; id?: string }) => { const { flash } = useContext(Nav); return <section className={cx('set-group', !!id && flash === id && 'is-found')} data-set={id}>{title && <header><h2>{title}</h2>{tools}</header>}{children}</section>; };

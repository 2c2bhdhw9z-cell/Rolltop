import { createRoot } from 'react-dom/client';
import './kit/tokens.css';
import './kit/kit.css';
import './shell/shell.css';
import { useEffect, useState } from 'react';
import { request, setMe, setSessionActive, live } from './sdk/core';
import { loadSettings } from './sdk/data';
import { loadDesk } from './shell/state';
import { applyLook } from './shell/look';
import { Lid } from './shell/Lid';
import { Desk } from './shell/Desk';

function Root() {
  const [s, set] = useState<any>({ stage: 'loading' });
  const look = async () => {
    try {
      const r = await request('GET', '/api/me'); if (r.look) applyLook(r.look);
      if (!r.user) return set({ stage: 'out', demo: r.demo }); if (r.locked) return set({ stage: 'locked', user: r.user });
      await enter(r.user, false);
    } catch { set({ stage: 'offline' }); }
  };
  const enter = async (user: any, roll: boolean, fresh = false) => { setMe(user); await Promise.all([loadSettings(), loadDesk()]); setSessionActive(true); live.start(); set({ stage: 'desk', roll, fresh }); };
  useEffect(() => { look(); }, []);
  if (s.stage === 'loading') return null;
  if (s.stage === 'offline') return <Lid mode="offline" onRetry={look} />;
  if (s.stage === 'desk') return <Desk roll={s.roll} fresh={s.fresh} />;
  return <Lid mode={s.stage} user={s.user} demo={s.demo} onIn={(u, fresh) => enter(u, true, fresh)} />;
}
createRoot(document.getElementById('root')!).render(<Root />);

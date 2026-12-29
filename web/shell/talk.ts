// The unread numbers of Post and Chat on their pigeonholes, also while neither is open. The server counts, nobody else.
import { api, live } from '@rt/sdk';
import { setBadge } from './state';
let timers: Record<string, any> = {};
const ask = (app: 'post' | 'chat') => { clearTimeout(timers[app]); timers[app] = setTimeout(async () => { try { setBadge(app, 'server', (await api.get(app === 'post' ? 'post/folders' : 'chat')).unread); } catch {} }, 120); };
export function startTalk() { ask('post'); ask('chat'); const off = [live.on('post', () => ask('post')), live.on('chat', () => ask('chat')), live.on('resync', () => { ask('post'); ask('chat'); })]; return () => { off.forEach((f) => f()); Object.values(timers).forEach(clearTimeout); timers = {}; }; }

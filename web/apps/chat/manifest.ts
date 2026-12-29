import type { Manifest } from '@rt/sdk';
export default {
  id: 'chat', name: 'Chat', blurb: 'Talk with the others, in rooms or between two', category: 'talk',
  icon: 'chat', tone: 'teal', size: { w: 980, h: 680, minW: 340, minH: 340 }, single: true,
  creates: { label: 'New room', args: { new: true } },
  keywords: ['message', 'talk', 'room', 'channel', 'direct', 'messenger', 'team'],
} satisfies Manifest;

import type { Manifest } from '@rt/sdk';
export default {
  id: 'post', name: 'Post', blurb: 'Letters between the people of this desk', category: 'talk',
  icon: 'mail', tone: 'sky', size: { w: 1120, h: 700, minW: 340, minH: 340 }, single: true,
  creates: { label: 'New letter', args: { new: true } },
  keywords: ['mail', 'email', 'letter', 'inbox', 'write to', 'send', 'message', 'draft'],
} satisfies Manifest;

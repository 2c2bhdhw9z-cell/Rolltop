import type { Manifest } from '@rt/sdk';
export default {
  id: 'notes', name: 'Notes', blurb: 'Linked notes in Markdown', category: 'work', icon: 'notes', tone: 'brass',
  size: { w: 1040, h: 700, minW: 340, minH: 320 }, opens: ['.md', '.markdown'], creates: { label: 'New note', args: { new: true } },
  keywords: ['markdown', 'wiki', 'journal', 'daily note', 'writing', 'ideas'],
} satisfies Manifest;

import type { Manifest } from '@rt/sdk';
export default {
  id: 'slides', name: 'Slides', blurb: 'Talks with typographic themes, charts, notes and a presenter view', category: 'work',
  icon: 'slides', tone: 'rust', size: { w: 1160, h: 740, minW: 340, minH: 380 },
  opens: ['.slides'], creates: { label: 'New deck', args: { new: true } },
  keywords: ['presentation', 'deck', 'talk', 'slideshow', 'lecture', 'pitch', 'keynote'],
} satisfies Manifest;

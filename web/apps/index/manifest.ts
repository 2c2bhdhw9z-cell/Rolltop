import type { Manifest } from '@rt/sdk';
export default {
  id: 'index', name: 'Card index', blurb: 'Your own catalogue: boxes of cards with the fields you need', category: 'work',
  icon: 'index', tone: 'plum', size: { w: 1080, h: 720, minW: 340, minH: 320 },
  creates: { label: 'New card box', args: { new: true } },
  keywords: ['database', 'catalogue', 'cards', 'collection', 'table', 'books', 'recipes', 'plants', 'inventory', 'csv', 'form', 'board'],
} satisfies Manifest;

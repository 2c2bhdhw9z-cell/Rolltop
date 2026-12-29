import type { Manifest } from '@rt/sdk';
export default {
  id: 'ledger', name: 'Ledger', blurb: 'Your money in a proper account book', category: 'work',
  icon: 'ledger', tone: 'moss', size: { w: 1120, h: 720, minW: 340, minH: 380 },
  creates: { label: 'New entry', args: { new: true } },
  single: true,
  keywords: ['money', 'budget', 'accounts', 'expenses', 'income', 'bank', 'finance', 'savings', 'csv'],
} satisfies Manifest;

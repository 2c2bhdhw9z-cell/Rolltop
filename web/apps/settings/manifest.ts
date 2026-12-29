import type { Manifest } from '@rt/sdk';
export default {
  id: 'settings', name: 'Settings', blurb: 'How the desk looks and behaves, your account and your data', category: 'system',
  icon: 'settings', tone: 'ink', size: { w: 900, h: 640, minW: 340, minH: 320 }, single: true,
  keywords: ['preferences', 'options', 'look', 'theme', 'dark', 'lamplight', 'password', 'account', 'storage', 'export', 'sessions', 'notices', 'lock', 'colour', 'accent', 'text size'],
} satisfies Manifest;

import type { Manifest } from '@rt/sdk';
export default {
  id: 'files', name: 'Files', blurb: 'The cabinet: every file and folder of yours', category: 'system',
  icon: 'files', tone: 'moss', size: { w: 1040, h: 660, minW: 340, minH: 320 },
  keywords: ['folder', 'cabinet', 'explorer', 'trash', 'upload', 'download', 'zip', 'search'],
} satisfies Manifest;

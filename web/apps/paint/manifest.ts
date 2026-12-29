import type { Manifest } from '@rt/sdk';
export default {
  id: 'paint', name: 'Paint', blurb: 'Brushes, layers and colour', category: 'make', icon: 'paint', tone: 'rose',
  size: { w: 1120, h: 720, minW: 340, minH: 380 },
  opens: ['.paint', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.avif', '.svg'],
  creates: { label: 'New painting', args: { new: true } },
  keywords: ['draw', 'drawing', 'picture', 'image', 'brush', 'sketch', 'layers', 'pixel', 'canvas', 'art'],
} satisfies Manifest;

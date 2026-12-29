import type { Manifest } from '@rt/sdk';
export default {
  id: 'photos', name: 'Photos', blurb: 'All your pictures by month, with albums, an editor and collages', category: 'make',
  icon: 'photos', tone: 'rose', size: { w: 1080, h: 720, minW: 340, minH: 360 },
  opens: ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif', '.bmp', '.svg'],
  creates: { label: 'New collage', args: { collage: true } },
  keywords: ['pictures', 'images', 'gallery', 'album', 'camera', 'crop', 'edit picture', 'slideshow'],
} satisfies Manifest;

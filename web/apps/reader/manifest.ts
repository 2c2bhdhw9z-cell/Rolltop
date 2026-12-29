import type { Manifest } from '@rt/sdk';
export default {
  id: 'reader', name: 'Reader', blurb: 'Read PDF, EPUB and text, mark what matters', category: 'work', icon: 'reader', tone: 'brass', size: { w: 1080, h: 720, minW: 340, minH: 340 },
  opens: ['.pdf', '.epub', '.md', '.markdown', '.txt'], keywords: ['pdf', 'epub', 'book', 'books', 'ebook', 'highlight', 'library'],
} satisfies Manifest;

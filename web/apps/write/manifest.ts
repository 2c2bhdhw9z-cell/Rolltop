import type { Manifest } from '@rt/sdk';
export default {
  id: 'write', name: 'Write', blurb: 'Letters, reports and long texts on real pages', category: 'work',
  icon: 'write', tone: 'ink', size: { w: 1120, h: 760, minW: 340, minH: 320 },
  opens: ['.doc', '.docx', '.txt', '.md', '.html', '.htm'],
  creates: { label: 'New document', args: { new: true } },
  keywords: ['word processor', 'document', 'letter', 'report', 'text', 'docx', 'cv', 'minutes', 'essay', 'pdf', 'print'],
} satisfies Manifest;

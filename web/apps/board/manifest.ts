import type { Manifest } from '@rt/sdk';
export default {
  id: 'board', name: 'Board', blurb: 'An endless whiteboard for notes, shapes, drawings and maps', category: 'make',
  icon: 'board', tone: 'plum', size: { w: 1120, h: 720, minW: 340, minH: 360 },
  opens: ['.board'], creates: { label: 'New board', args: { new: true } },
  keywords: ['whiteboard', 'sticky notes', 'mind map', 'kanban', 'diagram', 'flow chart', 'draw', 'brainstorm', 'canvas'],
} satisfies Manifest;

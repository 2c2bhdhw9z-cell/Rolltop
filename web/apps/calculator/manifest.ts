import type { Manifest } from '@rt/sdk';
export default {
  id: 'calculator', name: 'Calculator', blurb: 'A paper tape that keeps every line, with units, days and graphs', category: 'tools', icon: 'calculator', tone: 'brass',
  size: { w: 860, h: 640, minW: 330, minH: 380 }, opens: ['.tape'], creates: { label: 'New tape', args: { new: true } }, keywords: ['calc', 'sum', 'convert', 'units', 'percent', 'graph', 'plot', 'hex', 'binary', 'math', 'maths', 'date'],
} satisfies Manifest;

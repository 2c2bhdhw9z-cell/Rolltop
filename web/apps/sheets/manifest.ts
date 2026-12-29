import type { Manifest } from '@rt/sdk';
export default {
  id: 'sheets', name: 'Sheets', blurb: 'Tables that calculate', category: 'work', icon: 'sheets', tone: 'moss',
  size: { w: 1080, h: 700, minW: 340, minH: 320 },
  opens: ['.sheet', '.csv', '.tsv', '.xlsx'],
  creates: { label: 'New sheet', args: { new: true } },
  keywords: ['spreadsheet', 'table', 'formula', 'excel', 'csv', 'xlsx', 'chart', 'numbers'],
} satisfies Manifest;

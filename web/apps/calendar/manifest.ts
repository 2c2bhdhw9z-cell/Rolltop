import type { Manifest } from '@rt/sdk';
export default {
  id: 'calendar', name: 'Calendar', blurb: 'Days, weeks and months, with repeats and reminders', category: 'work', icon: 'calendar', tone: 'sky',
  size: { w: 1180, h: 740, minW: 340, minH: 380 }, opens: ['.ics'], creates: { label: 'New event', args: { new: true } }, single: true,
  keywords: ['events', 'appointments', 'dates', 'week', 'month', 'agenda', 'ics', 'birthday', 'meeting', 'reminder'],
} satisfies Manifest;

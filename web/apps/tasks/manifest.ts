import type { Manifest } from '@rt/sdk';
export default {
  id: 'tasks', name: 'Tasks', blurb: 'What has to be done, and when', category: 'work', icon: 'tasks', tone: 'rust',
  size: { w: 1040, h: 680, minW: 320, minH: 320 }, single: true,
  creates: { label: 'New task', args: { new: true } }, keywords: ['todo', 'to do', 'reminder', 'list', 'planner', 'project', 'checklist', 'week'],
} satisfies Manifest;

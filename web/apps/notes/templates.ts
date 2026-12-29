// Templates that come with Notes. A note in /Notes/Templates with the same name takes the place of one of these.
import { addDays, dayKey, formatDate, formatLongDay, formatTime } from '@rt/sdk';
export interface Template { name: string; hint: string; text: string; own?: string }
export const BUILT_IN: Template[] = [
  { name: 'Day', hint: 'Used for every new day note', text: '## Plan\n\n- [ ] {{cursor}}\n\n## Notes\n\n' },
  { name: 'Meeting', hint: 'Who, what was decided, what is next', text: 'Date: {{date}}, {{time}}\nPeople: {{cursor}}\n\n## About\n\n- \n\n## Decided\n\n- \n\n## Next\n\n- [ ] \n' },
  { name: 'Project', hint: 'Goal, steps, open questions', text: '**Goal:** {{cursor}}\n\n**Done when:** \n\n## Steps\n\n- [ ] \n\n## Open questions\n\n- \n\n## Log\n\n- {{date}}: started\n' },
  { name: 'Reading notes', hint: 'A book or an article', text: 'By: {{cursor}}\nRead: {{date}}\n\n## In a few sentences\n\n\n\n## Worth keeping\n\n> \n\n## What I think\n\n\n\n#reading\n' },
  { name: 'Recipe', hint: 'Ingredients and steps', text: 'Serves: {{cursor}}\nTime: \n\n## Ingredients\n\n- [ ] \n\n## Steps\n\n1. \n\n#recipe\n' },
  { name: 'Decision', hint: 'Options, for and against', text: '**Question:** {{cursor}}\n\n| Option | For | Against |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |\n\n## Decision\n\n\n\nDecided on {{date}}.\n' },
];
/** Fills in the {{words}}. The cursor goes where \u0001 is. */
export function fill(text: string, title: string, day = dayKey(), now = new Date()) {
  const d = new Date(`${day}T12:00:00`); const v: Record<string, string> = { title, date: formatDate(d), time: formatTime(now), weekday: formatLongDay(d).split(/[ ,]/)[0], day, yesterday: dayKey(addDays(d, -1)), tomorrow: dayKey(addDays(d, 1)), cursor: '\u0001' };
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => v[k.toLowerCase()] ?? m);
}

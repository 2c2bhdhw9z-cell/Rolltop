import type { IconName } from '@rt/kit';
export type PageId = 'look' | 'holes' | 'drawers' | 'notices' | 'lid' | 'you' | 'opening' | 'storage' | 'memory' | 'data' | 'about';
export interface PageInfo { id: PageId; name: string; icon: IconName; blurb: string }
export const GROUPS: { name: string; pages: PageInfo[] }[] = [
  { name: 'The desk', pages: [
    { id: 'look', name: 'Look', icon: 'palette', blurb: 'Light, colours, text size, motion' },
    { id: 'holes', name: 'Pigeonholes', icon: 'pigeonhole', blurb: 'Which apps are within reach' },
    { id: 'drawers', name: 'Drawers', icon: 'drawer', blurb: 'Names and order of your workspaces' },
    { id: 'notices', name: 'Notices', icon: 'bell', blurb: 'What may pop up' },
    { id: 'opening', name: 'Opening files', icon: 'file', blurb: 'Which app opens which file' },
  ] },
  { name: 'You', pages: [
    { id: 'you', name: 'Account', icon: 'user', blurb: 'Name, picture and colour' },
    { id: 'lid', name: 'Lid and password', icon: 'lid', blurb: 'Locking, password, open sessions' },
    { id: 'memory', name: 'What the desk remembers', icon: 'daybook', blurb: 'Daybook and carbon copies' },
  ] },
  { name: 'Data', pages: [
    { id: 'storage', name: 'Storage', icon: 'database', blurb: 'What takes room' },
    { id: 'data', name: 'Take out or delete', icon: 'download', blurb: 'Everything as a zip, or gone' },
    { id: 'about', name: 'About Rolltop', icon: 'info', blurb: 'Version and credits' },
  ] },
];
export const PAGES = GROUPS.flatMap((g) => g.pages);
/** Names other apps may use in args.page. */
export const ALIAS: Record<string, PageId> = { look: 'look', theme: 'look', appearance: 'look', holes: 'holes', pigeonholes: 'holes', pins: 'holes', drawers: 'drawers', notices: 'notices', notifications: 'notices', opening: 'opening', files: 'opening', defaults: 'opening', you: 'you', account: 'you', profile: 'you', lid: 'lid', lock: 'lid', password: 'lid', sessions: 'lid', memory: 'memory', daybook: 'memory', carbon: 'memory', storage: 'storage', data: 'data', export: 'data', delete: 'data', about: 'about', credits: 'about' };
/** One line per thing that can be set. `id` is the data-set of its row. */
export const INDEX: { page: PageId; id: string; title: string; words: string }[] = [
  { page: 'look', id: 'light', title: 'Daylight or lamplight', words: 'dark mode light theme night automatic clock hours evening' },
  { page: 'look', id: 'finish', title: 'Desk finish', words: 'background wallpaper colour desk surface own colours cabinet pink green blue' },
  { page: 'look', id: 'ink', title: 'Ink colour', words: 'accent colour highlight buttons links selection' },
  { page: 'look', id: 'scale', title: 'Text size', words: 'font size bigger larger smaller zoom read' },
  { page: 'look', id: 'contrast', title: 'Stronger lines and text', words: 'contrast accessibility borders eyes' },
  { page: 'look', id: 'motion', title: 'Motion', words: 'animation movement reduce calm effects' },
  { page: 'look', id: 'reset-look', title: 'Put the look back', words: 'reset default original' },
  { page: 'holes', id: 'pins', title: 'Apps in the pigeonholes', words: 'pin dock taskbar favourites order launcher shortcuts' },
  { page: 'drawers', id: 'drawers', title: 'Drawers', words: 'workspaces desktops virtual spaces rename order' },
  { page: 'notices', id: 'quiet', title: 'Quiet: nothing pops up', words: 'do not disturb silence focus mute all notifications' },
  { page: 'notices', id: 'muted', title: 'Notices per app', words: 'notifications mute app silent bell' },
  { page: 'opening', id: 'defaults', title: 'Default apps', words: 'file type ending extension open with association' },
  { page: 'you', id: 'picture', title: 'Picture', words: 'photo avatar portrait crop' },
  { page: 'you', id: 'name', title: 'Your name', words: 'display name username rename' },
  { page: 'you', id: 'colour', title: 'Your colour', words: 'avatar colour chat' },
  { page: 'lid', id: 'lock-after', title: 'Pull the lid down by itself', words: 'auto lock idle timeout minutes screen' },
  { page: 'lid', id: 'password', title: 'Change your password', words: 'security sign in secret' },
  { page: 'lid', id: 'sessions', title: 'Where you are signed in', words: 'sessions devices sign out browsers log out everywhere' },
  { page: 'memory', id: 'daybook', title: 'Daybook', words: 'history activity log privacy pause' },
  { page: 'memory', id: 'clear-daybook', title: 'Tear pages out of the daybook', words: 'clear delete history activity' },
  { page: 'memory', id: 'carbon', title: 'Carbon copies', words: 'clipboard history copy paste privacy pause clear' },
  { page: 'storage', id: 'room', title: 'What takes room', words: 'storage usage disk space size' },
  { page: 'storage', id: 'trash', title: 'Empty the Trash', words: 'bin deleted free space' },
  { page: 'storage', id: 'copies', title: 'Earlier copies of files', words: 'versions history free space clean' },
  { page: 'storage', id: 'biggest', title: 'Biggest files', words: 'large size space' },
  { page: 'data', id: 'export', title: 'Download everything', words: 'export backup zip data takeout' },
  { page: 'data', id: 'delete', title: 'Delete the account', words: 'remove close erase forever' },
  { page: 'about', id: 'version', title: 'Version', words: 'about release number' },
  { page: 'about', id: 'credits', title: 'Credits', words: 'licences open source fonts libraries' },
];

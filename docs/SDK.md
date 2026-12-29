# Building an app for Rolltop

An app is a folder `web/apps/<id>/` with `manifest.ts`, `index.tsx` and usually `style.css` (imported from index.tsx; every selector starts with `.app-<id>`). It is found by the build automatically.

```ts
// manifest.ts
import type { Manifest } from '@rt/sdk';
export default {
  id: 'notes', name: 'Notes', blurb: 'Linked notes in Markdown', category: 'work', // work | make | talk | tools | play | system
  icon: 'notes', tone: 'moss', size: { w: 960, h: 640, minW: 340, minH: 320 },
  opens: ['.md'],            // file endings this app opens; first app listed for an ending is the default
  creates: { label: 'New note', args: { new: true } }, // optional, shown in Find and the pigeonhole's menu
  single: true,              // optional: only one window
  keywords: ['markdown'],
} satisfies Manifest;
```

```tsx
// index.tsx
import { AppProps, files, store, os } from '@rt/sdk';
import { Button, Toolbar } from '@rt/kit';
import './style.css';
export default function Notes({ win, args }: AppProps) { ... }
```

`args` is what the opener passed (`{ fileId }` for files, `{ id }` for records). When a `single` app is opened again, `args` changes.

## win

`win.id` `win.focused` `win.width` `win.height` (live content size) `win.setTitle(text)` `win.setBadge(n)` `win.close()`
`win.state` / `win.setState(patch)`: small JSON kept with the window on the server. Use it for the open file id, tab, scroll, so a reload brings the same view back.
`win.onBeforeClose(async () => boolean)`: return false to stay open. Documents using `useDocument` do not need it.
`useKeys(win, { 'mod+s': fn, 'escape': fn, 'mod+shift+z': fn })`: only fires while this window is focused. `mod` is Ctrl or Cmd. `mod+k`, `mod+shift+l` and `alt+1..9` belong to the desk. Single-letter shortcuts are ignored while typing in a field.

## Files

All file work goes through `files`. A node: `{ id, parentId, name, kind: 'file'|'folder', mime, size, rev, path, starred, tags, createdAt, modifiedAt, trashedAt, meta }`.

`files.list(parentId|path)` `files.get(id)` `files.byPath(path)` `files.mkdir(parent, name)` `files.ensure('/Notes')` (makes the folder if missing)
`files.readText(id)` `files.readJson(id)` `files.readBlob(id)` `files.url(id)` (for img/audio/video src) `files.thumb(id)`
`files.create(parent, name, data, { onConflict: 'rename'|'replace'|'fail' })` `files.write(id, data, { rev })` (409 error `conflict` if someone saved in between)
`files.update(id, { name, parentId, starred, tags, meta })` `files.copy(id, parentId?)` `files.trash(id)` `files.restore(id)` `files.destroy(id)`
`files.versions(id)` `files.versionText(id, rev)` `files.restoreVersion(id, rev)` `files.search(q)` `files.recent()`
`useFolder(parentId|path)` gives `{ items, loading, error, reload }`, live. `useFile(id)` gives a live node.

**Documents: always use `useDocument`.** It loads, autosaves (800 ms after the last change, and at close, hide and lock), handles the case that another window saved, and never drops later edits.

```tsx
const doc = useDocument<Sheet>(fileId, { parse: (text) => JSON.parse(text), serialize: (v) => JSON.stringify(v), win });
doc.value; doc.set(next | (prev) => next); doc.status // 'loading'|'saved'|'unsaved'|'saving'|'conflict'|'error'
doc.saveNow(); doc.node; doc.rename(name); doc.reload();
<SaveState doc={doc} />  // the standard "Saved 14:02" label
```

`useUndo(initial)` gives `{ value, set, undo, redo, canUndo, canRedo, reset }` for undo stacks (`set(v, { merge: 'typing' })` merges quick steps).

## Records (small structured data)

`store('tasks.items')` is a per-user collection on the server, live in all tabs and windows. The first part must be your app's id. Records are `{ id, ...yours, createdAt, updatedAt }`, up to 256 KB each.

```ts
const { items, ready } = useCollection<Task>('tasks.items');
await store('tasks.items').put({ id?, ...data });   // creates or replaces, returns the record; shows at once, rolls back on failure
await store('tasks.items').patch(id, { done: true }); await store('tasks.items').remove(id); await store(..).putMany([...]);
const [view, setView] = useSetting('tasks.view', 'list');  // small per-user setting, live
```

## Desk

`os.open(appId, args)` `os.openFile(node)` `os.toast('Moved to Trash', { action: { label: 'Undo', run } })`
`os.notify({ title, body, app, args })` (goes to the bell, kept on the server) `os.confirm({ title, body, action: 'Delete', danger: true })` `os.prompt({ title, label, value, action })` `os.choose({ title, options })`
`os.pickFile({ endings: ['.csv'], title })` → node or null. `os.pickSave({ name, ending, folder })` → `{ parentId, name }` or null.
`os.copy(text)` (clipboard, also kept as a carbon) `os.remindAt({ at, title, body, app, args, key })` (fires from the server even if the app is closed; same `key` replaces) `os.cancelReminder(key)`
`os.log({ app, verb, title, args })` writes a line into the daybook. File edits are logged for you.
`os.ties.list(ref)` `os.ties.add(a, b)` `os.ties.remove(id)` with `ref = { type: 'file'|'task'|'event'|..., id, title, app, args }`; `<TiesPanel subject={ref} />` shows and edits them. `os.registerSearch` is not needed: give the server a `search` entry instead (see `server/routes/search.js`).
`useMe()` `{ id, username, displayName, colour }`. `useUsers()` other people on this desk.
`api.get/post/patch/put/del(path, body)` for your own server route. `live.on('type', fn)` for push messages. `useLive(type, fn)`.

## Rules that are checked

- No `localStorage`, `sessionStorage`, `indexedDB`, no `alert/confirm/prompt` from the browser, no `Date.now()` guesses for the user's day: use local time from `new Date()`.
- Defaults for dates are never in the past. A new event at 19:40 suggests 20:00 today, not 9:00.
- Escape closes the smallest thing open and never throws typed text away: commit it or keep it.
- An effect must not steal the focus while the person types. Live updates must not replace the field being typed in.
- Your app must survive: a slow typist (300 ms per key for 15 seconds), a reload in the middle, a second window with the same file, an empty account, a 360px wide window, both themes.

## Kit (`@rt/kit`)

All take `className` and `style` where it makes sense.

`Icon {name,size?}` `Button {icon?,variant?:'plain'|'primary'|'danger'|'quiet',size?:'s'|'m',busy?}` `IconButton {icon,label,active?,size?}` `Toggle {checked,onChange,label}` `Checkbox {checked,onChange,label?}` `Segmented {value,onChange,options:[{value,label,icon?}]}` `Select {value,onChange,options:[{value,label}],label?}` `Slider {value,min,max,step?,onChange,label,format?}`
`TextField {value,onChange(text),label?,placeholder?,icon?,onEnter?,autoFocus?}` `TextArea` `NumberField {value,onChange,min?,max?,step?}` `SearchField {value,onChange,placeholder}` `DateField {value:'YYYY-MM-DD',onChange}` `TimeField {value:'HH:MM'}` `ColourField {value,onChange,swatches?}` `TagField {value:string[],onChange}`
`Toolbar` `ToolbarGroup` `Spacer` `StatusBar` `Sidebar {width?,collapsible?}` `SidebarItem {icon?,active?,count?,onClick}` `Split {side,main,sideWidth?,collapseBelow?}` (side slides over on narrow windows) `Tabs {value,onChange,tabs:[{id,label}]}`
`Menu {trigger,items}` and `openMenu(event, items)` for context menus. items: `{label,icon?,run?,danger?,disabled?,checked?,keys?,items?}` or `'-'`.
`Popover {trigger,children}` `Dialog {open,onClose,title,children,actions,width?}` (inside the window) `Tooltip {text}`
`List {items,rowHeight,render,selected?,onSelect?}` (virtual) `Table {columns,rows,sort,onSort,onRowOpen,selected,onSelect}` (virtual) `EmptyState {icon,title,body,action?}` `Loading` `ErrorState {error,retry}` `Progress {value}` `Badge` `Tag {tone?,onRemove?}` `Avatar {user,size?}` `Kbd`
`SaveState {doc}` `TiesPanel {subject}` `VersionsPanel {fileId,onRestored}`

## Trying your work

`python3 tools/try.py --help`. In a script:

```python
import sys; sys.path.insert(0, 'tools')
from try_rolltop import desk          # starts a server on a free port with its own data and waits for a browser slot
with desk(apps=['notes'], user='ana') as d:   # builds only these apps plus the shell
    w = d.open('notes')               # Playwright locator of the window
    w.get_by_role('button', name='New note').click()
    d.page.keyboard.type('hello', delay=40)
    d.shot('notes-new')               # tests/shots/notes-new.png, look at it with Read
    d.errors                          # console errors and failed requests; must be empty
```

At most 4 browsers run at once on this machine (2 cores). Keep scripts short, close the desk when done. Never start your own server on a fixed port.

## Handing in

1. `npm run check` is clean (types for your folder, forbidden APIs).
2. You looked at screenshots in day and lamplight, at 1300, 800 and 360 wide.
3. `qa/features/<app>.json` lists every feature: `[{ "part": "Notes", "feature": "Pin a note", "how": "open a note and click the pin; it moves to the top of the list and stays there after a reload", "status": "built" }]`. One line is one thing a person can try with the mouse and keyboard in under a minute, with exact labels. No API calls.
4. `tools/commit.sh "Notes: pin notes" web/apps/notes qa/features/notes.json` commits and pushes only your paths. Commit after every working step.

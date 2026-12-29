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

Every component takes `className` and `style` where it makes sense, and passes other attributes on to its button or input. All rules in `kit.css` have no weight (`:where`), so one class of yours is enough to adjust something. The styles are already on the page: do not import them.

**Buttons.** `Icon {name,size?,title?}` (over 300 icons, see `web/kit/icons.tsx`; an unknown name draws a crossed box and logs an error) `fileIcon(node)` gives the icon name of a file. `Button {icon?,iconAfter?,variant?:'plain'|'primary'|'danger'|'quiet',size?:'s'|'m',busy?,active?,wide?,tooltip?}` `IconButton {icon,label,active?,size?,keys?,variant?,count?,busy?}` (label is the tooltip; `keys='mod+b'` is shown in it, not listened to) `Toggle {checked,onChange,label,hint?,hideLabel?,side?:'end'}` (`side='end'` for settings rows) `Checkbox {checked:boolean|'mixed',onChange,label?}` `Segmented {value,onChange,options:[{value,label,icon?}],label?,iconOnly?}` `Slider {value,min,max,step?,onChange,onCommit?,label,hideLabel?,format?}`

**Fields.** All take `label?` (above the field; `hideLabel`, or being in a `Toolbar`, keeps it for screen readers only), `hint?`, `error?`.
`TextField {value,onChange(text),placeholder?,icon?,after?,onEnter?(text),autoFocus?,type?,ref?}` `TextArea {value,onChange,rows?,grow?,maxRows?,onEnter?}` `SearchField {value,onChange,placeholder}` `NumberField {value:number|null,onChange,min?,max?,step?,unit?,plain?,decimals?}` (calls `onChange` on blur, Enter, arrows and the buttons, never while typing) `Select {value,onChange,options:[{value,label,icon?,hint?}],placeholder?,quiet?}` (a button with a list: in tests click it, then click the `option`) `DateField {value:'YYYY-MM-DD'|'',onChange,min?,max?,clearable?,weekStart?}` `TimeField {value:'HH:MM',onChange,every?}` `ColourField {value,onChange,swatches?,compact?,swatchesOnly?}` `TagField {value:string[],onChange,suggestions?}`. For something of your own: `Field {label,hint,error}` around it. Also `MonthGrid {value,onChange,marked?}`, `ColourPicker`, `dayString(date)`, `parseDay(text)`.

**Layout.** `Toolbar {label?}` `ToolbarGroup` `Spacer` `StatusBar` `Tabs {value,onChange,tabs:[{id,label,icon?,count?,onClose?}],after?}`
`Split {side,main,sideWidth?=220,collapseBelow?=560,sideLabel?='List',edge?:'right',resizable?,startOpen?,bar?}`: when the Split itself is narrower than `collapseBelow`, the side slides over the main part and a thin bar with a button named `sideLabel` opens it. If you have your own toolbar, set `bar={false}` and put `<SplitButton />` in it. Choosing a `SidebarItem` or a `List` row closes the slide-over; for your own buttons call `useCloseSide()`. `useSplit()` gives `{narrow,open,setOpen,toggle}`.
`Sidebar {title?,tools?,footer?,width?,collapsible?,collapsed?,onCollapse?}` (no `width` inside a Split) `SidebarItem {icon?,tone?,active?,count?,indent?,tools?,onClick}` `SidebarHeading`

**Floating.** `Menu {trigger,items,align?}` and `openMenu(event, items)` for context menus. items: `{label,icon?,run?,danger?,disabled?,checked?,keys?,hint?,items?}`, `{heading}` or `'-'`; `false` and `null` are skipped. `items` of a Menu may be a function.
`Popover {trigger,children,align?,width?,label?}` (children may be `(close) => ...`; `open` and `onOpenChange` if you want to steer it) `Tooltip {text,keys?}` around one element.
`Dialog {open,onClose,title,children,actions,width?,onSubmit?}`: inside the window, Enter in a one-line field calls `onSubmit`. It does not close on a click outside, so nothing typed is lost. The first field gets the focus; put `data-autofocus` on something else to change that.
Menus, popovers and dialogs keep their Escape and their keys to themselves: your `useKeys` does not fire.

**Lists.** Both fill their parent, so the parent needs a height (`min-height: 0` in a flex column). Rows need an `id`, or pass `getId`. `rowHeight` is meant for the normal text size and grows with the text size setting.
`List {items,rowHeight?,render(item,{index,selected}),selected?:id,onSelect?(item),onOpen?(item),onContextMenu?(event,item),onDelete?,getText?,label,empty?}`: the arrow keys select, `getText` allows jumping by typing.
`Table {columns:[{key,label,width?,align?:'end',render?(row),sortable?,hideBelow?,text?}],rows,sort:{key,dir:'asc'|'desc'},onSort,onRowOpen?(row),selected:ids,onSelect?(ids),onRowContextMenu?,onDelete?(ids),rowProps?,label,empty?}`: it does not sort by itself, use `sortRows(rows, sort)`. For grids of your own: `useVirtual(ref, count, rowHeight)`.

**Telling.** `EmptyState {icon,title,body,action?}` (action: a Button or `{label,run,icon?}`) `Loading {label?,inline?}` `ErrorState {error,retry?,title?}` `Progress {value?,max?=1,label}` (no value: runs) `Badge {tone?:'plain'|'brass'|'accent'|'good'|'warn'|'bad'}` `Tag {tone?,onRemove?,onClick?,active?}` `Avatar {user,size?,showOnline?}` `Kbd {keys}`

**Documents.** `SaveState {doc}` `TiesPanel {subject}` `VersionsPanel {fileId,onRestored(node)}`

**Helpers.** `cx(...)` `readableOn(hex)` (text colour for a fill) `toneColour('moss')` `formatKeys('mod+s')` `useSize(ref)`. Colours, spacing (`--s-1`..`--s-16`), type (`--t-12`..`--t-34`), shadows and layers are in `web/kit/tokens.css`: use the variables, never fixed colours, so that lamplight works, and `rem` or `--t-..` for type, so that the text size setting works.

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

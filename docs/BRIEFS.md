# Briefs

These say what each app must be good at. Inside that, the design and the extra ideas are yours: surprise us with something a person would want to keep using. Finish the core first.

## All apps

- Files go through `files` / `useDocument`, small data through `store` / `useCollection`, preferences through `useSetting`. New files go into a sensible folder made with `files.ensure` (`/Notes`, `/Documents`, `/Sheets`, ...), are named by the person or from the content, never "Untitled (17)".
- Support `args` that others will use: `{ fileId }`, `{ id }`, `{ new: true }`, and the ones named below.
- Use string where it makes sense: a `TiesPanel` in the details of an item, with a `Ref` that opens it again.
- Right-click menus for items. Undo for changes. Print or export where people expect it.
- Tone and icon per app are fixed here: (tone, icon).

## Wave 1

**files, "Files"** (moss, files). The cabinet. List, grid and columns views; sidebar with places (Cabinet, Lately, Starred, Trash, tags, folder tree); breadcrumb you can type in; sort, filter, multi-select with rubber band, shift and ctrl; drag to move (into folders, tree, breadcrumb) and drop files from the computer to upload with progress; copy, cut, paste, duplicate, rename in place, tags, star, new folder, new file of any type an app offers; preview pane (images, text, markdown, audio, video, pdf, zip contents) and Space for a quick look; details with size, dates, tags, ties and earlier copies (look at and bring back a version); Trash with restore and empty; search by name and content with snippets; download file, folder or selection as zip; unzip; storage use; open with another app. Args: `{ folderId }`, `{ selectId, preview }`.

**notes, "Notes"** (brass, notes). Linked Markdown notes as `.md` files in `/Notes` with folders. Live-styled Markdown editor (CodeMirror 6 with own decorations: headings, bold, lists, checkboxes you can click, code, quotes, links, images pasted or dropped into /Notes/Pictures), `[[wikilinks]]` with completion and creating on click, backlinks and unlinked mentions, tags, a map of links you can move around in, daily note, templates, outline, full-text search with highlights, pin, recently used, rename that updates links, word count, export as HTML or print, import .md.

**write, "Write"** (ink, write). A word processor for real documents (`.doc` JSON of your own, opens `.txt`, `.md`, `.html` as import, exports `.docx`, `.html`, `.md`, `.txt` and prints/PDF through the browser). Pages on a desk with real page breaks or a continuous view, styles (title, headings, body, quote, code), fonts and sizes from the bundled ones, colour, highlight, lists, checklists, tables with row/column tools, images with resize and caption, links, footnotes, page header/footer with page numbers, table of contents, find and replace, outline pane, comments in the margin, word goal, focus mode, templates (letter, report, minutes, CV). You may use ProseMirror or TipTap (MIT) as the engine. Letters can be sent with Post (`os.open('post', { compose: { subject, body, attach: [fileId] } })`).

**sheets, "Sheets"** (moss, sheets). A spreadsheet that feels right under the fingers: click and type, F2, arrows, Tab, fill handle with series, formulas with point-and-click references and coloured ranges, 120+ functions (math, text, date, logic, lookup incl. XLOOKUP, statistics, finance, FILTER/SORT/UNIQUE spilling), relative/absolute references, named ranges, cross-sheet references, correct recalculation order and cycle errors, number formats (currency, percent, date), styles, borders, merge, column/row resize, insert, delete, hide, freeze, sort, filter, conditional formatting, data validation with drop-downs, charts (bar, line, area, pie, scatter) that live in the sheet, comments, find, multiple sheets, undo, CSV and XLSX import/export, 50,000 rows without lag (canvas or virtual grid). `.sheet` files.

**tasks, "Tasks"** (rust, tasks). Records `tasks.items`: `{ title, note, due: 'YYYY-MM-DD', time: 'HH:MM', done, doneAt, priority 0..3, project, tags[], parent, order, repeat, remind, section }`. Quick add that understands "Pay rent tomorrow 9am !high #home every month" and shows what it understood while typing; Today, Upcoming, by project, tags, done; subtasks, sections, drag to order, board view, a week planner, repeating tasks done right, reminders through `os.remindAt`, search, bulk edit, undo everywhere, keyboard first, statistics that are true. Badge = due today and overdue. Args `{ id }`, `{ text }`.

**calendar, "Calendar"** (sky, calendar). Records `calendar.events`: `{ title, start: ms, end: ms, allDay, day, endDay, calendar, place, note, repeat (rule), except[], remind[] }` and `calendar.calendars`. Month, week, day, agenda and year; drag to create, move and stretch; overlapping events laid out well; repeating events with "this one / this and later / all"; several calendars with colours; reminders; quick add in words; time zones per event; ICS import and export; tasks with a date shown; search; print. Server route `GET /api/calendar/range?from=&to=` → `{ events: [{ id, title, start, end, allDay }] }` with repeats expanded (used by the desk's Today panel); put the shared repeat logic in one tested file used by both sides. Args `{ day }`, `{ id, day }`, `{ new: { title, start } }`.

**settings, "Settings"** (ink, settings). Every setting of the desk in one place: look (`desk.light`, `desk.accent` incl. own colour, `desk.finish`, `desk.scale`, `desk.motion`), pigeonholes (`desk.pins` order and choice), drawers, notices (`desk.muted` per app), the lid (`desk.lockAfter`, change password, open sessions and closing them), account (name, picture with crop, colour), default apps per file ending, storage with what takes room, daybook on/off and clearing, export of everything as a zip and deleting the account (server route, needs the password), about with version and credits. Searchable. `args.page`.

**board, "Board"** (plum, board). An endless whiteboard, `.board` files. Pen with smoothing, highlighter, eraser, shapes, connectors that stay attached and route well, sticky notes, text, images, frames, tables; select, group, align, distribute, layers, lock, snap and guides, copy and paste, zoom and mini map, templates (mind map, kanban, week, story map), presentation by frames, export PNG and SVG, pictures by drag. Text typed into a note is never lost (Escape keeps it). Fast with 1,000 items.

**photos, "Photos"** (rose, photos). All pictures in the cabinet. Timeline by month, albums, favourites, places if EXIF has them (as coordinates, no map service), import by drop; viewer with zoom, pan, keys, slideshow, info with EXIF; editor that keeps the original (crop with ratios, straighten, rotate, flip, light, contrast, warmth, saturation, sharpness, vignette, filters of your own, text, drawing, compare with before, save copy or over it with an earlier copy kept); collage maker; bulk rename, resize and convert; export.

## Wave 2

**slides, "Slides"** (rust, slides). `.slides`. Slide canvas with text, shapes, images, tables, charts from numbers, icons; themes with matching colours and type; layouts; align and snap; groups; order; transitions and simple builds; speaker notes; presenter view with timer and next slide (second window or same window); overview sorter; master with footer and numbers; import of an outline (Markdown); export PDF by print, PNG, HTML that runs alone.

**paint, "Paint"** (rose, paint). Raster painting with layers (`.paint`, PNG export): brushes with pressure, size, softness and texture, eraser, bucket with tolerance, line and shapes, text, selection (rect, lasso, wand) with move, copy, transform, gradient, clone stamp, smudge, blur, layer modes and opacity, adjustments and filters, symmetry mode, colour wheel with palettes and dropper, zoom and rotate the canvas, resize canvas, open any picture, 60 steps of undo.

**post, "Post"** (sky, mail). Letters between people on this desk, over `/api/post` (see `docs/SERVER.md`). Three panes that fold on small widths; threads; rich compose (Markdown under the hood, looks formatted), people completion, attachments from the cabinet or by drop, drafts that never get lost, undo send, send later, labels, stars, archive, search with operators, rules, signature, templates, bulk actions, keys, print. Badge = unread. Args `{ letterId }`, `{ compose }`.

**chat, "Chat"** (teal, chat). Over `/api/chat`: rooms and direct talks, replies, reactions, edit, delete, mentions, files and pictures inline, typing, read marks, presence, search, unread separator, drafts per conversation, link to tasks ("Make a task of this"). Badge = unread.

**people, "People"** (plum, people). Contacts (`people.contacts`): names, photos, several phones/mails/addresses, birthdays (offer to put them in the calendar), notes, groups, favourites, custom fields, duplicates finder and merge, vCard and CSV import/export, the desk's own users with "write a letter" and "chat", what is tied to them.

**code, "Code"** (ink, code). Editor for projects in the cabinet: file tree, tabs, CodeMirror 6 with languages (JS/TS, HTML, CSS, JSON, Python, Markdown, SQL...), search in project, multi cursor, format for JSON/JS/HTML/CSS where possible, live preview of web pages in a sandboxed frame with console, run JavaScript in a worker with output, diff against earlier copies, snippets, templates (web page, game loop, script), problems list for JS/JSON.

**terminal, "Terminal"** (ink, terminal). A real shell over the cabinet: quoting, variables, pipes, redirection, globs, `&&`, `||`, `;`, scripts (`.sh`) with if/for/while/functions, history with search, completion, tabs and split; 60+ commands (ls, cd, cat, grep, find, sed basics, awk-like cut, sort, uniq, wc, head, tail, tree, du, zip, unzip, diff, base64, sha256, date, cal, bc, jq-like json, open, edit, task, note, remind, history, man for each), good errors, colours, Ctrl+C. Works on files other apps see at once.

**reader, "Reader"** (brass, reader). PDF (pdf.js), EPUB, Markdown and plain text: library with covers and progress, contents, search, highlights and notes with a list and export, bookmarks, themes, type size and width, two pages, remembers the place, look up the marked words in your notes, read aloud with the browser's voice if there is one.

**player, "Player"** (plum, music). Music and other sound in the cabinet: library by artist, album, title from tags (ID3, FLAC, MP4, OGG), covers, queue, playlists, shuffle, repeat, gapless-ish, crossfade, equaliser, visualiser, lyrics (.lrc), sleep timer, speed for spoken word, keeps playing while tucked away, media keys. Comes with a few original pieces made by our own synthesiser code (rendered on demand, credited to Rolltop) so it is not silent on day one.

**studio, "Studio"** (rust, studio). Make music: tracks with synth (oscillators, filter, envelopes, LFO), drum machine with synthesised kits, sampler for cabinet sounds; pattern grid and piano roll; song arrangement; mixer with pan, sends, reverb, delay, compressor; swing, scales helper, keyboard play and record with quantise; templates; `.tune` files; WAV export to the cabinet; exact timing (lookahead scheduler).

**clock, "Clock"** (sky, clock). World clock with a day/night line and a meeting planner across zones, alarms (ring from the server's reminders even when the app is closed, snooze, days of the week), several timers at once with names, stopwatch with laps, focus timer with rounds, log and soft sounds made in the browser. Sounds are synthesised.

**calculator, "Calculator"** (brass, calculator). A paper tape you can edit: every line stays, change a number and the rest follows, names for results, percent the way people mean it; scientific functions; units and dates in words ("3 ft in cm", "days until 24 Dec"); programmer view; graph plotter with zoom, trace, roots; tape saved and printable.

## Wave 3

**index, "Card index"** (plum, index). Your own card catalogue (a small database): boxes with fields (text, number, date, choice, several choices, checkbox, link, file, rating, relation to other boxes, formula), views (cards, table, board by a choice field, gallery, calendar), filter, sort, group, forms, templates (books, recipes, plants, collection, job applications), CSV in and out, card page with ties.

**ledger, "Ledger"** (moss, ledger). Money: accounts, entries with splits, categories, transfers, repeating entries, budgets by month, goals, reports with true charts, import CSV with column matching, search and filter, reconcile, several currencies with own rates.

**study, "Study"** (teal, study). Flashcards with real spaced repetition (FSRS or SM-2, implemented by us, tested), decks, card types (basic, reversed, cloze, picture, typed answer), study session with keys, statistics, import CSV/Markdown, make cards from a note, `study.cards`.

**almanac, "Almanac"** (ink, almanac). Computed, never fetched: sunrise, sunset, twilight, moon phase and rise, planets tonight, a star map for your place and time you can turn, seasons, eclipses in the coming years, day length over the year, a big list of cities plus own coordinates, holidays by rule for several countries, on-this-desk history. Checked against known values in tests.

**daybook, "Daybook"** (rust, daybook). Two halves: what the desk noticed (timeline by day from `/api/daybook`, reopen things, filter, how the day went) and what you write (journal entry per day with mood and photos, prompts, streak, calendar heat map, search, "a year ago"). Private; can be paused.

**video, "Video"** (teal, video) and **recorder, "Recorder"** (rust, recorder). Player with chapters you set, speed, subtitles (.srt/.vtt), frame grab into Photos, trims noted as clips; recorder for voice, camera and screen with levels, pause, trim, markers, save to the cabinet, good handling when a permission is refused.

**vector, "Drafting table"** (sky, vector). Precise vector drawing: pen tool with curves, node editing, shapes, boolean operations, stroke and fill, gradients, text, layers, grid, guides, dimensions, align, artboards, SVG in and out, `.vector`.

**monitor, "Engine room"** (moss, monitor). What is really going on: storage, sessions, connections, server load and memory, open windows with a way to close them, recent errors, reminders waiting, true numbers with small charts.

**standing, "Standing orders"** (brass, standing). Rules that run on the server: when (a file lands in a folder, a time comes, a task is done, a letter arrives, a tag is added) then (move, rename by pattern, tag, copy, make a task, make a note from a template, notify, letter). Try-out before switching on, log of runs, undo of the last run. Never loops.

**slips on the desk** (shell). Paper slips that lie on the desk surface under the windows, per drawer: write, colour, resize, turn into a task, note or event; small live cards too (clock, next event, tasks due, a picture, a note).

**games** (one app each, category play): **chess** with own engine in a worker (levels, analysis bar, hints, PGN, clocks, two players on this desk live), **patience** (Klondike draw 1/3, Freecell, Spider; hints, undo, auto-finish, statistics; own card drawings), **sudoku** (generator with graded unique puzzles, notes, checks, hints that explain), **mines** (first click safe, no-guess mode, chording, best times), **nonogram** (solvable by logic, sizes, own editor), and one game of our own invention that fits the desk.

**manual, "Manual"** (brass, manual). How to use everything, searchable, with "open this app" buttons, written for people.

**carbon, "Carbon copies"** (sky, carbon). The clipboard history: search, pin, name, paste into the window that had the focus or copy again, clean up.

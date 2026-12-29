# Rolltop: the plan

A desk in the browser. You sit down, the lid rolls up, and everything is where you left it. When you leave you pull the lid down, and it is really locked.

## What makes it different

1. **The lid.** Locking pulls a slatted lid over the desk. The lock lives on the server: the session answers nothing but "unlock" until the password is right. Reload, new tab, back button: still locked.
2. **Pigeonholes.** The strip along the back of the desk holds apps, tucked-away windows and pinned files.
3. **Drawers.** Workspaces are drawers along the front edge. Each keeps its own windows and layout, saved on the server, so the same desk is there on another machine.
4. **String.** Any two things (a file, a task, an event, a letter, a card) can be tied together. Every tied item shows what it is tied to.
5. **Earlier copies.** Every file keeps its versions. Any version can be looked at and brought back.
6. **The daybook.** The desk remembers what you worked on, day by day, and can reopen it.
7. **Carbon.** What you copy is kept as carbon copies you can paste again later.
8. **Nothing is made up.** No invented weather, no fake data, no dead buttons. The Almanac computes sun, moon and planets for real.

## Fixed rules (from the brief)

- `PORT=<n> ./start.sh` from a fresh copy starts everything on `127.0.0.1:<n>` (default 8080) and answers within 2 minutes.
- `FEATURES.md` lists only what works, one line per feature: `- <feature>: <how a person tries it>`. It is generated from `qa/features/*.json`, and a line gets in only after a second agent, not the builder, has tried it with real clicks.
- `CREDITS.md` names all outside code, fonts and icons with licenses. `REPORT.md` at the end.
- No copying of an existing web OS, app suite, OS look or named game. No AI services.
- Never rewrite git history. Never delete another role's files. Commit small and often.
- Hard stop: see `docs/CLOCK.md`. Read the time with `date -u`, never guess it.

## Privacy rules (binding, checked by tests)

- All user data lives on the server and every query is scoped by the signed-in user.
- **No `localStorage`, `sessionStorage`, `indexedDB`, `caches` or non-session cookies anywhere in `web/`.** `npm run check` fails on them.
- Nothing of one user may be left in the page after sign-out: sign-out, lock and user change do a full page load.
- Another user's id must give 404, never 403 with details.
- Uploaded HTML and SVG never run with the desk's origin.

## Stack

- Server: Node 22.13+, plain ESM JavaScript, built-in `node:sqlite`, `ws`. No framework. File contents in `DATA_DIR/blobs`, content-addressed.
- Web: React 19 + TypeScript, bundled by esbuild in under two seconds at start. One lazy chunk per app.
- Libraries are allowed when they save real work (CodeMirror, pdf.js...). Add them to package.json and to `CREDITS.md`.

## Layout of the repository

```
start.sh  package.json  PLAN.md FEATURES.md CREDITS.md REPORT.md
server/   main.js http.js db.js auth.js live.js  routes/*.js (auto-loaded)
web/      main.tsx  shell/  sdk/  kit/  apps/<id>/{manifest.ts,index.tsx,style.css}
tools/    build.mjs check.mjs features.mjs commit.sh try.py
tests/    server/*.test.mjs   e2e/<area>.py
qa/       features/<area>.json   bugs/<area>.md
docs/     CLOCK.md SDK.md DESIGN.md STATUS.md
```

## Roles

The lead plans, reviews and integrates. Backend, frontend and design agents build. Tester agents try features they did not build. Quality agents attack: privacy, slow typing, reload, Escape, evening hours, small screens.

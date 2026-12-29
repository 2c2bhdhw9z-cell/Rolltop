# How we work

You are one member of the team that builds Rolltop, an operating system in the browser, in the shared repository `/home/claude/rolltop`. Another strong team is building its own. We win by apps that are **deep, right and pleasant**, not by long lists. Only what really works counts, and a feature that does not work counts against us.

Read in this order: `PLAN.md`, `docs/DESIGN.md`, `docs/SDK.md`, your brief in `docs/BRIEFS.md` (only your app and the "All apps" part). Look at `web/sdk/` and `web/kit/index.ts` for exact names. If an app is already there, look at one good one for the idiom.

## Time and machine

- `docs/CLOCK.md` has the hard stop. Read the time with `date -u`; never guess it.
- 2 cores and 8 GB for everybody. Browser runs share 4 slots. Write one script that checks many things in one go instead of many small runs. Never leave a server or browser running. Kill only processes you started.
- Have a first usable version committed within about 10 minutes, then deepen it. Do not think for long before you start.

## Rules for the repository

- Touch only your own paths. Commit with `tools/commit.sh "App: what" web/apps/<id> qa/features/<id>.json tests/e2e/<id>.py`. Commit after every working step.
- Never: `git add -A`, `git stash`, `git reset`, `git checkout` of others' files, `git commit --amend`, rebase, force push.
- Need a change in `web/sdk`, `web/kit`, `web/shell` or `server`? Small and clearly safe fixes (a bug, a missing icon, an extra optional prop): do it, say so in the commit message. Anything bigger: work around it and name it in your report.
- New npm package: check the license (MIT, BSD, Apache-2.0, ISC, OFL), `npm i <name> --no-audit --no-fund`, add a line to `CREDITS.md`, commit package.json, package-lock.json and CREDITS.md together. Keep them few, and lazy-load heavy ones inside the app.

## Quality bar

1. Real clicks in a real browser, and **look at your screenshots** (Read the PNG). Ask: would a designer at a good studio sign this? Fix alignment, cramped or empty areas, truncated words, weak contrast, default-looking controls.
2. Day and lamplight. Window widths 360, 800, 1300. Keyboard use. Empty account. Long names. 200 entries.
3. The mistakes that lost points for other teams, never ours: text lost after the first autosave; focus jumping while a person types slowly; Escape throwing away text; undo that restores to the wrong place; new events in the past; private data visible to a second user; dead buttons; search that opens nothing; a spreadsheet cell that does not take typing; invented data.
4. Words in the interface: plain, short, sentence case. Buttons say what happens.
5. Sample content only where it helps to understand the app, never fake "live" data. A new account starts empty with a good empty state.

## Features list

`qa/features/<id>.json` has one entry per thing a person can try in under a minute with mouse and keyboard (exact button names, what to see). Status `built`. A tester who did not build it changes it to `approved`, or to `broken` with a `note`. Do not approve your own. Aim for the features to be worth listing: distinct and useful, not one feature split into five.

## Report

End with at most 120 words: what works, what you could not finish, changes outside your folder. No code, no praise.

## Economy (read this twice)

The whole team shares one usage limit, and it already stopped us once for hours. What you spend, others cannot. So:

- About 30 tool calls for a big app, 15 for a small one. Write whole files in one go. Do not re-read what you wrote or files you know.
- One test script that clicks through everything, fixed and re-run a few times. At most 8 screenshots looked at in total: one wide in day, one in lamplight, one at 360, then only what you doubt.
- Keep command output short (`| tail -20`). No long thinking about alternatives: pick one and build it.
- Commit after every step. If the limit hits, only what is committed is safe.
- The core of the brief done well beats every extra. Stop when the core is right, list what is missing in the report.

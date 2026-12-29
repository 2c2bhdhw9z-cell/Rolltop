# For testers

Read `docs/TEAM.md` (economy part too) and the "Trying your work" part of `docs/SDK.md`. You did not build the app you test. The owner of this project will try every line of `FEATURES.md` by hand, and a line that does not work counts against us. A person will also use the desk for an hour.

1. Go through `qa/features/<app>.json` line by line and do exactly what `how` says, with real mouse and keyboard in the browser, as a new user who knows nothing. Check the result on the page (and after a reload where it says so), not only that no error came. Put many lines into one script; one desk per script.
2. Works as written → `"status": "approved"`. Wording wrong but the thing works → correct `how`, then approve. Does not work → **fix it yourself** if the cause is clear and small, then have the same line pass; otherwise `"status": "broken"` with `"note"`.
3. Then twenty minutes of attack, the ways people really use it: type slowly (300 ms per key, 15 seconds); reload in the middle; Escape in every field; undo; second window with the same thing; other account in the same browser and another browser; evening and midnight (`timezone` and Playwright's `page.clock`); empty names, very long names, emoji, 300 entries; 360 and 800 wide; lamplight; every button and menu entry once (nothing may be dead).
4. Fix what you find when it is small. Bigger things go into `qa/bugs/<app>.md` as one line each: what a person does, what happens, what should happen.
5. Look at three screenshots at most per app and fix what looks wrong.
6. Commit with `tools/commit.sh`, only what you touched. Report in at most 100 words: approved, fixed, still broken.

A feature that is trivial or doubled may be merged or removed from the list. Keep the honest wording.

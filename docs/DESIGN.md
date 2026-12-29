# Design

## Idea

A painted writing desk with real stationery colours: cabinet green for the furniture, **blotting-paper pink** for the desk surface, cool white paper for windows, blue-black ink for text and main actions, brass only where something needs attention. The one bold thing is the desk itself (pink surface, green pigeonholes, slatted lid). Windows are calm paper; apps are quiet and precise.

## Tokens (`web/kit/tokens.css`)

| Name | Day | Lamplight (dark) | Use |
|---|---|---|---|
| `--desk` | #E8B4B4 | #2A1E26 | desk surface |
| `--cabinet` | #1F4A41 | #13302B | pigeonholes, drawers, lid |
| `--cabinet-2` | #2C6156 | #1C433B | raised cabinet parts |
| `--paper` | #FCFCFA | #1D2226 | window body |
| `--paper-2` | #F1F3F1 | #252B30 | sidebars, toolbars |
| `--paper-3` | #E3E8E5 | #313940 | hover, wells |
| `--ink` | #1A2338 | #E9ECEF | text |
| `--ink-2` | #525C70 | #A9B2BD | secondary text (AA on paper) |
| `--line` | #D3D9D6 | #38414A | hairlines |
| `--accent` | #24418E | #9DB5FF | primary action, selection, links (user can change it) |
| `--on-accent` | computed | computed | text on accent, always at least 4.5:1 |
| `--brass` | #B9811A | #E0AE4B | focus ring, unread, attention |
| `--good` `--warn` `--bad` | #1E7A4C #9A6200 #B3261E | #6CCB95 #F0B95A #FF8F85 | states |

App tones (used for the pigeonhole glyph and the window's tab): `moss sky plum rust brass ink rose teal`.

Type: **Zilla Slab** 600 for window titles, headings and label plates. **Atkinson Hyperlegible Next** for everything else. **Atkinson Hyperlegible Mono** only for code, terminals and formulas. Base 14px/1.45, scale 12 13 14 16 20 26 34. Tabular numbers in tables.

Shape: paper has 3px corners, controls 5px, only avatars and toggles are round. Shadows fall down and to the right, tinted with the desk colour. Spacing in steps of 4.

## Rules

- Say what a thing is in plain words. Sentence case. No all-caps labels, no eyebrow labels, no "A · B · C" strings, no arrows on buttons, no emoji as icons.
- No gradient washes, no glass, no card grids where a list or table is right.
- Icons come from `<Icon name>` in the kit: one 20px line family, 1.6px stroke, drawn for Rolltop.
- Every app has: a useful empty state (what to do first, with the button), loading and error states, keyboard access, a visible focus ring, and works from 340px wide to full screen (test 360, 800 and 1300 wide windows).
- Every icon-only button has a label and tooltip. Text contrast is at least 4.5:1 in both themes.
- Motion only answers an action, 120 to 220 ms, and respects reduced motion. The lid is the one showpiece.
- Destructive actions are undoable (preferred) or confirmed. Escape never loses typed text.
- Two apps must not look like the same template. Shape each around its material: a spreadsheet is a grid, a calculator has a paper tape, a card index has cards.

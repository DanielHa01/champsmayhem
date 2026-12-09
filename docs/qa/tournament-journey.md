# Tournament Journey redesign — 2026-12-08

Implemented the presentation requirements in `note.md` (the repository has no
`notes.md`). Preserved existing uncommitted work and the current game mechanics.

## Changes

- Journey opens by default with only completed series summaries visible. Its
  full-width header shows the series win–loss record and collapses all children.
- One series opens at a time, revealing its recorded five-player opponent
  roster and played-map cards together. Changing or closing a series clears
  selected commentary. No separate Opponent or Maps toggles remain.
- Map cards fill the available width equally for two through five maps on
  desktop, retain an 88px height, and wrap into evenly distributed mobile rows.
  Portraits retain fixed 4:5 frames; historical logos, years and assigned roles
  remain visible. Power stays behind the existing debug toggle.
- A map with recorded commentary opens only its own chronological feed beneath
  the entire map row. Rows show round and unchanged recorded text with positive
  or negative accents. Commentary-free maps have no disclosure control.
- Visible and accessibility-facing generated opponent names are replaced by
  “Opponent”; Journey summaries omit opponent names. Saved internal identity
  and label fields, historical team names, final roster, inline champion MVP,
  and share text remain intact.
- New frozen series store the same map display sequence already used by live
  playback. Both playback and history now read these optional assignments.
  Existing saves without assignments remain compatible, unchanged, and display
  neutral numbered maps. Unknown map IDs use the neutral fallback. No random
  draws, ratings, outcome probabilities, rounds, commentary or MVP rules changed.

## Verification

Final commands used Node **24.23.0**, available in the local npm cache; prepend
its `node_modules/node/bin` directory to `PATH` on this machine. Chrome was used
via `PLAYWRIGHT_CHANNEL=chrome`. Browser checks needed permission to bind the
local preview server outside the sandbox.

| Command | Exit | Result |
| --- | --- | --- |
| `npm run lint` | 0 | No lint errors |
| `npm run typecheck` | 0 | Strict TypeScript passed |
| `npm test` | 0 | 154 tests passed across 9 files |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` | 0 | 73 passed, 1 intentionally skipped; 44.5s |
| `npm run qa:data` | 0 | Prepared dataset validation passed |
| `npm run build` | 0 | Static production build produced `dist` |
| `git diff --check` | 0 | No whitespace errors |

The skipped browser case checks desktop laptop dimensions and intentionally
does not run in the mobile project. Desktop viewport is 1440×1000; mobile is
360×800. Existing laptop, reduced-motion, draft/role-lock, refresh/skip, local
asset, clipboard fallback and exact champion/loss share tests also passed.

New browser regressions verify the three disclosure levels, mutual exclusion,
parent resets, keyboard activation, persisted opponent identity/provenance,
commentary content and ordering, no empty commentary controls, two through five
map widths/heights, legacy fallback, assigned artwork, normal play-through from
final to Journey, debug-only powers and save immutability. The new unit check
compares annotated maps against unmodified simulation output and RNG end state,
and restores both annotated and unassigned saves. Desktop and mobile screenshots
of the expanded Journey were inspected.

The missing disclosure controls and missing saved assignments were observed
failing before implementation. Independent review found the new-play map
assignment gap; it was fixed and covered by unit and browser regressions. The
first full run of the added play-through test exposed test-clock synchronization:
it now waits for the committed recap before advancing its 1500ms clock, following
the existing playback tests. Final complete runs above are green.

## Prepared data and limits

Validation used `data/champions.json`: schema 1, rating `v3-decimal`, data version
`2aed39626d19534e`, fingerprint `e341ddf36e85c4f2`; 484 cards, 473 eligible cards,
96 team versions and 275 distinct identities across 2021–2026. SHA-256:
`7d64823db374e243858e15aee5bb34b31b02abdbf6581ceb92374945b7e14d76`.
Low/high/Flex-heavy exclusion scenarios and all opponent bands passed the data
validator, including the stronger-than-90 roster witness (95.85 power).

Unit checks include synthetic fixtures and prepared-data tests; browser checks
use seeded runs from the prepared dataset. This report verifies this presentation
change. The 10,000-run balance studies were not rerun because simulation behavior
is unchanged; existing balance reports were left untouched. No deployment was
performed.

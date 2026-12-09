# Draft cards and results cleanup implementation plan

**Spec:** `note.md`; the owner's implementation request authorizes these UI changes.

**Approach:** Reuse the current roster strip and compact broadcast roster. Center fixed-size picker cards with wrapping CSS. Read journey opponents exclusively from `run.history`. No dependencies or engine changes.

- [x] Add browser regressions for one through five eligible cards, centered wrapped rows, long handles, Flex and debug states. Watch the sizing regression fail, then fix the picker CSS.
- [x] Add browser regressions for complete persisted opponent rosters, chronological group matches, champion MVP in its original slot, equal roster-card dimensions, loss omission, reload and debug visibility. Watch them fail, then update `RosterStrip`, `MatchHistory` and `Results` in `src/App.tsx` and associated styles.
- [x] Remove redundant copy throughout home, draft, review and tournament views; keep errors, accessibility, commentary, scores, provenance and help instructions. Use concise action labels and hide empty commentary sections.
- [x] Run lint, typecheck, all unit tests, production build, prepared-data validation and desktop/mobile Playwright. Record actual evidence in `docs/qa/draft-results-cleanup.md` and update `docs/qa/status.md`.

Review focus: dimensions independent of card count and debug fields; wrapped-row centering; stable assigned MVP slot; exact persisted opponents after reload; eliminated histories contain no unplayed stages; clipboard fallback preserves the existing exact share.

Work stays in the existing workspace to preserve the substantial uncommitted implementation that this request builds on. Simulation, RNG, save formats, progression, balance constants and prepared data remain outside this patch. No deployment.

Verification: 152 unit tests and 55 browser passes / one intentional mobile skip; lint, typecheck, build and prepared-data validation passed. Independent review found an announcement-region accessibility gap, resolved by keeping empty regions mounted and visually hidden; browser regression verified RED → GREEN. Evidence: `docs/qa/draft-results-cleanup.md`.

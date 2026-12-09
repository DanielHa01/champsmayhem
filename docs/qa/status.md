# Current implementation status

The latest `note.md` performance-driven commentary is implemented on **engine v1.7 / broadcast v3**. Final Node 24.23.0 verification: **183 unit tests passed**, **75 production Chrome desktop/mobile cases passed** with one intentional mobile skip, and lint, typecheck, build and prepared-data validation exited 0. The 60,000 prepared-pool commentary audit measured positive impact/mention correlations of 0.257–0.393, verified 352,042 five-call late-stage maps and replayed 600 complete saves. The separate full balance rerun matches every non-timing field of the preceding threshold/map report exactly. Frozen v2 commentary remains intact. See [current changes, commands and measured evidence](performance-commentary.md). No deployment was performed.

The following entries are historical.

The current `note.md` fair-MVP, five-call commentary and portrait update is implemented in **engine v1.6**. On Node 24.23.0: **153 unit tests** passed, **61 production Chrome desktop/mobile cases** passed with one intentional desktop-only check skipped on mobile, and lint, typecheck, build and prepared-data validation exited 0. The 100,000-championship mixed-power study measured MVP shares of 19.722–20.234%; 120,000 prepared/synthetic tournaments, 80,000 fixed series and 720,000 opponent generations completed with zero generation failures. All tournament outcomes and score distributions match the prior outcome-first report. Independent review's missing-broadcast restore gap was fixed with a failing-then-passing regression. See [current verification and measured balance](fair-mvp.md). Older saves require a confirmed restart. No deployment was performed.

The entries below preserve earlier implementations and verification history.

# MVP implementation status

The current `note.md` draft-card/results cleanup is implemented: centered fixed-size picker cards, an inline champion-only MVP in the original roster slot, complete persisted opponent rosters in the chronological tournament journey, debug-only powers and concise UI copy. Node 24.23.0 verification: 152 unit tests, 55 production Chrome desktop/mobile passes and one intentional mobile skip; lint, typecheck, production build and prepared-data validation exited 0. Independent review's live-announcement finding was fixed and covered by a failing-then-passing browser regression. See [current UI verification](draft-results-cleanup.md). The v1.5 engine, randomness, simulation timing, progression and saves were not changed by this task. No deployment or new balance measurements.

The following entries describe earlier versions of `note.md` and preserve their historical evidence.

The previous `note.md` match simulation UX revision is implemented on engine **v1.5**: persisted pre-match previews and Play, automatic 1.5-second recaps, scores in stage tabs, map between roster rows, debug-only powers, and a continuous current-map commentary feed. Final Node 24.23.0 checks: 152 unit tests; 43 production Chrome desktop/mobile passes and one intentional skip; lint, typecheck, build and prepared-data validation exited 0. The full balance audit reran with all non-timing outcomes identical to the previous outcome-first report. See [UX verification](simulation-ux.md). No deployment was performed.

The previous `note.md` requested outcome-first simulation, implemented in engine **v1.5**. Validation on Node 24.23.0: 149 unit tests passed, lint/typecheck/build/prepared-data checks passed; production Chrome had 39 browser passes and one intentional desktop-only skip on mobile. See [current outcome-first verification](outcome-first.md) and its raw report for 800,000 fixed series, 120,000 full tournaments and 720,000 valid opponent generations. Earlier reports below record prior versions of the engine and of `note.md`.


The previous `note.md` requested a compact esports broadcast dashboard. It preserves the existing v1.4 draft-first engine, frozen saves and champion-only MVP. See [dashboard verification](broadcast-dashboard.md) for current evidence; reports below describe earlier work and prior versions of `note.md`.

The 2026-12-04 draft-first balance update implements the latest `note.md` in engine v1.4. It replaces outcome-affecting form and the symmetric scale-32 logistic with calibrated base-power series odds. Existing draft, presentation, tactical commentary and MVP behavior is preserved. Current engine verification: 141 unit tests, lint, typecheck and prepared-data validation passed on Node 24.23.0. Balance verification: 120,000 full tournaments, 70,000 fixed BO5 trials and 720,000 valid opponent generations, with zero generation failures. Prepared 90.00 drafts won 97.97% of titles; 88.00 drafts won 90.35%. See [current balance evidence](balance.md). All 32 production-browser scenarios passed on desktop and mobile, including old-save confirmation, refresh, Skip and exact champion/loss shares. No deployment was performed.

All evidence below is historical; equal-power symmetry, outcome-affecting form, scale 32 and the original 20–35% strong-draft target are superseded by `note.md`.

The 2026-12-04 tactical broadcast replaces the prior five-call / winner-majority presentation policy with user-perspective commentary, configurable regular-round coverage and mandatory significant events. See [commentary verification](commentary.md) for current scope and checks. Older evidence below describes the behavior at the time it was recorded.

The prior local game update implemented the then-current requests: five spaced, winner-majority commentaries per late-stage map, clearer side styling, an opt-in debug display, automatic terminal results, animated team rolls, Play again returning home, a two-column match view and local portrait placeholders. Current verification on Node 24.23.0: 105 unit tests and 30 desktop/mobile browser scenarios passed; lint, typecheck, production build and prepared-data validation exited 0. See [current match presentation verification](match-presentation.md). No deployment was performed.

The sections below preserve the earlier MVP handoff and its evidence. The previously unverified interface/mobile fixes have now been covered by the passing production-browser suite; the balance measurements remain historical and were not rerun for this UI update.

## Delivered

- React, Vite, strict TypeScript, Tailwind, npm lockfile, Node 24 configuration, ESLint, Vitest, Playwright and static Vercel configuration.
- Home, permanent five-role draft, team previews, filtered player picker with explicit Flex choices, roster review, group/knockout tournament, champion/elimination results, help and credits.
- Prepared JSON validation, exact integer-unit team power, distinct-player matching, seeded stage-band fantasy opponents and bounded fallback failures.
- Canonical ten-player map form, round impact ledger, chronological semifinal/final highlights and champion-only tournament MVP.
- Frozen series before animation; guarded event-handler transitions committed by React useReducer. Rendering consumes no gameplay randomness. Save restore validates frozen history without redrafting or simulating results.
- Reduced-motion recap, Skip, confirmed restart, browser persistence errors, incompatible-save recovery, keyboard controls and clipboard text fallback.
- Reproducible dataset and balance scripts with actual measurements, distinct from fixtures and integrated browser coverage.

## Evidence already recorded before tests stopped

| Scope | Observed result |
| --- | --- |
| Unit/integration engine tests | 103 tests passed across five files on Node 24.23.0 |
| TypeScript and lint | Exit 0 at the recorded pre-handoff revision |
| Production build | Final `npm run build` exited 0 after the interface fixes; static output in `dist`. This command typechecks and builds; it does not execute tests. |
| Prepared-data validation | Exit 0; 484 cards, 96 team versions, six editions, 473 eligible cards |
| Prepared-data balance | 60,000 full tournaments, 10,000 at each required strength |
| Synthetic-fixture balance | 60,000 full tournaments, clearly labeled fixture cards |
| Fixed-power BO5 balance | 70,000 trials, 10,000 at each required power vs 90.00 |
| Opponent generation | 720,000 played/audit draws, zero failures, every exact band respected |
| Browser engine timing | 6,000 draws, zero failures; final generation p95 0.215 ms |
| Production browser scenarios | First run: 11/14 passed; failures found mobile home overflow and an incorrect highlight-test assumption |

See [dataset evidence](dataset.md), [balance report](balance.md), [engine evidence](draft-engine.md), [simulation evidence](simulation.md) and [review](review.md). The last production-browser run was incomplete verification, so this handoff does **not** claim all acceptance criteria passed.

## Final fixes after that browser run

- Confined decorative home artwork on mobile and removed the rotated circle's oversized layout bounds.
- Moved mobile Flex badges below player names to preserve readable handles.
- Made the keyboard skip link completely hidden until focused.
- Corrected the browser test assumption so a recorded first-round highlight is valid.
- Guarded all React state commits against stale base state; draft and match random work executes in event handlers.
- Reset picker-local selection on every confirmed new run, including repeated seeds.
- Kept Help and Credits accessible while an incompatible save awaits confirmation.
- Named the restart dialog and treated an empty saved string as malformed storage requiring confirmation.
- Loaded the prepared dataset as a same-origin static asset, with runtime handling for missing or malformed JSON. Prepared test inputs are read at runtime so they do not prevent the missing-data error build.

No additional tests were run after the owner requested that they stop. The final production build succeeded, emitting the dataset as a separate static JSON asset and a 279.78 kB JavaScript bundle (87.86 kB gzip). Mobile overflow and the final production browser suite remain unverified after the fixes. No gameplay constants, ratings or difficulty bands were adjusted.

## Acceptance coverage

| Criteria | Implementation and evidence |
| --- | --- |
| D1–D4 | Shared offers/eligibility, reducer guards, locked roster review; draft/state tests and browser draft flow |
| D5–D8 | Visible unavailable preview rows, picker omission, distinct-ID completion matching and Flex slot choice; draft tests and keyboard browser flow |
| R1–R3 | Ten-thousandth role shares, unchanged card OVR, exact shared integer power; dataset/draft/opponent tests |
| T1–T3 | All six group paths, legal overtime and BO3/BO5 stop; simulation/state tests and seeded tournament measurements |
| T4, T7–T9 | Fantasy composition, exclusions/signatures, exact bounds, 95.85 witness, typed bounded failures and frozen series; opponent/save tests and actual-pool audit |
| T5, T10 | Seed replay, canonical independent form and fixed per-map probability; simulation/save tests and refresh/Skip browser flow |
| T6, T11 | Equal-power symmetry, monotonic logistic probability and rare large-gap upset; 70,000 fixed BO5 measurements |
| P1, P3 | One round contributor, integer ledger weights, lower-rated MVP and deterministic ties; simulation tests and measured MVP distributions |
| P2, P4, P5 | Late-only chronological reveal, champion-only award/share, frozen results; engine tests, browser coverage and final test-assumption correction awaiting rerun |
| U1, U2 | Local static assets, responsive layout, keyboard, reduced motion, copy fallback, restart; browser scenarios partly completed, final mobile changes awaiting rerun |
| Q1, Q2 | Full prepared runtime validation, distinct-ID witnesses and representative excluded-user band feasibility; actual dataset report |

## Local use

With Node 24 selected: `npm ci`, then `npm run dev`. The prepared dataset stays at `data/champions.json`. Build with `npm run build`; Vercel serves the static `dist` directory. The existing Python preparation workflow and database are preserved and unused by the game runtime.

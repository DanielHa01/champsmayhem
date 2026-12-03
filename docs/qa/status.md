# MVP implementation status

The complete local game is implemented against specification v1.3 and the supplied prepared dataset. No deployment was performed. The owner's latest instruction was to continue implementation without further test runs; testing stopped at that point. Final interface fixes are therefore recorded as implemented, without claiming a rerun.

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

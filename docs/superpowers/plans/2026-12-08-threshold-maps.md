# Threshold odds and stage map pools implementation plan

**Goal:** Implement `note.md` (the requested notes file) in the existing outcome-first game.
**Architecture:** Reuse stage bands for thresholds; blend into existing logistic odds over two points. Keep map selection in a separate deterministic stream, storing each stage's shuffled pool and cursor alongside frozen series. Upgrade valid v1.6 saves without rewriting their results or map IDs.
**Stack:** Existing strict TypeScript, React, Vitest and Playwright; no dependencies.
**Spec:** `note.md`, latest authority over baseline v1.3.

## Constraints and review focus

- Keep opponent generation, score tables, contributions, MVP, commentary and UI unchanged.
- Zero odds must lose even on a zero RNG draw; preserve extreme standard-tail sampling.
- Group series share one pool; only played maps advance its cursor.
- Validate pool permutations, cursors, assignments, capacity and migrated history.
- Retain legacy unknown/unassigned artwork; never fill historical gaps.
- Work in place to preserve the extensive existing uncommitted implementation; do not commit unrelated work or deploy.

## Tasks

- [x] Add failing probability boundary/continuity tests, implement shared probability and winner selection, run focused tests.
- [x] Add failing map persistence/uniqueness/capacity tests; implement pool creation/consumption in state transitions, v1.7 validation and v1.6 restore; run state tests.
- [x] Update browser expectations to persisted shuffled IDs; test refresh/skip/debug/Journey and legacy restore on desktop/mobile.
- [x] Run 100,000 seeded series per representative matchup, full unit/lint/typecheck/build/E2E and prepared-data validation. Record actual results and limitations in `docs/qa/threshold-maps.md`.

## Completion evidence

Node 24: 179 unit tests passed; 75 browser checks passed with one desktop-only check skipped on mobile; lint/typecheck/build/data validation passed. Audited 120,000 full tournaments and 1,500,000 fixed-matchup series. Independent review found no critical or important regressions. See the QA report for commands, numerical results and legacy limitations. No deployment or commit of unrelated workspace changes.

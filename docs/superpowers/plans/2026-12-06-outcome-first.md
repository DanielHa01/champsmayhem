# Outcome-first simulation implementation plan

**Goal:** Implement `note.md` while preserving draft-first win odds and the existing dashboard, tactical commentary and MVP rules.

**Architecture:** Select one series winner from base powers, then generate conditional series/map scores and legal round sequences. Domain-separated Mulberry32 streams isolate outcome, scores, contributions and existing commentary. Keep the current workspace and unrelated edits intact.

**Authority:** The latest `note.md` replaces spec §7's round-driven winner selection, draw order and engine version. No other gameplay or presentation changes are authorized.

## Tasks

- [x] Add regression tests for interpolation endpoints/midpoints, conditional score probabilities, legal reverse sweeps, regulation and paired overtime, exactly one outcome trial, and independence from score/form changes. Run them failing before implementation.
- [x] Replace the probability inversion with configurable score tables and an outcome-first plan generator. Integrate forms and contributions after the frozen round outcomes. Preserve canonical ten-player form order and integer MVP accounting.
- [x] Bump engine/save to v1.5. Validate series probability, score categories, legal overtime and the fixed parent RNG consumption; retain confirmed restart for prior saves. Update deterministic unit/browser fixtures to the new results without weakening their assertions.
- [x] Run lint, typecheck, unit tests, prepared-data validation, production build and desktop/mobile browser tests. Run 100,000 complete seeded simulations for each representative fixed matchup, plus 10,000 prepared/synthetic tournaments per strength with every opponent band audited. Record win rates separately from conditional score distributions, map rates, ledger/MVP and generation evidence.

## Review focus

Winner uses exactly one Bernoulli draw; hidden advantage never enters conditional scores; losing maps cannot clinch early; overtime reaches 12–12 and uses split/decisive pairs; score configuration and contribution randomness cannot shift future series outcomes; old saves never migrate invented events.

## Execution record

Implementation is authorized by the direct request to implement `note.md`; proceed in this workspace without an additional design approval or changes to unrelated work.

Final evidence: 149/149 unit tests; lint, typecheck, build and prepared-data validation passed on Node 24.23.0. Production Chrome: 39 passed, one desktop-only case intentionally skipped on mobile. Final measurements: 800,000 fixed series and 120,000 full tournaments, zero generation failures. Independent review’s extreme-tail issue was fixed with a failing seeded-upset regression; the cross-engine probability save issue was fixed with a failing regression and a passing browser rerun. Full evidence: `docs/qa/outcome-first.md`.

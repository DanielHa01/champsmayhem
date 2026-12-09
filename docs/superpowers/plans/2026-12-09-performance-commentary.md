# Performance-driven Commentary Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement the tasks with failing tests before code.

**Goal:** Make positive individual commentary reflect the same uniformly credited contributions used by MVP.

**Architecture:** Extend the existing broadcast builder with tier weights and tier-specific wording. Sample five distinct rounds with score-based side quotas, weighted by contribution severity for individual positive calls, and a soft preference for evenly spaced rounds. Keep the simulation, ledger, presentation and animation unchanged. Version broadcast annotations independently and preserve existing v2 saves.

**Tech Stack:** Existing strict TypeScript, Vitest, Playwright and Node; no dependencies.

**Spec:** `note.md` (the requested `notes.md` is named `note.md` in this checkout).

## Global constraints

- Exactly five commentary messages per semifinal/final map; none in groups/QF.
- Uniform 20% contributor selection; tier points/probabilities and stage units unchanged.
- Positive/negative individual targets 80%/40%; severity weights 1/3/6.
- Commentary cannot change scores, maps, progression, RNG or MVP.
- No unsupported combat/economy facts inferred from contribution tiers.
- Preserve frozen saves, Tournament Journey, inline champion-only MVP, UI and timing.
- Work in the current checkout to preserve the extensive uncommitted implementation on which this task depends. No commits or deployment.

## Review focus

- Shutouts and scarce-side maps must retain five distinct calls with exact side quotas.
- Sampling must favor meaningful rounds without biasing the individual/team proportions.
- Invalid weights must fail clearly; persisted weights must survive future default changes.
- Template edits must never invalidate or rewrite frozen broadcasts, including v2 records.
- Statistical evidence must center scores within each tournament to avoid run-length artifacts.

## Tasks

- [x] Add failing tests for tier-consistent wording, contributor ownership, weighted priority, proportions, immutable weights/templates, and legacy replay.
- [x] Add broadcast v3 configuration with persisted 1/3/6 weights and 80%/40% proportions. Retain v2 validation. Sample feasible subsets without replacement using suffix weights, exact side quotas, minimum adjacency and soft time spacing; choose individual/team flags before sampling to preserve proportions.
- [x] Run focused tests, then add/run a seeded large-sample prepared-pool tournament audit for impact/commentary correlation, selection priority, independence and replay. Preserve existing fairness tests.
- [x] Run the full unit suite, lint, typecheck, build, prepared dataset validation and desktop/mobile E2E. Record actual command results and limitations in `docs/qa/performance-commentary.md`.

## Evidence / rulings

- Baseline `npm test -- tests/commentary.test.ts`: exit 1; 6 passed, 1 failed because existing templates invent combat details. This failure is within the requested scope.
- Latest `note.md` supersedes the original specification's three-highlight and power-weighted contributor rules; existing outcome-first and uniform contribution simulation already implements the newer behavior and will be preserved.
- Final Node 24.23.0: 183 unit tests, lint, typecheck, build, prepared-data validation and 75 browser cases pass (one intentional mobile skip). Independent review found no actionable issues.
- 60,000 prepared-pool commentary tournaments: all acceptance assertions pass; 600 complete-save replays, 352,042 five-call late-stage maps. Full prepared/synthetic balance rerun matches every preceding non-timing field exactly. See `docs/qa/performance-commentary.md` and raw JSON for commands/results.

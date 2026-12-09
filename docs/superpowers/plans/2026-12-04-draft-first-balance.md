# Draft-first Balance Implementation Plan

**Goal:** Implement `note.md` in the existing game without replacing current commentary or presentation work.

**Architecture:** Derive the target series probability from base power using `sigmoid((user - opponent + 1.2 * log(19)) / stageScale)`. Invert the exact first-to-13/win-by-two map probability and BO3/BO5 probability to a fixed round probability. Continue sampling canonical player form and round contributions unchanged.

**Tech stack:** Existing strict TypeScript engine, React/Vite, Vitest and Playwright; no dependencies.

**Spec:** `note.md` supersedes v1.3's symmetric scale-32 outcome model, outcome-affecting form, old balance targets and engine version. Other game rules remain in force.

## Constraints and review focus

- Scales: group 0.9, QF 1.0, SF 1.1, final 1.2; base powers use the existing exact team-power calculation.
- Preserve all opponent bands, seed consumption order, contribution weights, MVP rules, and current commentary templates.
- Check equal-power final 95%, 90-vs-84 QF >=99.9%, monotonicity, extreme tails and overtime conversion.
- Check changing only form draws preserves outcomes while changing contributor credit.
- Reject old saves without deleting or reconstructing them; validate saved probabilities against the new model.
- Replace old balance-dependent test seeds/expectations; retain deterministic coverage of every group/loss path and browser replay/share behavior.

## Tasks

- [x] Add failing mathematical and simulation regression tests, then implement exact calibration in `src/engine/balance.ts` and integrate `simulation.ts`.
- [x] Add old-save rejection tests; bump engine/storage to v1.4, update validation and displayed version/help text.
- [x] Update deterministic progression and browser fixtures for the authorized balance. Run unit tests, lint, typecheck, prepared dataset validation, build and desktop/mobile E2E.
- [x] Run 10,000 tournaments per prepared/synthetic strength (82/86/88/90/92/95), all-band audits and seven 10,000-seed fixed BO5 cohorts. Record results, latency, generation failures and MVP distribution in QA reports.

## Execution record

- Initial workspace contains unrelated uncommitted UI/commentary changes. Work in place to preserve and verify those integrations; do not commit another task's work.
- No draft-first reference implementation or supplied reference tests were present in the repository. Implement the explicit formulas and verify the conversion independently with a score-state dynamic-programming oracle.

- Completed: 141 unit tests and 32 browser scenarios pass; lint/typecheck/build/prepared-data checks exit 0. Balance results and independent read-only review recorded in `docs/qa/balance.md`.

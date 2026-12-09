# Tactical commentary verification — 2026-12-04

The owner's latest commentary request supersedes the old specification P2 / five-call presentation policy. The change adds user-perspective positive role/general/team pools, negative role/team pools and contextual broadcast calls. Templates live in `src/engine/commentary-templates.ts`; facts, selection and frozen-text validation live in `src/engine/commentary.ts`. Gameplay simulation, power, drafting, tournament format and integer MVP weights remain unchanged.

## Current verification

All final checks used Node **24.23.0** from the existing npm cache. Each command below exited **0**.

| Command / scope | Observed result |
| --- | --- |
| `npm test` | **114 tests passed**, six files. Synthetic simulation fixtures and prepared-data/state integration tests. |
| `npm run lint` | No lint errors. |
| `npm run typecheck` | Passed separately before final verification; the final build also runs the same TypeScript check. |
| `npm run build` | Passed TypeScript and Vite production build; JS 302.80 kB, gzip 95.77 kB. |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` | **30 passed**, desktop and 360px mobile; final run 41.1 seconds, production build served locally. |
| `npm run qa:data` | Prepared data validated: release `2aed39626d19534e`, fingerprint `e341ddf36e85c4f2`, 484 cards, 96 teams, 473 eligible cards, all six editions. |
| `git diff --check` | Passed. |

The initial browser attempt could not bind the preview port inside the sandbox. After permission to run outside it, the default browser attempt could not launch because Playwright's bundled Chromium was absent. The installed Google Chrome completed the full suite; after frozen-text integrity changes, the complete suite passed again. These were infrastructure failures, not passing application checks. No deployment was performed.

## Commentary behavior

- Broadcast text appears only in semifinals and the Grand Final. All stages still retain their original contributor/tier/points ledger, plus hidden lightweight tactical facts.
- Winning individual calls use the actual credited user card and assigned slot, including Flex. Losing individual calls identify a separately recorded user mistake actor; opponent contributors are never highlighted. Team calls describe coordinated play or mistakes.
- Structured facts record attack/defense position, compatible phase, coarse purchase context, role/general/team action, optional user actor and score/momentum context. Side swaps occur after 12 regulation rounds; overtime alternates sides. No agents, weapons, exact kill counts, specific clutch counts or spike actions are claimed.
- Defaults: .60 regular-round visibility, .65 positive individual share, .30 negative individual share. `DEFAULT_COMMENTARY` and optional `prepareSeriesAction` overrides expose configuration. Decisive contributions, generated clutch/multi-kill events, lead/tie/streak milestones, halftime, overtime, map/match/championship points and clinches are mandatory. Thus total coverage exceeds regular-round coverage.
- Tactical facts, visibility and wording use separate domain-seeded streams created after outcome simulation. Templates and visibility cannot advance gameplay RNG, change contribution credit or award MVP points.
- Full series text is committed before playback. UI projection is chronological and consumes no randomness. Browser checks cover no future reveal, refresh retaining the exact broadcast, Skip, reduced motion, user-team win/loss labels, and no provisional or losing-state MVP. Existing exact champion and runner-up share fixtures still pass.
- Save validation checks generator binding, deterministic facts, user actor ownership, visibility, stage, score, chronology and frozen-text integrity. Template edits do not rewrite or invalidate frozen wording. Old v1.3 series without broadcast facts retain outcomes and ledger and show no invented tactical commentary.
- Existing body wording is exhausted before reuse; any exhausted-pool fallback includes the actual map/current score to remain distinct. No identical full calls occurred in the sampling below.

## Deterministic fixture sampling

Replayed the same equal-power synthetic setup and seeds **0–199** used by `tests/commentary.test.ts`: five user and five opponent cards at 90 power, BO5 finals. This is commentary sampling, not a balance benchmark or historical combat data.

| Measurement | Observed |
| --- | ---: |
| Played rounds | 18,188 |
| Significant rounds, always shown | 9,918 |
| Regular rounds | 8,270 |
| Selected regular rounds | 4,950 (**59.85%**) |
| Displayed positive calls | 7,475 |
| Positive individual calls | 4,824 (**64.54%**) |
| Displayed negative calls | 7,393 |
| Negative individual calls | 2,263 (**30.61%**) |
| Identical calls repeated within a series | **0** |

The runnable unit check repeats these 200 seeds and asserts regular visibility and visible/all-fact individual shares within five percentage points of their configured defaults. It also exercises every role/action pool, 0%/100% regular visibility, overtime and championship-point chronology, malformed facts/text and wording edits.

A prepared-data full championship run is replayed twice at 0% and 100% regular visibility. Every opponent, map, round credit, outcome RNG boundary and final champion MVP matches. Save restore accepts both. MVP tests continue to verify stage weights **4/4/5/6**, lower-rated MVPs, deterministic ties, and complete award omission for active/loss/runner-up states.

The existing full balance measurements are historical and were **not rerun** for this commentary change. The outcome simulator and all balance constants were preserved; current tests verify their exact RNG consumption and deterministic results. This report claims commentary verification, not a new full balance study.

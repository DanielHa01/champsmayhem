# Performance-driven commentary verification — 2026-12-09

## Follow-up: role-array template lookup crash

The current `positivePlayer` export contains one string array per role. The broadcast builder still indexed a second tier level, passing `undefined` to `pick` and crashing on `.length`. The fix reads the role array directly; contribution-tier weights still control event selection. Per the owner's latest instruction, `commentary-templates.ts` was left byte-for-byte unchanged (SHA-256 `393a200dbbe03386eec54f18a32fc18c472800fb82ec96f7ea2f7e9eea7daf14`). Existing wording is preserved, so the initial report's tier-specific wording assertions below describe the earlier template version.

The updated role-array regression first reproduced the exact TypeError. Final Node 24.23.0 checks: `npm test` passed all 183 tests; `npm run lint`, `npm run typecheck` and `npm run build` exited 0. `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e -- --grep 'continuous playback|late highlights|journey expansion'` passed all six desktop/mobile cases. The full browser suite and statistical audits were not rerun for this lookup-only fix. No simulation, selection, MVP, save-validation or template changes were made by this follow-up.

## Initial implementation report

Implemented the latest owner requirements in `note.md` (the requested `notes.md` is named `note.md` in this checkout). Engine remains v1.7; new broadcasts use annotation version 3. This report covers prepared-data checks, synthetic/reference tests, integrated browser tests and measured gameplay separately.

## Change

Positive individual commentary consumes the actual credited round event used by the MVP ledger. Routine/impact/decisive templates reflect 1/2/3-point severity, with configurable selection weights 1/3/6. The existing event model has no kill, clutch, equipment or utility facts, so new wording does not invent them. Negative mistakes use an independent uniform actor draw and never change impact points.

The sampler draws five distinct rounds without replacement. It preserves the existing exact score-based positive/negative quotas, minimizes adjacency, then weights feasible subsets by severity with a soft preference for evenly spaced positions. Individual/team flags are chosen before round selection, preserving 80%/40% long-run proportions. It never sees MVP rankings. Existing outcome, score, contribution and map streams, progression, UI layout, animation timing and inline champion-only MVP are unchanged.

Broadcast v3 saves its configuration, actors, selected rounds and text. Replay validates the stored structure and text checksum without expanding templates. Frozen v2 broadcasts retain their original algorithm and wording; they are not retroactively rewritten. Unit tests include an explicitly synthetic v2 fixture captured before this change.

## Verification

All final checks used **Node v24.23.0**. The shell initially selected Node 26; checks were rerun using the cached Node 24 runtime to meet the locked stack.

| Command | Exit | Actual result |
| --- | --- | --- |
| `npm test` | 0 | 183 tests across 10 files; includes the existing 100,000 forced-winner synthetic championship fairness study |
| `npm run lint` | 0 | No ESLint findings |
| `npm run typecheck` | 0 | Strict TypeScript passes |
| `npm run build` | 0 | Static production bundle; 36 modules, no backend |
| `npm run --silent qa:data` | 0 | 484 prepared cards, 96 teams, 473 eligible cards, six years; valid role/cent/membership checks, above-90 witness and excluded-user band checks |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` | 0 | 75 desktop/mobile cases passed; one intentional desktop-layout check skipped on mobile |
| `npm run --silent qa:commentary` | 0 | 60,000 prepared-pool tournaments, 352,042 SF/final maps, 289,552 annotation/ledger independence checks, 600 terminal save/restore checks |
| `npm run --silent qa:balance` | 0 | 60,000 prepared and 60,000 explicitly synthetic full tournaments, 700,000 fixed-power BO5 trials and 100,000 fixed-power QF trials, plus threshold trials |
| Non-timing balance comparison | 0 | Deep equality with every non-timing field of `threshold-maps-balance.json`, including all outcomes, score distributions, generation counts, MVP distributions and runtime/dataset versions |

The baseline commentary suite had 6 passes and one failure caused by unsupported combat claims in templates. New regression tests first failed on missing tier pools, old 65%/30% proportions and missing weight configuration, then passed after implementation. The full suite also caught its old version/proportion expectation, which was updated to the requested v3 behavior. Browser tests initially could not bind localhost inside the sandbox (EPERM); the authorized retry outside the sandbox passed. Independent review found no actionable issues and independently passed 53 focused commentary/state tests.

Browser coverage exercises five-call chronological reveal without spoilers, refresh, Skip, reduced motion, Tournament Journey expansion without save changes, exact champion/loss shares, champion-only inline MVP, keyboard drafting and 360px layouts. Unit coverage includes every regulation score in both directions, overtime through 100–98, scarce-side/clustered rounds, malformed annotations, v2/v3 replay, tier consistency, contributor ownership, weight priority and outcome/RNG/MVP independence.

## Prepared-pool commentary measurements

10,000 seeded natural tournaments per scenario, seeds and actual rosters recorded in [raw commentary results](performance-commentary.json). Scores and mentions are centered **within each tournament** before Pearson correlation, removing the trivial effect of longer runs giving every player more points and more mentions. All-stage impact includes groups/QF; late-stage impact includes only SF/final. These are natural results, with no forced winners or post-hoc MVP targeting.

| User power | Commentary maps | All-stage impact correlation | Late-stage impact correlation | Positive individual | Negative individual |
| --- | --- | --- | --- | --- | --- |
| 82.00 | 25,780 | 0.257 | 0.465 | 80.06% | 39.92% |
| 86.00 | 66,474 | 0.362 | 0.465 | 80.00% | 39.90% |
| 88.00 | 68,201 | 0.372 | 0.468 | 79.93% | 39.98% |
| 90.00 | 66,669 | 0.376 | 0.471 | 80.12% | 40.21% |
| 92.00 | 64,210 | 0.393 | 0.484 | 79.88% | 40.03% |
| 95.00 | 60,708 | 0.389 | 0.484 | 80.04% | 40.01% |

Probability that an eligible user round appears as positive individual commentary, by contribution tier (the underlying tier frequencies remain 70%/25%/5%):

| User power | Routine selected | Impact selected | Decisive selected |
| --- | --- | --- | --- |
| 82.00 | 12.98% | 28.34% | 41.66% |
| 86.00 | 13.05% | 28.58% | 41.72% |
| 88.00 | 13.04% | 28.46% | 42.23% |
| 90.00 | 13.53% | 29.42% | 42.86% |
| 92.00 | 13.78% | 29.80% | 43.54% |
| 95.00 | 14.42% | 30.62% | 43.93% |

Every scenario passed assertions for positive correlation, increasing severity selection rates, 80%/40% proportions, 20% contributor opportunity and unchanged tier frequencies. Changing weights to 1/1/1 preserved all tested ledgers and final MVPs. Zero map count, ownership, chronology, replay or annotation-independence failures. At least one positive individual mention of the eventual MVP occurred in 98.58%–99.55% of champion runs across cohorts with champions. This is an observed tendency, not a forced guarantee; earlier-stage impact can legitimately decide MVP. Power 82 produced no champions under the existing threshold rules.

## Balance regression

The independent balance audit uses its existing fixed seed cohorts; its championship counts differ from the commentary audit's different seed ranges. All non-timing balance fields match the preceding threshold/map report exactly. No constants were tuned.

Prepared-pool stage pass rates below are conditional on reaching the stage; title rate uses all 10,000 runs.

| User power | Groups qualify | QF pass | SF pass | Final pass | Full title rate |
| --- | --- | --- | --- | --- | --- |
| 82.00 | 100.00% | 95.45% | 4.00% | 0.00% | 0.00% |
| 86.00 | 100.00% | 99.86% | 97.63% | 4.70% | 4.58% |
| 88.00 | 100.00% | 99.98% | 99.57% | 8.44% | 8.40% |
| 90.00 | 100.00% | 100.00% | 99.88% | 98.15% | 98.03% |
| 92.00 | 100.00% | 100.00% | 100.00% | 99.67% | 99.67% |
| 95.00 | 100.00% | 100.00% | 100.00% | 99.98% | 99.98% |

Fixed-power BO5 against 90.00, 100,000 seeded trials per row; map and series rates are separate from tournament rates:

| User power | Map win rate | BO5 win rate |
| --- | --- | --- |
| 75.00 | 11.02% | 0.00% |
| 80.00 | 16.24% | 0.00% |
| 85.00 | 22.71% | 0.00% |
| 88.00 | 30.13% | 6.15% |
| 90.00 | 67.84% | 95.02% |
| 92.00 | 72.16% | 99.01% |
| 95.00 | 77.26% | 99.92% |

Opponent QA exercises later stages even after elimination: 720,000 prepared/synthetic generation checks, 0 failures. Prepared-data observed powers and per-scenario signature diversity:

| Stage | Underlying power bounds | Unique signatures per cohort | Highest cohort p95 generation ms |
| --- | --- | --- | --- |
| group | 76.00–80.00 | 29998–30000 | 0.0189 |
| qf | 80.00–84.00 | 10000–10000 | 0.0157 |
| sf | 84.00–87.00 | 9999–10000 | 0.0182 |
| final | 88.00–90.00 | 9996–10000 | 0.1359 |

Full latency percentiles, stage/map/series rates, synthetic results, generation statistics and per-slot MVP distributions are retained in [raw balance results](performance-commentary-balance.json). Dataset release 2aed39626d19534e, fingerprint e341ddf36e85c4f2; SHA-256 and feasibility witnesses are in [prepared-data validation](performance-commentary-data.json).

## Limits

Statistical checks establish long-run consistency; no narrative guarantees that the most-mentioned player always receives MVP. Existing frozen v2 saves preserve their historical wording, including unsupported tactical descriptions that new broadcasts avoid. The current game dataset was available and validated; this is not fixture-only verification. No deployment was performed.

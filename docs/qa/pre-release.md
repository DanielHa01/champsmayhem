# Pre-release feature verification

Date: 2026-12-23. Prepared dataset `bd31279af6048627`, fingerprint `653eb071b6c3f1b6`. Existing engine v1.7 and all simulation/draft/power/MVP modules preserved. No deployment.

Implemented: speed settings, centralized original sound cues, optional contextual tutorial, compact settings/navigation, eighteen achievements, Hall of Fame, validated compressed run history, result PNG/text/native sharing, feedback report builder, responsive layouts and accessibility controls.

## Evidence

Final command results: Checks use an isolated Node.js 24.24.0 runtime; no project dependencies were added. Synthetic tests are labeled; prepared-data audits and browser fixtures use the actual dataset.

- `npm run typecheck`: exit 0.
- `npm run lint`: exit 0.
- `npm test`: 221 passing tests, 18 files, exit 0.
- `npm run build`: exit 0, static `dist`. Vite reports an approximately 811 KB main chunk (223 KB gzip), substantially including existing bundled portrait metadata. No server functions. The prepared JSON and portraits/logos/maps are local static assets.
- `npm run qa:data`: exit 0; 483 eligible cards, 275 stable identities, six years, 192 Flex cards, all required bands and above-90 witness validated.
- `npm run qa:achievements`: exit 0; 483/483 cards have a legal complete roster with a positive chance against the minimum final band; composition witnesses saved in [achievement audit](pre-release-achievement-audit.json).
- `node --experimental-strip-types scripts/progression-audit.ts`: exit 0; 50 complete prepared-data tournaments, 185 series, valid lossless archive/import, no duplicate credit. 2,137,527 plain JSON characters compress to 224,261 stored characters (~448,522 UTF-16 bytes). First-legal-pick audit is intentionally a weak-draft cohort; its zero championships are not a balance estimate. [Progression audit](pre-release-progression.json).
- Chromium desktop/mobile regression: **137 passed, 5 skipped, exit 0** (142 cases). Skips are the optional older visual sweep and viewport-specific cases; the new screenshot matrix ran. Command: `RELEASE_SCREENSHOTS=1 npm run test:e2e -- --workers=4`.
- Firefox, WebKit desktop/touch feature checks: **45 passed, 3 skipped, exit 0** (48 cases). Skips are duplicate viewport-specific cases. Command: `npm run test:e2e:release -- --workers=2`.
- [Balance report](pre-release-balance.json): exit 0 under Node 24; 10,000 tournaments per strength in prepared and synthetic pools, 100,000 fixed-power BO5 trials per requested power, plus QF/threshold cohorts. Every band is exercised even after elimination.
- [Commentary report](pre-release-commentary.json): exit 0; 10,000 prepared-pool tournaments per strength.

## Coverage and changes to old checks

New tests cover all achievement condition classes, chronological streaks/redemption, duplicate/import prevention, historical editions, loss-state MVP omission, collection aggregates and history deletion, preference/archive migrations, compression round-trip, audio event deduplication/failure, exact share text, privacy/configuration, tutorial skip/completion/replay, all four presentation speeds, active speed switching and Instant stage boundaries. Browser exports verify PNG headers and fixed dimensions; fallbacks are exercised through deliberately failed local asset responses.

Existing tests had stale assumptions after the owner's earlier data/portrait work: 70 eligible 2023 cards instead of the current 80; an organically missing portrait despite the expanded local collection; and hardcoded/asset-dependent reference-camera test geometry. Those checks now use current eligibility or explicit failed-asset/synthetic geometry fixtures, preserving the production card renderer. Existing share snapshots and navigation helpers were updated for the new required text/buttons/compact menu. Layout assertions retain desktop containers and use the mobile score element where wrappers intentionally have `display: contents`.

## Measured balance (unchanged v1.7)

The prepared and synthetic cohorts each contain 10,000 full tournaments at each power. In every prepared scenario, all stage bands were also sampled after early eliminations. There were zero generation failures, no out-of-band rosters, no opponent above the exact 90.00 ceiling and no non-champion MVP awards. Reports include identity diversity, latency percentiles, each stage's conditional pass rate and MVP distribution by slot. Timings were measured concurrently with browser QA, so latency maxima include machine contention.

| Prepared draft power | Championships / 10,000 | Title rate | Conditional final win rate |
|---|---:|---:|---:|
| 82.00 | 0 | 0.00% | 0.00% |
| 86.00 | 445 | 4.45% | 4.55% |
| 88.00 | 889 | 8.89% | 8.93% |
| 90.00 | 9,786 | 97.86% | 97.96% |
| 92.00 | 9,968 | 99.68% | 99.69% |
| 95.00 | 9,994 | 99.94% | 99.95% |

The older v1.3 20–35% title target is not met by the existing owner-updated v1.7 calibration. The sharp transition between 88 and 90 is preserved and reported; these presentation/progression features do not retune gameplay.

Fixed-power final trials are **series/map rates, not full tournament title rates** (100,000 BO5 trials per row):

| User vs 90.00 | BO5 win rate | Played-map win rate |
|---|---:|---:|
| 75.00 | 0.000% | 11.020% |
| 80.00 | 0.000% | 16.237% |
| 85.00 | 0.000% | 22.711% |
| 88.00 | 6.153% | 30.127% |
| 90.00 | 95.018% | 67.839% |
| 92.00 | 99.010% | 72.163% |
| 95.00 | 99.919% | 77.260% |

The zero BO5 wins for 75/80/85 vs 90 follow the pre-existing v1.7 underdog cutoff; map wins still occur in lost series. The achievement audit checks that each individual card can be placed in a legal stronger roster with positive final win probability, rather than assuming every weak roster can win. Composition witnesses and synthetic predicate tests establish award feasibility without fabricating historical tournament results.

The separate commentary audit completed 60,000 prepared-data tournaments across the six strengths and passed its correlation, severity, chronology, saved-text, contributor and MVP-independence assertions.

## Persistence and remaining limits

- All older active-save handling remains in the canonical validator. New data lives in independently versioned stores; restarting no longer indiscriminately clears game-related LocalStorage keys.
- History/awards/collection rebuild from retained, validated terminal runs. Unknown legacy dates are marked Recorded. Previous tournaments that were never archived cannot be recovered. Deleting a backing run intentionally removes its derived credit; rediscovering/rewinning can earn it again.
- The dataset lacks VCT region metadata. Regional Pride, Global All-Stars and the region filter are omitted, as authorized for unattainable/unsupported achievements; no metadata was fabricated.
- `VITE_SITE_URL` should be set to the intended public origin for portable exports. Local preview screenshots correctly show the localhost origin.
- Feedback is intentionally unconfigured in the repository. It copies reports until the owner supplies an HTTPS form/GitHub Issues URL. No reports were submitted during QA.
- Native sharing depends on browser/device support and user activation; fallback and cancellation are explicit. Tests emulate native rejection; an actual OS share sheet and physical phones were not exercised.
- Synthesized audio preferences/failure/deduplication are automated; final subjective volume/timbre review on real speakers remains an owner check.
- Native compression falls back to plain JSON on browsers without CompressionStream. Such browsers have less storage capacity; compressed history requires DecompressionStream to reopen. Failed storage writes show an error and preserve prior stored data. Portable JSON exports remain uncompressed.

Screenshots are in [pre-release](pre-release/), including desktop/mobile settings, achievements, Hall of Fame, feedback, drafting, review, tournament, results, tutorial and the standalone PNG export.

## Scope checks

`git diff --check` identifies pre-existing CRLF/trailing-whitespace changes in `data/players.csv`; that prepared CSV was not edited by this feature task. The feature-code/documentation diff check is run separately. Existing unrelated data preparation, portrait/editor and engine changes in the dirty checkout are retained. The initial and final prepared JSON SHA-256 remain `14a47d342a616374ccd6f86156b69f828c7b155d30e17d2be6342895040a92ba`.

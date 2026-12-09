# Threshold odds and stage map pools — 2026-12-08

Implements `note.md` (requested as `notes.md`; only `note.md` exists). Engine/save/package version is v1.7 / 1.7.0. The latest note supersedes the baseline probability and map-order rules. Existing outcome-first simulation, opponent bands, conditional score tables, contribution/MVP rules, commentary, animation and UI layout are retained.

## Implementation and compatibility

- At/below the stage minimum: `max(0, 0.10 - max(0, opponentPower - userPower) * 0.02)`; no advantage or probability floor. Zero odds always lose, including a zero draw.
- `TRANSITION_RANGE = 2` blends the threshold value into the existing logistic odds; scales and hidden advantage are unchanged. Standard odds retain the previous smaller-tail sampling. One seeded outcome draw still chooses each series winner.
- A separate stage-domain Mulberry32 stream shuffles all 13 valid local map IDs using Fisher–Yates. The saved pool/cursor assigns exactly the played maps and resets only on stage changes. Groups share one pool across up to three BO3s. Configuration validation requires 9/3/3/5 maps, and exhaustion returns an error rather than a defeat.
- Save validation checks the full deterministic pool permutation, cursor and chronological map assignments. All 26 configured banner/thumbnail files exist. Playback, debug, skip, Journey and refresh read persisted IDs.
- v1.6 saves upgrade without changing frozen scores, probabilities, RNG states, commentary, MVP or map IDs. Only future series use new odds. Known maps are excluded from subsequent maps in the resumed stage; unknown/missing historical artwork stays neutral. Existing historical duplicates are preserved. v1.3–v1.5 remain incompatible because their contribution/broadcast rules differ. The v1.6 key is removed only after the upgraded save is successfully written.

## Verification

Commands used Node **v24.23.0** by prepending `/Users/duongha/.npm/_npx/387698761821791d/node_modules/node/bin` to PATH (the shell defaults to Node 26). No dependencies were added.

| Command | Exit / result |
|---|---|
| `npm test` | 0; 10 files, 179 tests passed |
| `npm run lint` | 0 |
| `npm run typecheck` | 0; also included in build |
| `npm run build` | 0; static `dist` generated |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` | 0; 75 passed, 1 desktop-only check skipped on mobile |
| `npm run qa:data` | 0; prepared dataset passes |
| `npm run qa:balance -- 10000 data/champions.json 100000` | 0; 120,000 full tournaments, 1,500,000 fixed-matchup series |
| `git diff --check` | 0 |

The initial new boundary/map tests were observed failing before implementation. The final suite covers exact threshold values, midpoint/end of transition, continuity/monotonicity, seeded zero draws, unchanged score variation, pool capacity/exhaustion, all group paths, a forced nine-map group stage, separate stage resets, full-run map-order independence from outcomes/ledger/MVP, malformed saves, legacy completed/pending runs, reload/skip/debug and original Journey artwork. Browser checks exercise desktop and 360px mobile, keyboard flow, reduced motion, commentary gating and exact champion/loss share text. Isolated MVP fairness tests force synthetic champions to study contribution fairness independently of title odds; they are not balance measurements.

Browser startup initially failed inside the sandbox with `listen EPERM`; the suite then ran with approved escalation and installed Chrome. Two initial browser failures were obsolete seed expectations, replaced with deterministic fixtures under the requested odds. No product behavior was adjusted to fit the tests. An independent reviewer ran 66 focused checks and reported no critical or important findings.

## Prepared dataset

Version `2aed39626d19534e`, fingerprint `e341ddf36e85c4f2`, SHA-256 `7d64823db374e243858e15aee5bb34b31b02abdbf6581ceb92374945b7e14d76`. 484 cards, 96 historical team versions, 473 eligible cards and 275 stable identities across 2021–2026. Low/high/Flex-heavy exclusions support all stage bands, and the stronger-than-90 witness passes. Ratings and source JSON were not modified. [Full validation](threshold-maps-data.json).

## Fixed-matchup series trials

Every row uses 100,000 actual seeded series with legal rounds, forms and impact events; these are synthetic equal-rating rosters, independent of tournament qualification.

| Stage | User / opponent | Target series win | Observed series win |
|---|---:|---:|---:|
| group | 76.00 / 76.00 | 10.000% | 9.990% |
| group | 76.00 / 80.00 | 2.000% | 1.987% |
| qf | 80.00 / 80.00 | 10.000% | 10.104% |
| sf | 84.00 / 87.00 | 4.000% | 3.957% |
| final | 88.00 / 90.00 | 6.000% | 6.021% |
| final | 85.00 / 90.00 | 0.000% | 0.000% |
| final | 89.00 / 90.00 | 47.599% | 47.296% |

| BO5 vs 90.00 | Map win rate | Series win rate |
|---|---:|---:|
| 75.00 | 11.020% | 0.000% |
| 80.00 | 16.237% | 0.000% |
| 85.00 | 22.711% | 0.000% |
| 88.00 | 30.127% | 6.153% |
| 90.00 | 67.839% | 95.018% |
| 92.00 | 72.163% | 99.010% |
| 95.00 | 77.260% | 99.919% |

Guaranteed series defeats still win individual maps: at 85 vs 90, the 100,000 losses split into 35,071 sweeps, 41,703 one-map wins and 23,226 two-map wins. Equal-power 90 vs 90 finals retain 95.018% observed series wins. The unchanged 90 vs 84 QF matchup won 99.994%.

## Full tournaments

Each strength has 10,000 complete seeded runs using the prepared pool and another 10,000 using labeled synthetic fixtures. Independent audits also exercise every unplayed band after early elimination. Map IDs are assigned/consumed with the same engine helpers, with stage-wide uniqueness asserted on every series. A unit test forces all three group BO3s to three maps (nine distinct maps), then completes every playoff stage.

Prepared stage pass rates below are conditional on reaching that stage; title rates use all 10,000 starts. Map/series rates are reported separately in the raw evidence.

| Power | Group qualify | QF pass | SF pass | Final win if reached | Prepared title | Synthetic title |
|---|---:|---:|---:|---:|---:|---:|
| 82.00 | 100.00% | 95.45% | 4.00% | 0.00% | 0.00% | 0.00% |
| 86.00 | 100.00% | 99.86% | 97.63% | 4.70% | 4.58% | 4.22% |
| 88.00 | 100.00% | 99.98% | 99.57% | 8.44% | 8.40% | 8.37% |
| 90.00 | 100.00% | 100.00% | 99.88% | 98.15% | 98.03% | 97.71% |
| 92.00 | 100.00% | 100.00% | 100.00% | 99.67% | 99.67% | 99.69% |
| 95.00 | 100.00% | 100.00% | 100.00% | 99.98% | 99.98% | 99.95% |

The requested threshold materially changes balance: 88-power prepared drafts win 8.40% of tournaments, while 90-power drafts win 98.03%. The transition is continuous, but it intentionally spans a large probability change over two points. No constants were tuned.

| Prepared opponent stage | Observed underlying power | Unique signatures per 10,000-run scenario | Worst p99 generation latency |
|---|---:|---:|---:|
| group | 76.000–80.000 | 29998–30000 | 0.019 ms |
| qf | 80.000–84.000 | 10000–10000 | 0.015 ms |
| sf | 84.000–87.000 | 9999–10000 | 0.019 ms |
| final | 88.000–90.000 | 9996–10000 | 0.165 ms |

Zero generation failures, interruptions, map duplication assertions, or non-champion MVP awards occurred across the 120,000 runs. All accepted opponents remained inside exact underlying bands and the 90 ceiling. Signature diversity above is across seeds, so repeats across separate tournaments are allowed. Full retry distributions, latency maxima, stage/map/series counts, score distributions, group paths and seed ranges are recorded in [raw balance evidence](threshold-maps-balance.json).

## MVP distribution on prepared champions

| Team power | Duelist | Initiator | Controller | Sentinel | Flex | MVP below highest player power |
|---|---:|---:|---:|---:|---:|---:|
| 82.00 | 0 | 0 | 0 | 0 | 0 | 0 |
| 86.00 | 89 | 90 | 91 | 97 | 91 | 367 |
| 88.00 | 149 | 178 | 172 | 164 | 177 | 676 |
| 90.00 | 1959 | 2023 | 1928 | 1962 | 1931 | 7872 |
| 92.00 | 2026 | 1902 | 2017 | 2024 | 1998 | 8065 |
| 95.00 | 2120 | 2053 | 1942 | 1997 | 1886 | 8112 |

No deployment was performed. These checks validate the current prepared export and labeled fixtures; they do not establish independent historical-statistics accuracy. Missing legacy map IDs cannot be recovered and remain neutral. Existing unrelated workspace changes were preserved.

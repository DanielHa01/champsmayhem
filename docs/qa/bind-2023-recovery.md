# Champions 2023 Bind statistics recovery

Implemented the owner-approved exception for match `247096`, map `137389` (Bind, 28 rounds). The global minimum ACS coverage remains **80%**. No team-specific cutoff or automatic missing-map exclusion was added.

The source database is opened read-only. Its SHA-256 before and after extraction and independent SQL verification is `0f1d3a7bae64f30d9a2e36567ad42f758ab49d5664d444e2021d48edabc332f8`. Two separate extractions reproduced all three output files byte-for-byte.

## Metric handling

ACS, historical rating, ADR, KAST, first kills and first deaths exclude only this documented map from their metric-specific input rows and expected coverage denominators. Weighted averages use actual valid rounds for that metric. First-duel totals/rates describe available rounds only. Kills, deaths, assists and their rates retain all played rounds; agent usage, primary roles, role shares, match/map counts and source results remain intact. Missing statistics on any other map still reduce coverage; unavailable count totals remain null. An empty valid sample stays null and cannot qualify for a rating.

Per-card `coverage_rounds` records actual valid rounds and `coverage_denominators` records the expected metric-specific denominator after the approved exception. `report.coverage_adjustments` records both original and adjusted percentages for all nine metrics on each affected card. `report.metric_exclusions` records the exact match/map IDs, reason, source URL and ten affected card IDs. `report.metric_coverage` gives pool-wide counts and percentages.

| Team | Original ACS coverage | Adjusted ACS coverage | KDA denominator |
|---|---:|---:|---:|
| NRG 2023 | 102/130 = 78.4615% | 102/102 = 100.0000% | 130 rounds |
| ZETA DIVISION 2023 | 51/79 = 64.5570% | 51/51 = 100.0000% | 79 rounds |

## Restored cards

| Team | Player | Regenerated Power |
|---|---|---:|
| NRG | Victor | 86.22 |
| NRG | crashies | 82.22 |
| NRG | s0m | 87.76 |
| NRG | FiNESSE | 80.94 |
| NRG | ardiis | 89.90 |
| ZETA DIVISION | crow | 74.93 |
| ZETA DIVISION | TENNN | 73.58 |
| ZETA DIVISION | Dep | 85.26 |
| ZETA DIVISION | SugarZ3ro | 75.93 |
| ZETA DIVISION | Laz | 74.51 |

All ten restored cards are draft-eligible. Release `bd31279af6048627` contains **483 eligible cards / 96 team versions**, schema 1 and rating version `v3-decimal`. The existing role/year percentile normalization recalculated the other 70 cards from 2023 (largest absolute change: 1.77 Power). Other editions retain their prior statistics and ratings. The power formula, role thresholds and simulation constants were not changed. One-map Lakia 2021 remains excluded and is listed in `report.excluded_cards`; filtering occurs after normalization to preserve the original peer population.

## Verification

| Check | Exit | Evidence |
|---|---:|---|
| `python3 -m unittest discover -s tests -p test_extraction.py -v` | 0 | 12 synthetic-source tests: scoped IDs/year/round count, 80% boundary, unrelated missing maps, independent denominators, null/zero handling and KDA/role/result preservation |
| Read-only DuckDB SQL comparison | 0 | All ten recovered cards match source KDA totals, weighted ACS and first-duel totals/rates |
| Re-extraction to `/tmp/champsmayhem-bind-reproduced` | 0 | `champions.json`, `players.csv` and `quality-report.json` match byte-for-byte; CSV/card IDs/report content agree |
| `npm run qa:data` | 0 | Prepared data: 483 eligible cards, six editions, distinct-ID composition, above-90 witness and 18 representative band/exclusion checks |
| `npm run lint` | 0 | ESLint passed |
| `npm run build` | 0 | Strict TypeScript and production Vite build passed; existing bundle-size advisory remains |
| `npm test` | 1 | 204 passed; two existing portrait-framing tests failed (listed below), with no dataset dependency |
| Targeted game Playwright checks | 0 | 12 passed across desktop and 360px mobile, including recovered-card picks/refresh and exact champion/runner-up shares |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e -- tests/e2e/game.spec.ts` | 0 | Final full game suite: 85 passed, 3 intentional skips across desktop and 360px mobile |
| `npm run --silent qa:balance -- 10000 data/champions.json 10000` | 0 | 120,000 prepared/synthetic tournaments; 10,000 fixed trials per scenario; zero generation failures |

The full unit run still fails these unrelated tests in `tests/portrait-presentation.test.ts`:

- `gives head clearance priority over strict face size for tall hair or headsets`
- `maps a complete cutout through the old camera without shrinking for large objects`

The changed dataset required new fixed seeds for championship, runner-up, group-loss, keyboard draft and legacy replay cases; expected exact share text was refreshed. No production engine or portrait code was changed. Browser commands used installed Chrome (`PLAYWRIGHT_CHANNEL=chrome`); the first sandbox attempt could not bind the preview port and was rerun with permission.

## Measured balance with the regenerated pool

These are measurements of the existing v1.7 outcome-first engine, without tuning. Conditional stage success and map win rates are separate from full-tournament title rates. The complete report includes per-stage map/series counts, exact opponent power bounds, signature diversity, attempts, latency, MVP counts and fixed matchups: [bind-2023-balance.json](bind-2023-balance.json).

| User Power | Group qualification | QF series win | SF series win | Final series win | Full title rate | Map win rate (all played stages) |
|---:|---:|---:|---:|---:|---:|---:|
| 82.00 | 100.00% | 95.19% | 3.98% | 0.00% | 0.00% | 63.02% |
| 86.00 | 100.00% | 99.93% | 97.82% | 4.55% | 4.45% | 65.40% |
| 88.00 | 100.00% | 99.99% | 99.57% | 8.93% | 8.89% | 67.74% |
| 90.00 | 100.00% | 100.00% | 99.90% | 97.96% | 97.86% | 80.97% |
| 92.00 | 100.00% | 100.00% | 99.99% | 99.69% | 99.68% | 83.78% |
| 95.00 | 100.00% | 99.99% | 100.00% | 99.95% | 99.94% | 86.78% |

Every power scenario also exercises bands missed after early elimination. Observed underlying opponent powers stayed within group 76–80, QF 80–84, SF 84–87 and final 88–90. No search or generation failures occurred; the final ceiling was respected. Per-scenario diversity was at least 29,995 group signatures and 9,997 final signatures; opponent-generation p95 latency was below 0.10 ms on the recorded machine.

| Fixed BO5 matchup | Series win rate | Map win rate |
|---|---:|---:|
| 75.00 vs 90.00 | 0.00% | 10.64% |
| 80.00 vs 90.00 | 0.00% | 16.44% |
| 85.00 vs 90.00 | 0.00% | 22.82% |
| 88.00 vs 90.00 | 6.10% | 29.86% |
| 90.00 vs 90.00 | 94.78% | 67.90% |
| 92.00 vs 90.00 | 99.03% | 72.16% |
| 95.00 vs 90.00 | 99.92% | 77.23% |

The current engine deliberately sets series win probability to zero for sufficiently weak drafts; these measurements do not establish the older v1.3 upset or title-rate targets. The recovery does not change that existing behavior.

| User Power | Duelist MVP | Initiator MVP | Controller MVP | Sentinel MVP | Flex MVP |
|---:|---:|---:|---:|---:|---:|
| 82.00 | 0 | 0 | 0 | 0 | 0 |
| 86.00 | 71 | 93 | 89 | 87 | 105 |
| 88.00 | 179 | 173 | 179 | 190 | 168 |
| 90.00 | 2017 | 1894 | 1904 | 1961 | 2010 |
| 92.00 | 2026 | 2011 | 1940 | 2038 | 1953 |
| 95.00 | 1943 | 2036 | 1940 | 1981 | 2094 |

All champions received exactly one MVP; no non-champion received an MVP. No deployment was performed.

# Fair MVP, five-call commentary and portraits — 2026-12-06

Engine **v1.6**, Node **24.23.0**. Implements the current `note.md`, which supersedes older power-weighted contributions, card-ID MVP tie-breaks, variable commentary and 175 ms playback. Historical ratings, team power, draft legality, opponent bands, outcome-first probabilities and score tables are unchanged. No deployment.

## Implementation

- Uniform seeded contributor selection among five stable identities, independent of rating, role and stored form. Severity remains 70% / 25% / 5% with 1 / 2 / 3 points; stage units remain 4 / 4 / 5 / 6. All rounds count. Performance criteria rank MVP; a separate run-seeded uniform draw resolves complete ties. IDs only canonicalize enumeration, never select a winner by priority.
- Exactly five saved calls per SF/final map. Positive/negative quotas follow the final individual map score. A small dynamic program minimizes consecutive calls, spreads selected rounds, and prefers impact near those positions. Routine events provide fallback. No unsupported weapons, agents, kill or clutch facts are invented. Player-positive calls use actual credited actors; negatives describe user mistakes.
- Entries show round/message only with green/red accents. Chronological feed clears between maps/series; outcomes, contributions and MVP never depend on commentary. Group/QF have no feed. Timing is 150 ms in group/QF and 600 ms in SF/final; no reading pauses. Existing Skip/reduced-motion/timer cleanup and automatic progression remain.
- One transparent local SVG silhouette in a fixed 4:5 frame throughout player cards, including team previews and journey cards. Optional local portraits and failed-image fallback do not resize frames. Fixed picker dimensions and original team logos remain; powers remain debug-only.
- v1.6 rejects older saves without migration. Runtime saves require a frozen broadcast; missing annotations cannot silently restore a late series with no commentary. Independent review found this gap; a failing regression was added before the fix.

## Verification

All commands below used Node 24.23.0 (cached executable prepended to PATH); no dependency installation or network data collection was needed. Four dependency version labels in the lockfile were corrected to 1.4.0 to match their unchanged resolved URLs, integrity values and installed packages; no dependencies were upgraded. Browser runs used installed Google Chrome (`PLAYWRIGHT_CHANNEL=chrome`). The default Playwright-managed Chromium was unavailable; sandboxed preview initially failed with EPERM. Tests were then run outside the sandbox using installed Chrome.

| Command | Result |
| --- | --- |
| `npm test` | Exit 0; 153 tests across nine files, including 100,000 seeded mixed-power championship MVP simulations |
| `npm run lint` | Exit 0 |
| `npm run typecheck` | Exit 0 |
| `npm run build` | Exit 0; static `dist` |
| `npm run qa:data` | Exit 0; [prepared dataset validated](fair-mvp-data.json) |
| `npm run qa:mvp --silent` | Exit 0; [raw fairness measurements](fair-mvp.json) |
| `npm run qa:balance --silent -- 10000 data/champions.json 10000` | Exit 0; [raw balance measurements](fair-mvp-balance.json) |

**Final production-browser run: exit 0, 61 passed and one intentional mobile skip for a desktop-only layout check (62 cases total).** `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` completed in 40.3 seconds. Desktop screenshots and the 360px champion result were visually inspected. Earlier browser failures identified over-tall mobile journey cards, outdated explicit-role image selectors, and a review-screen test selector targeting the draft strip. These were corrected; fixed picker dimensions, mobile 360px, commentary reveal, current-map reset, timer cleanup, Skip/reload, inline champion MVP, exact shares, keyboard flow, old saves, local-only requests, and real/broken/remote-path portrait fixtures are covered.

Unit tests check all legal regulation scores and both overtime directions through 100–98, both late stages, including routine-only histories. The implementation has no overtime-specific commentary cap; the same quota/selection logic applies at every map length. Tests also verify power and role invariance, form independence, reproducible uniform full ties, performance tie-breakers, loss-state award omission, immutable commentary and malformed-save rejection.

## Prepared dataset

`data/champions.json`: release `2aed39626d19534e`, normalized fingerprint `e341ddf36e85c4f2`, SHA-256 `7d64823db374e243858e15aee5bb34b31b02abdbf6581ceb92374945b7e14d76`. 484 cards, 473 eligible cards, 275 stable identities, 96 team versions across 2021–2026. Loader validates complete distinct-ID rosters, a stronger-than-90 witness, and every band with low/high/Flex-heavy user exclusions. Optional portraits are presentation metadata; no historical powers changed.

## Isolated MVP fairness

100,000 championship-winning synthetic runs, seeds 0–99,999; 15,313,409 credited user rounds. Opponents in this isolated study have synthetic 65 power, outside production bands. This measures individual MVP fairness rather than tournament difficulty. Prepared-pool balance is measured separately below.

| Player power | Contributions | Contribution share | MVPs | MVP share |
| --- | --- | --- | --- | --- |
| 65.00 | 3,060,130 | 19.9833% | 19,722 | 19.722% |
| 75.00 | 3,062,622 | 19.9996% | 20,073 | 20.073% |
| 85.00 | 3,063,174 | 20.0032% | 20,035 | 20.035% |
| 95.00 | 3,061,908 | 19.9949% | 19,936 | 19.936% |
| 99.00 | 3,065,575 | 20.0189% | 20,234 | 20.234% |

Observed tiers: 1 point: 70.0047%, 2 point: 25.0025%, 3 point: 4.9928%. All shares met the automated tolerances (MVP 19–21%; contribution and tier absolute deviation <0.1 percentage point).

## Full-tournament and fixed-series balance

10,000 full tournaments per strength in each prepared and synthetic cohort: **120,000 runs**, plus **70,000 fixed BO5 trials** and **10,000 fixed QF trials**. Stages missed after elimination were exercised on separate audit streams. All 120,000 full-tournament title counts, group paths, stage counts, map/series scores and score-category distributions exactly match the previous v1.5 outcome-first report. Individual credits/MVPs intentionally differ.

| User team power | Prepared title rate | Synthetic title rate | Group pass (prepared) | QF pass | SF pass | Final pass |
| --- | --- | --- | --- | --- | --- | --- |
| 82.00 | 3.84% | 3.57% | 100.00% | 95.45% | 57.22% | 7.03% |
| 86.00 | 64.01% | 61.97% | 100.00% | 99.86% | 97.63% | 65.66% |
| 88.00 | 90.41% | 88.84% | 100.00% | 99.98% | 99.57% | 90.82% |
| 90.00 | 98.03% | 97.71% | 100.00% | 100.00% | 99.88% | 98.15% |
| 92.00 | 99.67% | 99.69% | 100.00% | 100.00% | 100.00% | 99.67% |
| 95.00 | 99.98% | 99.95% | 100.00% | 100.00% | 100.00% | 99.98% |

Stage pass rates are conditional on reaching that stage; group pass means qualifying. Title rates are full-run rates. These preserve the already approved forgiving calibration; no constants were adjusted.

| Fixed user power vs 90.00 | Map win rate | BO5 series win rate |
| --- | --- | --- |
| 75.00 | 10.657% | 0.020% |
| 80.00 | 16.733% | 0.430% |
| 85.00 | 34.177% | 22.250% |
| 88.00 | 60.748% | 77.620% |
| 90.00 | 67.903% | 94.780% |
| 92.00 | 72.160% | 99.030% |
| 95.00 | 77.235% | 99.920% |

These fixed trials are synthetic power fixtures; map rate and series rate measure different events. Each matchup used 10,000 seeds.

| Opponent band | Generations (actual + audit) | Observed underlying power | Failures | Max cohort p95 latency | Diversity range per cohort |
| --- | --- | --- | --- | --- | --- |
| group | 360,000 | 76.00–80.00 | 0 | 0.0155 ms | 797–30,000 |
| qf | 120,000 | 80.00–84.00 | 0 | 0.0118 ms | 4,061–10,000 |
| sf | 120,000 | 84.00–87.00 | 0 | 0.0145 ms | 3,816–10,000 |
| final | 120,000 | 88.00–90.00 | 0 | 0.1135 ms | 627–10,000 |

720,000 valid opponent generations; zero interruptions or invalid non-champion awards. The final hard ceiling remains 90.00. The raw report includes per-cohort latency percentiles, retries, signatures, MVP slot distribution and lower-power MVP examples.

## Limits

Fairness studies use explicitly synthetic ratings. Prepared-dataset validation and prepared-pool balance were run separately; browser tests use prepared cards plus clearly labeled optional-image fixtures. Statistical observations are measured samples, not guarantees of exact frequencies in finite play. No deployment was performed.

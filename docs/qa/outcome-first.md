# Outcome-first simulation verification — engine v1.5

The current `note.md` explicitly replaces the older round-driven winner selection. Series odds retain the existing user advantage and stage scales. Conditional scores use actual base-power differences, without that advantage. No draft rules, rating data, power calculations, opponent bands, commentary frequency, animation layout or MVP scoring constants changed.

## Reproduction

Node **v24.23.0**, darwin / arm64, Apple M5. Prepared release `2aed39626d19534e`, fingerprint `e341ddf36e85c4f2`, SHA-256 `7d64823db374e243858e15aee5bb34b31b02abdbf6581ceb92374945b7e14d76`.

```sh
npm run --silent qa:balance -- 10000 data/champions.json 100000 > docs/qa/outcome-first-balance.json
```

Exit 0; elapsed 27.74 seconds. [Raw report](outcome-first-balance.json) includes all seeds, tables, scoreline/category counts, per-stage rates, opponent power bounds, diversity, search attempts, generation latency, ledger totals and MVP distributions.

## Fixed matchups: series and map rates

Each row uses **100,000 complete seeded series**, including forms and every round contribution. `validateSeries` checked each result. These are explicitly synthetic fixed-power rosters, not fabricated historical cards. Final first seeds are 3,000,000 + 100,000 × row index; QF starts at 4,000,000.

| Stage | User / opponent | Target series win | Observed series win | Observed map win | Wins / trials |
|---|---|---:|---:|---:|---:|
| final | 75.00 / 90.00 | 0.00708% | 0.007% | 11.025% | 7 / 100,000 |
| final | 80.00 / 90.00 | 0.45463% | 0.423% | 16.515% | 423 / 100,000 |
| final | 85.00 / 90.00 | 22.75447% | 22.654% | 34.231% | 22,654 / 100,000 |
| final | 88.00 / 90.00 | 78.20703% | 78.313% | 60.868% | 78,313 / 100,000 |
| final | 90.00 / 90.00 | 95.00000% | 95.018% | 67.839% | 95,018 / 100,000 |
| final | 92.00 / 90.00 | 99.01570% | 99.010% | 72.163% | 99,010 / 100,000 |
| final | 95.00 / 90.00 | 99.91847% | 99.919% | 77.260% | 99,919 / 100,000 |
| qf | 90.00 / 84.00 | 99.99276% | 99.994% | 82.650% | 99,994 / 100,000 |

Map rates are descriptive consequences of the conditional score model. They are not independent map-win probabilities used to determine series winners.

## Conditional scorelines

Among **user victories**, percentages below are conditional on winning that series. The table is independent of the series win-rate table above.

| User / opponent (final) | Victory sample | 3–0 | 3–1 | 3–2 |
|---|---:|---:|---:|---:|
| 75.00 / 90.00 | 7 | 0.000% | 42.857% | 57.143% |
| 80.00 / 90.00 | 423 | 13.948% | 44.917% | 41.135% |
| 85.00 / 90.00 | 22,654 | 14.955% | 39.785% | 45.259% |
| 88.00 / 90.00 | 78,313 | 15.055% | 39.841% | 45.104% |
| 90.00 / 90.00 | 95,018 | 15.127% | 39.982% | 44.891% |
| 92.00 / 90.00 | 99,010 | 21.766% | 43.240% | 34.993% |
| 95.00 / 90.00 | 99,919 | 35.253% | 41.409% | 23.339% |

The 90.00 vs 84.00 QF had 99,994 victories: **58.026% 2–0 / 41.974% 2–1**, against the requested 58% / 42% conditional distribution at +6 power.

Among **user defeats**, these are the opponent’s winning scorelines:

| User / opponent (final) | Defeat sample | Opponent 3–0 | Opponent 3–1 | Opponent 3–2 |
|---|---:|---:|---:|---:|
| 75.00 / 90.00 | 99,993 | 69.945% | 22.957% | 7.098% |
| 80.00 / 90.00 | 99,577 | 54.905% | 32.009% | 13.085% |
| 85.00 / 90.00 | 77,346 | 35.094% | 41.674% | 23.232% |
| 88.00 / 90.00 | 21,687 | 21.391% | 43.445% | 35.164% |
| 90.00 / 90.00 | 4,982 | 14.492% | 39.322% | 46.186% |
| 92.00 / 90.00 | 990 | 15.152% | 39.697% | 45.152% |
| 95.00 / 90.00 | 81 | 16.049% | 38.272% | 45.679% |

The 75.00 user had only seven victories, and the 95.00 user had only 81 defeats. Their small conditional samples do not establish a reliable distribution. At equal power, 95.018% series wins coexist with roughly 15% sweeps; at 92.00 vs 90.00, 99.010% series wins coexist with roughly 21.8% sweeps.

## Full tournaments

10,000 seeds for each strength in the prepared pool, and independently 10,000 for each labeled synthetic fixture: **120,000 full tournaments**. Unplayed bands are audited on a separate seed stream after elimination. Audits preserve user exclusions and five-ID signature novelty. Title rates below are full-tournament rates; stage pass rates are conditional on reaching that stage.

| Pool | Power | Title rate | Group qualification | QF pass | SF pass | Final pass |
|---|---:|---:|---:|---:|---:|---:|
| Prepared | 82.00 | 3.840% | 100.000% | 95.450% | 57.224% | 7.030% |
| Prepared | 86.00 | 64.010% | 100.000% | 99.860% | 97.627% | 65.658% |
| Prepared | 88.00 | 90.410% | 100.000% | 99.980% | 99.570% | 90.819% |
| Prepared | 90.00 | 98.030% | 100.000% | 100.000% | 99.880% | 98.148% |
| Prepared | 92.00 | 99.670% | 100.000% | 100.000% | 100.000% | 99.670% |
| Prepared | 95.00 | 99.980% | 100.000% | 100.000% | 100.000% | 99.980% |
| Synthetic | 82.00 | 3.570% | 100.000% | 93.720% | 54.577% | 6.979% |
| Synthetic | 86.00 | 61.970% | 100.000% | 99.910% | 97.147% | 63.847% |
| Synthetic | 88.00 | 88.840% | 100.000% | 99.990% | 99.580% | 89.224% |
| Synthetic | 90.00 | 97.710% | 100.000% | 100.000% | 99.960% | 97.749% |
| Synthetic | 92.00 | 99.690% | 100.000% | 100.000% | 100.000% | 99.690% |
| Synthetic | 95.00 | 99.950% | 100.000% | 100.000% | 100.000% | 99.950% |

All runs completed without generation interruptions. Group path counts, map rates and per-stage series rates are retained in the raw report. These measurements preserve the earlier draft-first high title odds; no balance constants were adjusted to hit older spec title targets.

## Opponent generation

| Pool / stage | Generations | Underlying power bounds | Distinct signatures per strength (min–max) | Worst p99 / max latency (ms) | Failures |
|---|---:|---|---|---|---:|
| Prepared / group | 180,000 | 76.0000–80.0000 | 29,998–30,000 | 0.017 / 0.197 | 0 |
| Prepared / qf | 60,000 | 80.0000–84.0000 | 10,000–10,000 | 0.012 / 0.741 | 0 |
| Prepared / sf | 60,000 | 84.0000–87.0000 | 9,999–10,000 | 0.017 / 0.495 | 0 |
| Prepared / final | 60,000 | 88.0000–90.0000 | 9,996–10,000 | 0.162 / 0.387 | 0 |
| Synthetic / group | 180,000 | 76.0000–80.0000 | 797–797 | 0.022 / 0.514 | 0 |
| Synthetic / qf | 60,000 | 80.0000–84.0000 | 4,061–4,136 | 0.007 / 0.128 | 0 |
| Synthetic / sf | 60,000 | 84.0000–87.0000 | 3,816–3,877 | 0.007 / 0.323 | 0 |
| Synthetic / final | 60,000 | 88.0000–90.0000 | 627–627 | 0.026 / 1.870 | 0 |

All **720,000 opponent generations** passed exact underlying power checks, role/identity checks, user exclusions and signature novelty. No fallback searches or generation failures occurred in these cohorts. Latencies are local Node measurements, not browser timings.

## Champion MVP distribution

Counts across the complete tournaments, in canonical slot order. The unchanged integer ledger includes user round wins in lost maps and series.

| Pool / power | Duelist | Initiator | Controller | Sentinel | Flex | Lower-rated MVP |
|---|---:|---:|---:|---:|---:|---:|
| Prepared / 82.00 | 90 | 64 | 69 | 80 | 81 | 303 |
| Prepared / 86.00 | 1253 | 1123 | 1337 | 1262 | 1426 | 4975 |
| Prepared / 88.00 | 1796 | 1889 | 1886 | 1957 | 1513 | 7084 |
| Prepared / 90.00 | 1500 | 1759 | 2130 | 2004 | 2410 | 7393 |
| Prepared / 92.00 | 1528 | 3572 | 2474 | 1700 | 693 | 6395 |
| Prepared / 95.00 | 1295 | 205 | 1353 | 1721 | 5424 | 4574 |
| Synthetic / 82.00 | 5 | 220 | 42 | 20 | 70 | 137 |
| Synthetic / 86.00 | 98 | 3545 | 752 | 394 | 1408 | 2652 |
| Synthetic / 88.00 | 151 | 5162 | 1050 | 612 | 1909 | 3722 |
| Synthetic / 90.00 | 161 | 5668 | 1197 | 674 | 2071 | 4103 |
| Synthetic / 92.00 | 199 | 5697 | 1258 | 633 | 2182 | 4272 |
| Synthetic / 95.00 | 197 | 5655 | 1210 | 715 | 2218 | 4340 |

Exactly one MVP per champion; zero non-champion awards. Aggregate credited user rounds equal aggregate user round wins. Lower-rated MVP examples, card IDs and seed values are in the raw report.

## Integration checks

All commands below exited 0 on Node 24.23.0:

| Command | Result |
|---|---|
| `npm test` | 149 tests passed across eight files |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed |
| `npm run build` | Passed; static `dist`, no backend |
| `npm run qa:data` | Prepared dataset passed: 484 cards, 473 eligible, 96 teams, 275 stable identities, all six years and all opponent bands |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` | 39 passed, one intentional skip of the desktop-only laptop layout case on mobile; desktop and 360px mobile |
| Balance command above | 800,000 fixed series, 120,000 full tournaments, 720,000 legal opponents |

The browser suite covers draft locks/Flex/rerolls, fixed results before animation, refresh/Skip/reduced-motion replay, chronological gated commentary, champion-only MVP, literal champion/loss shares, prior-save confirmation, keyboard flow, local-only requests and mobile layout.

Initial browser attempts were blocked by the sandbox preview port, then by missing bundled Chromium. Installed Google Chrome was used with local-server permission. The first complete run found one-bit Node/Chrome probability differences causing strict save rejection; unit regressions failed before adding machine-precision tolerance. The final full browser rerun passed.

The independent code review found an unreachable extreme-tail upset with direct upper-tail comparison. A real Mulberry32 zero-draw regression failed before changing the single Bernoulli to sample the smaller tail. It now verifies the legal 95.00 vs 78.00 upset, exact seeded replay, frozen-save acceptance and rejection of a substituted winner. A separate asymmetric-map regression covers the review’s conditional map-power test gap. All balance measurements in this report were rerun after the fix.

## Save and determinism contract

- Engine/save key: `v1.5` / `champs-mayhem:v1.5`. Earlier v1.3 and v1.4 saves require confirmed restart; no outcome migration.
- Each series forks the independent outcome, score and contribution streams from the saved parent RNG state and advances the parent exactly once. One Bernoulli draw locks the winner before score generation. Existing independent commentary streams remain unchanged.
- Forms use ten canonical draws per map, then two contribution draws per played round. Forms, tiers and commentary cannot override recorded rounds.
- Saves validate the frozen series probability and predetermined winner against the outcome stream, parent RNG chain, five-slot opponent, score categories, legal round chronology, paired overtime, broadcast and terminal MVP. Restore does not generate a replacement series.
- Probability values are not rounded. Save recomputation permits only `Number.EPSILON` absolute variation for JavaScript-engine `Math.exp` differences. Sampling the smaller tail keeps zero as a reachable upset draw; the finite 32-bit PRNG still quantizes probabilities below one in 2³².
- Tests verify score-table changes preserve winners and future parent RNG state, and contribution/form changes preserve every round outcome.

No deployment was performed.

# Draft-first balance QA — engine v1.4

`note.md` authorizes the new outcome model and supersedes the original symmetric scale-32 logistic, outcome-affecting form and 20–35% strong-draft title target. This report replaces the earlier v1.3 balance measurements. Existing drafting, opponent bands, ratings, commentary templates and MVP scoring are preserved.

On the prepared pool, **90.00 drafts won 97.97% of tournaments**, within the requested 95–99% range. **88.00 drafts won 90.35%** and **82.00 drafts won 3.71%**. All 120,000 full tournaments terminated normally. All 720,000 played/audit opponent generations passed exact underlying power, role, identity exclusion and signature checks; zero generation failures and zero fallbacks occurred.

## Probability contract

- Target series probability: `sigmoid((userBasePower - opponentBasePower + 1.2 * Math.log(19)) / stageScale)`.
- Stage scales: group 0.9, quarterfinal 1.0, semifinal 1.1, final 1.2.
- Regulation map wins sum `C(12+k,k) * p^13 * (1-p)^k` for `k=0..11`. Reaching 12–12 has probability `C(24,12) * (p*(1-p))^12`; the user then wins overtime with probability `p^2 / (p^2 + (1-p)^2)`.
- BO3 probability is `m^2 * (3-2m)`; BO5 probability is `m^3 * (10-15m+6m^2)`. A deterministic 56-step bisection inverts the smaller series tail, avoiding cancellation for strong legal drafts. No probabilities are rounded or clamped.
- Equal-power final: target **95.000000% BO5**, approximately 81.074462% per map and 58.333230% per round. 90.00 vs 84.00 quarterfinal: target **99.99276% BO3**, exceeding 99.9%.
- All maps in a series use the base-power probability. Independent rounded ±8 forms affect contribution sampling only. Outcome, contributor and tier RNG draw order is unchanged; commentary runs on its existing separate streams.

No draft-first reference module/tests were present in the supplied repository. The explicit requirements were implemented directly. Unit tests independently verify conversion using backwards dynamic programming over regulation score states and the analytic unlimited-overtime boundary, plus recursive series enumeration.

## Reproduction and validation

`npm run --silent qa:balance > docs/qa/balance.json` exited 0 in 14.17 seconds on v24.23.0, darwin/arm64, Apple M5. The default trial count is 10,000 per scenario. [Machine-readable measurements](balance.json) include complete rosters, seed ranges, counts, generation attempt/latency percentiles and MVP examples.

Prepared data: release `2aed39626d19534e`, runtime fingerprint `e341ddf36e85c4f2`, SHA-256 `7d64823db374e243858e15aee5bb34b31b02abdbf6581ceb92374945b7e14d76`. `npm run qa:data` exited 0: 484 cards, 96 team versions, 473 eligible cards, all six editions, and successful low/high/Flex-heavy user-exclusion band witnesses. Historical card powers were not recalculated.

Each strength uses 10,000 consecutive seeds. Prepared cohorts start at 1,000,000 through 1,500,000 in 100,000 increments; synthetic cohorts at 2,000,000 through 2,500,000. Fixed BO5 cohorts start at 3,000,000 through 3,600,000. Separate audit streams XOR the tournament seed with `0x80000000` and exercise every missed position in the three-group-series plus three-playoff schedule, including group deciders and stages after elimination. Audit draws retain user exclusions and within-run signature novelty but do not affect title rates.

Tournaments start from legal reviewed rosters. Prepared scenarios use real cards with exact displayed power; synthetic scenarios use clearly labeled fixture cards. Simulation uses the production per-round engine and the production reducer for Skip/Advance. The benchmark omits presentation broadcasts; integrated browser/state tests cover the separate commentary path.

## Full tournaments

Stage pass rates are conditional on reaching the stage. Title rates use all 10,000 runs. Map/series rates aggregate only played matches, separately from title rates and audit probes.

### Prepared dataset

| Power | Group advance | QF win | SF win | Final win | Titles | Maps won | Series won |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 82.00 | 100.00% | 95.26% | 56.80% | 6.86% | 371/10,000 (3.71%) | 72.05% | 78.53% |
| 86.00 | 100.00% | 99.92% | 97.89% | 66.03% | 6,458/10,000 (64.58%) | 84.71% | 92.88% |
| 88.00 | 100.00% | 99.98% | 99.62% | 90.71% | 9,035/10,000 (90.35%) | 91.88% | 98.07% |
| 90.00 | 100.00% | 100.00% | 99.94% | 98.03% | 9,797/10,000 (97.97%) | 95.72% | 99.59% |
| 92.00 | 100.00% | 100.00% | 99.97% | 99.43% | 9,940/10,000 (99.40%) | 97.74% | 99.88% |
| 95.00 | 100.00% | 100.00% | 100.00% | 99.96% | 9,996/10,000 (99.96%) | 99.12% | 99.99% |

### Synthetic fixtures

| Power | Group advance | QF win | SF win | Final win | Titles | Maps won | Series won |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 82.00 | 100.00% | 93.46% | 54.71% | 6.30% | 322/10,000 (3.22%) | 71.93% | 78.19% |
| 86.00 | 100.00% | 99.91% | 97.05% | 64.37% | 6,241/10,000 (62.41%) | 84.21% | 92.43% |
| 88.00 | 100.00% | 99.98% | 99.49% | 89.71% | 8,923/10,000 (89.23%) | 91.38% | 97.84% |
| 90.00 | 100.00% | 100.00% | 99.96% | 97.98% | 9,794/10,000 (97.94%) | 95.65% | 99.59% |
| 92.00 | 100.00% | 100.00% | 100.00% | 99.50% | 9,950/10,000 (99.50%) | 97.70% | 99.90% |
| 95.00 | 100.00% | 100.00% | 100.00% | 99.97% | 9,997/10,000 (99.97%) | 99.03% | 99.99% |

## Opponent bounds, diversity and latency

Observed bounds below use underlying power before display rounding. Signature diversity is the per-strength minimum–maximum; identities can recur across different runs. Each prepared/synthetic stage has 60,000 draws, except group with 180,000. Latency and attempt columns show the largest per-cohort p50/p95/p99 and the overall maximum; latency measures opponent generation under Node, not browser end-to-end time.

| Pool | Stage | Played / audit | Underlying power | Unique signatures | Attempts p50 / p95 / p99 / max | Generation ms p50 / p95 / p99 / max |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Prepared | group | 120,022 / 59,978 | 76.00–80.00 | 29,997–30,000 | 4 / 15 / 22 / 59 | 0.0069 / 0.0141 / 0.0234 / 2.6224 |
| Prepared | qf | 60,000 / 0 | 80.00–84.00 | 10,000–10,000 | 1 / 4 / 6 / 17 | 0.0060 / 0.0093 / 0.0180 / 2.9369 |
| Prepared | sf | 59,516 / 484 | 84.00–87.00 | 10,000–10,000 | 4 / 14 / 22 / 45 | 0.0067 / 0.0133 / 0.0218 / 0.6623 |
| Prepared | final | 55,143 / 4,857 | 88.00–90.00 | 9,996–10,000 | 72 / 307 / 484 / 1019 | 0.0283 / 0.1052 / 0.1692 / 3.8760 |
| Synthetic | group | 120,021 / 59,979 | 76.00–80.00 | 797–797 | 10 / 42 / 63 / 159 | 0.0048 / 0.0130 / 0.0187 / 0.1763 |
| Synthetic | qf | 60,000 / 0 | 80.00–84.00 | 4,081–4,119 | 2 / 6 / 9 / 17 | 0.0025 / 0.0036 / 0.0045 / 0.0996 |
| Synthetic | sf | 59,335 / 665 | 84.00–87.00 | 3,828–3,861 | 2 / 6 / 9 / 25 | 0.0025 / 0.0038 / 0.0047 / 0.1053 |
| Synthetic | final | 54,752 / 5,248 | 88.00–90.00 | 627–627 | 13 / 53 / 82 / 212 | 0.0054 / 0.0158 / 0.0235 / 0.1285 |

The final hard ceiling remains 90.00 underlying power; exact cent-boundary and above-ceiling-rounding rejection tests remain in the opponent suite. Fallback and search exhaustion are exercised by deterministic unit fixtures, rather than occurring during this prepared-pool benchmark.

## Fixed-power BO5 vs 90.00

Each row is a separate 10,000-seed synthetic matchup using production simulation, including form and contribution draws. Map rates count played maps; BO5 rates count series. These are not complete-tournament title rates.

| User power | Expected map win | Observed maps won | Expected BO5 win | Observed BO5 won |
| --- | ---: | ---: | ---: | ---: |
| 75.00 | 1.9390% | 616/30,616 (2.01%) | 0.007080% | 0/10,000 (0.00%) |
| 80.00 | 8.0129% | 2,616/32,550 (8.04%) | 0.454626% | 44/10,000 (0.44%) |
| 85.00 | 34.5057% | 13,983/40,029 (34.93%) | 22.754466% | 2,322/10,000 (23.22%) |
| 88.00 | 66.1274% | 26,228/39,748 (65.99%) | 78.207034% | 7,808/10,000 (78.08%) |
| 90.00 | 81.0745% | 29,195/35,995 (81.11%) | 95.000000% | 9,484/10,000 (94.84%) |
| 92.00 | 89.4949% | 29,835/33,311 (89.57%) | 99.015703% | 9,902/10,000 (99.02%) |
| 95.00 | 95.5650% | 29,994/31,317 (95.78%) | 99.918467% | 9,995/10,000 (99.95%) |

At 75.00 vs 90.00, zero BO5 wins were observed in this cohort; the mathematical probability remains nonzero (approximately 0.007080%, or 0.708 expected wins per 10,000). This sample does not demonstrate observed upset wins at that gap. Equal-power BO5 observed 94.84%, consistent with its exact 95% target. Both the expected probabilities and observed fixed-power rates increase with power.

## Impact ledger and champion MVP

Every user round win, including rounds in lost maps/series, matched the five-slot ledger count. All champions received exactly one MVP; no active or eliminated run received one. Form still changes individual credit, while targeted tests show that changing only form values preserves scores, round outcomes, tiers and gameplay RNG state.

| Pool | Power | Duelist MVP | Initiator MVP | Controller MVP | Sentinel MVP | Flex MVP | Below highest rating |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Prepared | 82.00 | 80 | 60 | 78 | 67 | 86 | 285/371 (76.82%) |
| Prepared | 86.00 | 1,334 | 1,119 | 1,375 | 1,249 | 1,381 | 5,077/6,458 (78.62%) |
| Prepared | 88.00 | 1,848 | 1,854 | 1,875 | 1,878 | 1,580 | 7,157/9,035 (79.21%) |
| Prepared | 90.00 | 1,523 | 1,808 | 2,042 | 2,129 | 2,295 | 7,502/9,797 (76.57%) |
| Prepared | 92.00 | 1,625 | 3,415 | 2,486 | 1,687 | 727 | 6,525/9,940 (65.64%) |
| Prepared | 95.00 | 1,311 | 222 | 1,419 | 1,710 | 5,334 | 4,662/9,996 (46.64%) |
| Synthetic | 82.00 | 6 | 180 | 42 | 16 | 78 | 142/322 (44.10%) |
| Synthetic | 86.00 | 118 | 3,537 | 791 | 393 | 1,402 | 2,704/6,241 (43.33%) |
| Synthetic | 88.00 | 170 | 4,945 | 1,151 | 616 | 2,041 | 3,978/8,923 (44.58%) |
| Synthetic | 90.00 | 206 | 5,495 | 1,275 | 722 | 2,096 | 4,299/9,794 (43.89%) |
| Synthetic | 92.00 | 226 | 5,494 | 1,351 | 714 | 2,165 | 4,456/9,950 (44.78%) |
| Synthetic | 95.00 | 207 | 5,591 | 1,290 | 737 | 2,172 | 4,406/9,997 (44.07%) |

For example, at prepared seed 1,400,001 the 91.82-rated zekken (2024) earned MVP with 221 ledger units on a roster whose highest rating was 93.31. No power tie-break or new clutch/momentum modifier was introduced.

## Integrated checks and review

- `npm test`: 141 tests across seven files passed on Node 24.23.0. New tests cover exact calibration, stage scales, monotonicity, extreme legal tails, overtime and form/outcome separation. Every group path and each knockout loss is covered with labeled scripted outcome draws.
- `npm run lint`, `npm run typecheck`, `npm run qa:data`: exit 0.
- `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`: 32/32 desktop/mobile scenarios passed in 29.6 seconds against the production build. The initial sandboxed attempt failed to bind the local preview server (`EPERM`); the authorized retry outside the sandbox exited 0.
- Browser checks cover locked roles/Flex, rerolls, every stage, refresh/Skip, chronological late commentary, champion-only MVP and exact share text, reduced motion, keyboard flow, 360px viewport, static local assets and v1.3-save retention/cancel/confirmed restart into v1.4.
- Independent read-only review found no Critical/Important/Minor findings within the balance/version scope; reviewer independently ran 93 balance/simulation/state tests successfully. Unrelated existing presentation/commentary work was excluded from the change review and preserved.
- Engine/storage version is v1.4; earlier saves are rejected and retained until confirmation. No historical outcomes are migrated. No deployment was performed.

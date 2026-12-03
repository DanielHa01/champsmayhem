# Balance QA

The prepared 88.00 and 90.00 rosters won 21.54% and 32.76% of their tournaments. Those rates fall within the 20–35% target range for initial review. The 95.00 roster won 67.81%, leaving room for elimination at the highest measured strength. All 720,000 opponent draws, including audit draws, passed the exact stage bands and composition checks.

## Reproduction

`npm run --silent qa:balance > docs/qa/balance.json` exited 0 in 26.17 seconds on Node.js 24.23.0, macOS arm64, Apple M5. The prepared dataset is release `2aed39626d19534e` with runtime fingerprint `e341ddf36e85c4f2`. The command accepts an optional trial count and prepared dataset path. The JSON includes the seed ranges, per-scenario measurements, selected card IDs, and MVP examples.

[Machine-readable results](balance.json) · [Prepared dataset QA](dataset.md)

Each full-run cohort contains 10,000 seeds. In strength order 82.00, 86.00, 88.00, 90.00, 92.00, 95.00, prepared cohorts start at 1,000,000 through 1,500,000 in steps of 100,000. Synthetic cohorts start at 2,000,000 through 2,500,000 on the same schedule. Each uses its start seed and the following 9,999 integers. Fixed BO5 cohort seeds start at 3,000,000 through 3,600,000 in strength order 75.00, 80.00, 85.00, 88.00, 90.00, 92.00, 95.00.

Prepared tournaments use one legal historical card assignment per strength. The benchmark starts at roster review, uses the cent-rounded power for simulation, drafts opponents with the production generator, simulates the full per-round ledger, and hands each frozen series to the production reducer for Skip and Advance. The synthetic cohorts use labeled fixture opponents and a fixture user roster at the same six strengths. The fixture user card ratings vary by slot, with a mean equal to the target strength and zero weak-link penalty.

Each seed also exercises any missed series position in the three-group-match and three-playoff schedule. These audit draws use the seed XOR `0x80000000`, honor all user and within-run signature exclusions, and run the same simulator. Tournament rates count played series on the legal path. Generation measurements include both played and audit draws.

## Prepared user rosters

| Power | Duelist | Initiator | Controller | Sentinel | Flex |
| --- | --- | --- | --- | --- | --- |
| 82.00 | LewN (2026, 82.06) | Knight (2025, 81.86) | Boo (2025, 82.00) | k1Ng (2021, 81.79) | Chronicle (2023, 82.28) |
| 86.00 | BuZz (2022, 85.97) | Chronicle (2021, 85.76) | Nivera (2021, 86.11) | BABYBAY (2026, 85.97) | qck (2021, 86.18) |
| 88.00 | Flashback (2025, 88.03) | keznit (2022, 88.08) | AtaKaptan (2023, 88.09) | keiko (2026, 88.12) | CHICHOO (2024, 87.69) |
| 90.00 | something (2025, 89.57) | ShahZaM (2021, 89.83) | Kicks (2026, 90.16) | Sushiboys (2021, 90.08) | hoody (2023, 90.36) |
| 92.00 | zekken (2024, 91.82) | brawk (2025, 93.31) | MaKo (2021, 92.58) | Derke (2022, 91.92) | hoody (2023, 90.36) |
| 95.00 | kamo (2026, 94.81) | trent (2026, 92.00) | MaKo (2022, 95.06) | erde (2026, 95.37) | kiNgg (2022, 97.75) |

## Full tournaments

Stage pass rates use the number of runs that reached each stage. Map and series rates count all played maps and series across the ladder. Title rates use the entire 10,000-run cohort per strength. All 120,000 runs reached an elimination or championship.

### Prepared dataset

| Power | Group advance | Quarterfinal win | Semifinal win | Final win | Titles | Maps won | Series won |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 82.00 | 71.54% | 49.08% | 34.83% | 18.15% | 222/10,000 (2.22%) | 54.39% | 57.14% |
| 86.00 | 90.34% | 68.19% | 53.57% | 34.48% | 1,138/10,000 (11.38%) | 63.30% | 70.37% |
| 88.00 | 95.37% | 76.62% | 63.21% | 46.63% | 2,154/10,000 (21.54%) | 67.39% | 76.27% |
| 90.00 | 97.52% | 82.79% | 71.17% | 57.01% | 3,276/10,000 (32.76%) | 71.35% | 81.17% |
| 92.00 | 98.93% | 88.51% | 79.53% | 68.31% | 4,757/10,000 (47.57%) | 75.51% | 86.26% |
| 95.00 | 99.72% | 93.56% | 88.07% | 82.52% | 6,781/10,000 (67.81%) | 81.49% | 92.16% |

### Synthetic fixtures

| Power | Group advance | Quarterfinal win | Semifinal win | Final win | Titles | Maps won | Series won |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 82.00 | 70.08% | 48.36% | 34.05% | 15.68% | 181/10,000 (1.81%) | 53.93% | 56.36% |
| 86.00 | 89.55% | 67.54% | 54.15% | 33.50% | 1,097/10,000 (10.97%) | 62.86% | 69.80% |
| 88.00 | 94.13% | 74.76% | 62.73% | 45.27% | 1,998/10,000 (19.98%) | 66.87% | 75.39% |
| 90.00 | 97.33% | 82.48% | 71.38% | 56.39% | 3,231/10,000 (32.31%) | 71.02% | 80.92% |
| 92.00 | 99.11% | 87.39% | 78.25% | 67.46% | 4,572/10,000 (45.72%) | 75.13% | 85.71% |
| 95.00 | 99.72% | 93.36% | 87.16% | 82.43% | 6,689/10,000 (66.89%) | 81.13% | 91.86% |

All six group paths occurred in both datasets. The counts below come from 60,000 runs per dataset.

| Pool | WW | WLW | LWW | LL | WLL | LWL |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Prepared | 44,572 | 5,333 | 5,437 | 1,940 | 1,304 | 1,414 |
| Synthetic | 44,050 | 5,442 | 5,500 | 2,089 | 1,438 | 1,481 |

## Opponent generation

The report covers 360,000 draws per pool. Every generated roster passed slot legality, stable-ID uniqueness, user identity exclusion, within-run signature novelty, and the exact underlying power band checks. The generator reported zero failures and used only randomized attempts in these cohorts. Controlled fallback and budget exhaustion are covered by the opponent unit tests.

Power units are 1/2000 of a power point. Signature diversity is the minimum and maximum number of unique five-ID signatures per 10,000-seed cohort. Each cohort draws 30,000 group opponents and 10,000 per playoff stage. Diversity combines actual and audit draws, with signature novelty required within each run.

| Pool | Stage | Played draws | Audit draws | Power range | Exact power units | Unique signatures | First attempt |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Prepared | Group | 133,488 | 46,512 | 76.00–80.00 | 152,000–160,000 | 29,997–30,000 | 19.65% |
| Prepared | Quarterfinal | 55,342 | 4,658 | 80.00–84.00 | 160,000–168,000 | 10,000–10,000 | 56.41% |
| Prepared | Semifinal | 43,138 | 16,862 | 84.00–87.00 | 168,000–174,000 | 9,999–10,000 | 20.15% |
| Prepared | Final | 30,069 | 29,931 | 88.00–90.00 | 176,000–180,000 | 9,996–10,000 | 1.15% |
| Synthetic | Group | 133,861 | 46,139 | 76.00–80.00 | 152,000–160,000 | 797–797 | 7.07% |
| Synthetic | Quarterfinal | 54,992 | 5,008 | 80.00–84.00 | 160,000–168,000 | 4,065–4,137 | 44.20% |
| Synthetic | Semifinal | 42,473 | 17,527 | 84.00–87.00 | 168,000–174,000 | 3,840–3,866 | 40.37% |
| Synthetic | Final | 29,465 | 30,535 | 88.00–90.00 | 176,000–180,000 | 627–627 | 5.54% |

Each p50, p95, and p99 below is the largest corresponding percentile across the six strength cohorts. The max is the largest single observed draw. Attempt counts include the successful attempt. Latency measures `draftOpponent` with `performance.now()` under Node, including candidate filtering and randomized attempts. Simulation and ledger processing are timed in the full-command duration above.

| Pool | Stage | Attempts p50 / p95 / p99 / max | Generation ms p50 / p95 / p99 / max |
| --- | --- | ---: | ---: |
| Prepared | Group | 4 / 15 / 22 / 59 | 0.019 / 0.042 / 0.081 / 20.834 |
| Prepared | Quarterfinal | 1 / 4 / 6 / 12 | 0.017 / 0.030 / 0.067 / 4.265 |
| Prepared | Semifinal | 4 / 14 / 22 / 63 | 0.019 / 0.039 / 0.078 / 5.194 |
| Prepared | Final | 72 / 315 / 487 / 960 | 0.069 / 0.278 / 0.465 / 16.043 |
| Synthetic | Group | 10 / 42 / 64 / 152 | 0.009 / 0.027 / 0.043 / 19.263 |
| Synthetic | Quarterfinal | 2 / 6 / 9 / 22 | 0.004 / 0.008 / 0.013 / 0.946 |
| Synthetic | Semifinal | 2 / 6 / 10 / 20 | 0.005 / 0.008 / 0.013 / 1.938 |
| Synthetic | Final | 13 / 53 / 81 / 199 | 0.011 / 0.033 / 0.055 / 2.145 |

### Browser engine profile

An independent Playwright run in headless Chrome 158.0.8127.107 sampled 6,000 prepared-pool opponent generations on the same Apple M5. A local Vite page imported the engine modules directly and loaded the prepared JSON in the browser in 29.485 ms. The profile used the historical 95.00 roster at seeds 1,500,000–1,500,999 and ran all six series positions per seed with shared identity and signature exclusions. The inline timers measure generation only. All 6,000 draws succeeded.

| Stage | Samples | p50 ms | p95 ms | p99 ms | Max ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Group | 3,000 | 0.015 | 0.025 | 0.035 | 0.270 |
| Quarterfinal | 1,000 | 0.015 | 0.020 | 0.035 | 0.390 |
| Semifinal | 1,000 | 0.015 | 0.025 | 0.040 | 0.120 |
| Final | 1,000 | 0.055 | 0.215 | 0.390 | 0.575 |

## Fixed-power BO5

Each 10,000-seed cohort uses synthetic user cards at the listed power and synthetic opponent cards at 90.00. It runs the production BO5 simulation, including map form and round-impact draws. Map and BO5 win rates increase with user power. Equal power produces approximately 50% wins, and the 75.00 roster still won 129 series.

| User power | Maps won | BO5 won |
| --- | ---: | ---: |
| 75.00 | 3,981/33,776 (11.79%) | 129/10,000 (1.29%) |
| 80.00 | 7,993/36,851 (21.69%) | 716/10,000 (7.16%) |
| 85.00 | 14,008/39,938 (35.07%) | 2,380/10,000 (23.80%) |
| 88.00 | 17,912/41,051 (43.63%) | 3,838/10,000 (38.38%) |
| 90.00 | 20,654/41,222 (50.10%) | 5,007/10,000 (50.07%) |
| 92.00 | 23,239/40,970 (56.72%) | 6,251/10,000 (62.51%) |
| 95.00 | 26,224/39,774 (65.93%) | 7,767/10,000 (77.67%) |

## Impact ledger and champion MVP

All scored user rounds matched the combined five-slot ledger count in every cohort, including user rounds won in lost maps and series. All 36,096 champions received one MVP, and no active or eliminated run received one. A lower-rated card means its exported rating is lower than the highest rating in its own five-card roster.

### Prepared MVPs

| Power | Duelist | Initiator | Controller | Sentinel | Flex | Below highest rating |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 82.00 | 52 | 35 | 41 | 36 | 58 | 164/222 (73.87%) |
| 86.00 | 214 | 207 | 247 | 229 | 241 | 897/1,138 (78.82%) |
| 88.00 | 406 | 464 | 453 | 467 | 364 | 1,687/2,154 (78.32%) |
| 90.00 | 482 | 559 | 711 | 710 | 814 | 2,462/3,276 (75.15%) |
| 92.00 | 785 | 1,670 | 1,147 | 824 | 331 | 3,087/4,757 (64.89%) |
| 95.00 | 790 | 150 | 949 | 1,160 | 3,732 | 3,049/6,781 (44.96%) |

### Synthetic MVPs

| Power | Duelist | Initiator | Controller | Sentinel | Flex | Below highest rating |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 82.00 | 2 | 100 | 22 | 15 | 42 | 81/181 (44.75%) |
| 86.00 | 14 | 665 | 124 | 58 | 236 | 432/1,097 (39.38%) |
| 88.00 | 34 | 1,134 | 263 | 119 | 448 | 864/1,998 (43.24%) |
| 90.00 | 58 | 1,881 | 376 | 217 | 699 | 1,350/3,231 (41.78%) |
| 92.00 | 74 | 2,692 | 526 | 294 | 986 | 1,880/4,572 (41.12%) |
| 95.00 | 118 | 3,888 | 812 | 466 | 1,405 | 2,801/6,689 (41.87%) |

At prepared seed 1,400,000, the 90.36-rated Flex card hoody (2023) took MVP with 215 ledger units while the team’s highest-rated card was 93.31. At seed 1,500,015, 94.81-rated Duelist kamo (2026) won MVP with 221 units on a roster with a 97.75-rated card.

Credited round shares across the 60,000 played paths per pool show contribution from every slot.

| Pool | Duelist | Initiator | Controller | Sentinel | Flex |
| --- | ---: | ---: | ---: | ---: | ---: |
| Prepared | 1,593,907/8,073,613 (19.74%) | 1,568,292/8,073,613 (19.42%) | 1,633,381/8,073,613 (20.23%) | 1,619,718/8,073,613 (20.06%) | 1,658,315/8,073,613 (20.54%) |
| Synthetic | 1,243,627/8,032,755 (15.48%) | 2,022,323/8,032,755 (25.18%) | 1,584,072/8,032,755 (19.72%) | 1,463,919/8,032,755 (18.22%) | 1,718,814/8,032,755 (21.40%) |

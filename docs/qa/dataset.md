# Prepared dataset QA

`npm run --silent qa:data` exited 0 under Node.js 24.23.0. The command loads `data/champions.json` through the game’s runtime validator and prints release metadata, legal roster witnesses, and individual opponent validation results. Pass a different prepared file with `npm run --silent qa:data -- path/to/champions.json`.

| Field | Observed value |
| --- | --- |
| Schema and rating versions | `1`, `v3-decimal` |
| Data version | `2aed39626d19534e` |
| Normalized runtime fingerprint | `e341ddf36e85c4f2` |
| File SHA-256 | `7d64823db374e243858e15aee5bb34b31b02abdbf6581ceb92374945b7e14d76` |
| Historical cards and team versions | 484 cards, 96 team versions |
| Eligible cards and power range | 473 cards, 68.36–97.75 |
| Stable identities | 275 total, 124 appearing in multiple years |
| Nulls | 10 cards with null power, 10 with at least one null stat |

The runtime loader accepted the release’s card and team identifiers, membership references, power range and cent precision, draft eligibility, statistical nulls, role labels, and role-share precision. The candidate counts use the shipped slot-eligibility functions.

| Champions year | Cards | Team versions | Draft eligible | Flex qualified |
| --- | ---: | ---: | ---: | ---: |
| 2021 | 82 | 16 | 81 | 33 |
| 2022 | 81 | 16 | 81 | 42 |
| 2023 | 80 | 16 | 70 | 27 |
| 2024 | 80 | 16 | 80 | 33 |
| 2025 | 81 | 16 | 81 | 25 |
| 2026 | 80 | 16 | 80 | 29 |

| Slot | Candidate cards | Distinct stable identities |
| --- | ---: | ---: |
| Duelist | 122 | 82 |
| Initiator | 139 | 102 |
| Controller | 126 | 88 |
| Sentinel | 86 | 72 |
| Flex | 189 | 136 |

## Complete roster and opponent witnesses

All three witness rosters fill five distinct slots with five stable player identities. The high-power roster demonstrates an underlying power above 90.00 with 191,704 units of 1/2000. Its Duelist is kiNgg (2022, 97.75), Initiator Shao (2022, 94.31), Controller pANcada (2022, 96.05), Sentinel erde (2026, 95.37), and Flex Demon1 (2023, 95.78).

| User roster | User power | Flex-qualified cards | Seed | Group 1 | Group 2 | Group 3 | Quarterfinal | Semifinal | Final |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Low | 70.36 | 4 | 31001 | 78.23 | 79.10 | 78.17 | 82.86 | 84.43 | 88.63 |
| High | 95.85 | 4 | 31002 | 77.62 | 79.41 | 79.12 | 81.18 | 85.49 | 89.61 |
| Flex-heavy | 71.17 | 5 | 31003 | 78.36 | 78.55 | 78.26 | 81.63 | 86.32 | 88.09 |

Each of the 18 opponent rosters passed slot eligibility, distinct stable identities, user identity exclusion, signature novelty within its six-draw sequence, and exact underlying stage bounds. All were found within the randomized attempt budget. The largest attempt count was 163 for the high-power witness’s final opponent.

# Dataset, draft and opponent verification

Node.js v24.23.0 ran the following checks.

| Command | Result |
| --- | --- |
| `npm test -- tests/data.test.ts tests/draft.test.ts tests/opponent.test.ts` | Exit 0, 40 tests passed |
| `npx eslint src/engine/{data,draft,opponent,power,random}.ts tests/{data,draft,opponent}.test.ts tests/fixtures.ts` | Exit 0 |
| `npm run qa:data` | Exit 0, prepared validation and 18 witness matchups passed |

The prepared release `2aed39626d19534e` passed schema 1 and `v3-decimal` validation. Its runtime fingerprint is `e341ddf36e85c4f2`. The six editions contain 484 cards in 96 team versions, with 473 draft-eligible cards and 189 Flex-qualified cards. Historical stat nulls and missing card power remain null. The loader verified a legal roster above the final ceiling and three representative exclusions against all six possible series slots.

A separate Node spot check used seeds 1–1000 for each representative roster. Each seed drafted three group opponents, then one opponent in each knockout band. It found zero generation failures and zero fallback searches across 18,000 generated rosters. The ranges below are exact underlying adjusted power.

| Representative roster | User power | Flex-qualified cards | Group | Quarterfinal | Semifinal | Final | Highest attempts | Elapsed generation time |
| --- | ---: | ---: | --- | --- | --- | --- | ---: | ---: |
| High | 95.85 | 4 | 76.022–80 | 80–83.9985 | 84.002–86.996 | 88–89.996 | 744 | 233 ms |
| Low | 70.36 | 4 | 76.028–80 | 80–83.9985 | 84–86.998 | 88–89.994 | 611 | 147 ms |
| Flex-heavy | 82.01 | 5 | 76.006–80 | 80.012–83.9975 | 84.0025–87 | 88.002–89.996 | 387 | 147 ms |

The synthetic tests cover exact final endpoints, power rounding to 90.00 from above the ceiling, a 90.005 power rounding to 90.01, signed rounding, deterministic replay, no-op rerolls, cross-edition identity collisions, Flex thresholds, early rejection of partial opponent drafts, fallback, random-attempt caps and search-budget failures. The prepared-data witness results remained byte-for-byte identical after adding early rejection. A fresh `npm run --silent qa:balance` exited 0 in 28.74 seconds. Its 12 tournament cohorts and seven fixed BO5 cohorts matched the recorded balance JSON after excluding latency and elapsed time.

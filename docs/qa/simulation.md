# Simulation and save verification

The engine fixes both rosters for each series and draws ten temporary forms per map in user and opponent slot order. Each played round consumes exactly three draws. It stores every actor, assigned slot, round score, tier and point award. Late-stage highlights and tournament MVP are pure functions of the stored events.

Save restore validates each frozen opponent against the same slot rules, stable identities, exact underlying stage power and opponent signature used during play. It checks the saved form, probability, round chronology, scores and RNG progression, then applies the reducer's advancement to completed series. A regression test verifies that restoring a partially revealed match calls neither opponent drafting nor simulation.

| Check using Node v24.23.0 | Exit | Result |
| --- | ---: | --- |
| `npm test -- tests/simulation.test.ts tests/state.test.ts` | 0 | 62 tests passed across two files |
| `npm test` | 0 | 101 tests passed across five files |
| `npm run typecheck` | 0 | No TypeScript errors |
| `npm exec -- eslint src/engine/simulation.ts src/engine/save.ts src/engine/state.ts src/engine/types.ts tests/simulation.test.ts tests/state.test.ts` | 0 | No findings |

Simulation unit tests use labeled synthetic rosters. They cover cent-level form rounding, probability symmetry and monotonicity, equal-power map balance, overtime, event attribution, deterministic replay, highlights, lost-map impact credit, all MVP tie-breaks and malformed round data.

Reducer and save tests load the prepared `data/champions.json` and exercise every legal group path across 45 seeds. They also verify partial reveals, skip, terminal states, malformed opponent records, broken RNG chains and the loss-state award omission. A separate labeled synthetic pool verifies an impossible band preserves the active run and its RNG without recording a loss.

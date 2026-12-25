# Draft skeletons and autoplay — 2026-12-17

The 1.2-second draft reveal now renders skeleton team cards using the committed offers, actual roster row counts, player handles and roles for text sizing. The hidden skeleton content is excluded from the accessibility tree and cannot receive focus. Rerolls remain disabled during the delay. Revealed offers receive keyboard focus. Reduced motion bypasses the delay. Mobile skeletons follow the same stacked layout as the revealed cards.

Auto play is off for a new run. Roster review has adjacent **Start Champions** and **Auto play** buttons: the first starts manual play, while the second starts the tournament with autoplay enabled in the same committed action. No autoplay checkbox is shown during simulation. When enabled, each saved opponent preview waits 1.5 seconds before using the existing series preparation/commit path. Rounds, commentary, recap and terminal results use the existing playback. Navigation away unmounts the tournament and cancels its timers. The optional boolean preference is saved and validated; existing saves without it remain compatible. Terminal states and generation errors cannot automatically start another series.

Simulation constants, opponent generation, ratings, RNG consumption, map selection, commentary selection, MVP rules and share text were not changed. Existing unrelated working-tree changes were preserved. No deployment was performed.

## Checks actually run

Local environment: Node.js 26.13.1 and the installed lockfile dependencies. Node 24 was not available locally, so these results do not establish Node 24 verification.

| Command | Exit | Result |
| --- | --- | --- |
| `npm run lint` | 0 | Passed, including a final rerun after adding the browser checks. |
| `npm run typecheck` | 0 | Passed. |
| `npm run build` | 0 | Static production build passed; Vite emitted its bundle-size warning. |
| `npm run test:e2e -- --grep 'auto play\|reroll animation' --workers=2` | 0 | Initial focused run: 10 passed across desktop and 360px mobile. |
| `npm run test:e2e -- tests/e2e/game.spec.ts --workers=2` | 0 | Final game suite: 95 passed, 3 conditional skips, 57 seconds. Includes the additional normal-motion autoplay test. |
| `npm test` | 1 | 205 passed, 2 failed across 14 files. See existing portrait failures below. |
| `npx vitest run tests/state.test.ts tests/data.test.ts tests/draft.test.ts tests/simulation.test.ts` | 0 | 110 passed, including preference validation, old-save compatibility and outcome/RNG equivalence. |
| `npm run qa:data` | 0 | Prepared dataset validation passed: schema 1, rating `v3-decimal`, data version `bd31279af6048627`, fingerprint `653eb071b6c3f1b6`, 483 cards, 96 team versions, 275 stable identities. Checks exercised low/high/Flex-heavy rosters and required bands. |
| `git diff --check -- src/App.tsx src/styles.css src/engine/state.ts src/engine/types.ts src/engine/save.ts tests/e2e/game.spec.ts tests/state.test.ts README.md` | 0 | No whitespace errors in the touched paths. |

Browser tests ran against the production build and current prepared dataset. They cover skeleton row counts and dimensions, reveal timing, refresh and reroll persistence, reduced motion, keyboard control, autoplay default/reset, pause before a series, pause during playback, automatic starts after refresh, every semifinal/final round and commentary gating, champion/runner-up/group-elimination completion, exact share text and champion-only MVP. Frozen series, histories, RNG and MVP match manually progressed seeded references. Desktop/mobile skeleton screenshots were captured and visually inspected in `test-results/`.

The first sandboxed browser attempt failed to bind the local preview port (`EPERM`); the authorized rerun with local server/browser access passed. The three final browser skips are the mobile-only exclusion of a desktop viewport test and two environment-gated visual-evidence cases.

## Remaining test failures and limits

Two failures remain in the untouched `tests/portrait-presentation.test.ts` and its portrait framing inputs:

- Head clearance: line 82 expects a strictly smaller camera height but both values are `1.0033279201367842`.
- Complete cutout mapping: line 101 observes `2.0629172189728284` versus `2.0693638352821173`, outside the `0.005` tolerance.

Those portrait calculations and tests were not changed for this task. The full unit suite is therefore not green. A repository-wide whitespace check also reported existing CRLF/trailing-whitespace differences in the untouched `data/players.csv`; those were preserved.

Large-sample balance simulations were not rerun for this presentation/control change. This report establishes the checks above, not a new all-acceptance or balance certification.

## Review button follow-up — 2026-12-17

Replaced the review checkbox with an **Auto play** button beside **Start Champions**. Both remain adjacent at 360px. Normal start explicitly selects manual play even for an existing review save with autoplay enabled. Tournament controls and persistence retain their previous behavior.

Follow-up verification: `npm run lint` exited 0; `npm run build` (including TypeScript) exited 0; `npx vitest run tests/state.test.ts` exited 0 with 43 passed. `npm run test:e2e -- --grep 'auto play|Start Champions starts manual' --workers=2` passed 12 desktop/mobile checks, including adjacent button geometry, keyboard start, manual start, refresh, pausing, complete round playback and all terminal outcomes. The earlier full-suite results above remain the prior verification; the full suite was not repeated for the button follow-up.

## Simulation checkbox removal — 2026-12-17

Removed the tournament autoplay checkbox component and its unused styles. Review buttons still select the play mode, which persists across reload. Updated browser checks assert that the checkbox is absent in both modes and that autoplay continues between series and through results.

Verification after removal: `npm run lint` and `npm run build` (including TypeScript) exited 0. `npm run test:e2e -- --grep 'auto play|Start Champions starts manual' --workers=2` exited 0 with 12 desktop/mobile checks passed in 11.7 seconds. The touched-path whitespace check passed. No engine or simulation changes were made for this follow-up; full unit and browser suites were not repeated.

## Debug checkbox removal — 2026-12-17

Removed the global debug checkbox, its toolbar, toggle state and unused toolbar CSS. Diagnostic overlays retain their existing hidden default. Updated browser assertions for draft, review, previews, playback and results to verify that the debug checkbox is absent. The development portrait components and engine remain unchanged.

Verification: `npm run lint` and `npm run build` (including TypeScript) exited 0. `npm run test:e2e -- tests/e2e/game.spec.ts --workers=2` exited 0: 97 passed, 3 existing conditional skips, 56.2 seconds across desktop and 360px mobile. The touched-path whitespace check passed. No unit or balance rerun was needed for this UI removal; the earlier unit-suite limitations remain recorded above. No deployment was performed.

## Main-role draft default — 2026-12-17

Following the owner's update, selecting a card now defaults to the first canonical legal slot: primary role before Flex. This supersedes the older specification's empty default when both slots were legal; section 3.2 and D6 now reflect that instruction. Flex can still be chosen before confirming, and selecting another card resets the default appropriately. If only Flex is legal, it remains selected. Roster completion matching and reducer validation are unchanged.

Verification: `npm run lint` and `npm run build` (including TypeScript) exited 0. `npm run test:e2e -- --grep 'keyboard drafting|Flex-qualified players default|recovered .* cards' --workers=2` exited 0: 8 desktop/mobile checks passed in 15.1 seconds against the prepared dataset. They cover default primary-role locking, an explicit Flex override and refresh, resetting the choice on player changes, Flex-only fallback after the main slot is filled, full keyboard drafting and recovered cards. No full unit, browser or balance rerun was performed for this one-line presentation change.

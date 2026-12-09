# Compact broadcast dashboard — verified 2026-12-05

Implements the current `note.md`. The dashboard preserves the existing v1.4 draft-first probability model, player ratings, power calculation, opponent generation, progression, round ledger, RNG consumption and champion-only MVP. Earlier `note.md` references in balance/commentary reports describe earlier owner requests.

## Delivered

- Compact page heading and progression strip; desktop roster/simulation columns use 55%/45% of the match body.
- Opponent roster above the user's roster, with five cards per row. Cards show assigned slot, handle, existing historical team logo, year and two-decimal power. Match cards omit portraits, event ratings and duplicate roles. Both team powers and the exact opponent band remain visible without debug mode.
- Series scoreboard followed immediately by completed-map score cards. Current generic Map N has a neutral preview cell ready for a future image, live score, round/overtime indicator and progress bar. No map selection or randomization added.
- Compact completed-series record in a keyboard-focusable scroll area. The match screen has no expanding feed or history that increases page height.
- Fixed-height single-message commentary area. Groups/QF have no player commentary. SF/final select at most four/five existing non-routine events per map, ordered by impact then round and displayed chronologically. Rendering uses a concise tactical sentence from frozen user-perspective wording; it does not generate new facts or consume randomness.
- Normal rounds take 175 ms; selected rounds pause for 3500 ms before further playback. Skip Simulation bypasses remaining delays immediately. Explicit Advance remains visible, disabled during playback and enabled after every completed series, including terminal wins/losses. Reduced motion reveals the same result and waits for Advance.
- Desktop fits without page scrolling; smaller screens stack and use a fixed bottom action bar with safe-area padding. Mobile handles wrap rather than truncate.

## Commands and observed results

Commands used cached **Node 24.23.0**, with `/Users/duongha/.npm/_npx/387698761821791d/node_modules/node/bin` prepended to `PATH`. Browser tests used installed Google Chrome via `PLAYWRIGHT_CHANNEL=chrome`. Local preview/browser execution needed approved sandbox escalation because localhost:4173 was blocked with EPERM. No packages were installed.

| Command | Exit | Evidence |
| --- | --- | --- |
| `npm test` | 0 | 143 tests across seven files passed, including synthetic engine fixtures and prepared-pool state/save tests |
| `npm run lint` | 0 | ESLint passed |
| `npm run typecheck` | 0 | Strict TypeScript passed |
| `npm run build` | 0 | Static Vite production output; no backend |
| `npm run qa:data` | 0 | Prepared dataset validated: 484 cards, 96 team versions, 473 eligible cards, schema 1, rating `v3-decimal`, release `2aed39626d19534e`, fingerprint `e341ddf36e85c4f2` |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` | 0 | Final production build and 37 browser scenarios passed; one desktop-only viewport test intentionally skipped in the mobile project |
| `git diff --check` | 0 | No whitespace errors |

Browser assertions cover 1440×900 fit, 1280×720 and 1366×768 laptop fit, 360×800 mobile flow, sticky Advance visibility, full mobile names, keyboard activation, complete timed playback, highlight holds/order/gating, map-score persistence, previous-series record, refresh, Skip, reduced motion, confirmed restart, malformed data, champion-only MVP and exact seeded champion/runner-up shares. Full playback checks every displayed score and retains the exact frozen series and RNG state.

The first new unit run reproduced uncapped commentary and the missing delay helper (three failures), then passed after implementation. Independent review prompted two additional browser regressions: short desktop overflow and truncated mobile handles. Both failed before scoped CSS fixes and passed afterward, followed by the green complete suites above. Review found no other blocking correctness issues.

Screenshots were inspected at desktop and mobile sizes: [desktop](broadcast-desktop.png), [mobile](broadcast-mobile.png). Earlier QA screenshots are preserved.

## Scope and limits

Prepared-data validation and integrated production-browser checks passed; this is not fixture-only verification. Existing tests verify that changing commentary frequency preserves all outcomes, RNG state and tournament MVP. Large balance cohorts were **not rerun** for this presentation change; [earlier v1.4 measurements](balance.md) remain historical evidence. No claim is made that older spec criteria superseded by prior owner changes were restored. No deployment was performed.

# Draft cards, results and UI cleanup verification

Implemented the current `note.md` on 2026-12-06, preserving the existing v1.5 outcome-first game engine and unrelated working changes. This task changed `src/App.tsx`, `src/styles.css`, browser coverage and documentation only. It added no dependencies and performed no deployment.

## Delivered

- Centered, wrapping player-picker cards: 200 × 340 px above 760 px, 128 × 300 px at 760 px and below. Fixed internal rows reserve space for Flex and debug fields; long handles truncate visually while retaining full text and a title.
- Results ordered as outcome, original five-player roster, chronological tournament journey, Share Result / Play Again. The champion MVP receives a gold outline, subtle gold background and crown/MVP badge in the original assigned slot, with identical card dimensions. Losses have no award.
- Every completed series shows its score, win/loss, stage and separately numbered group match, plus the exact five opponent cards from `run.history`: assigned slot, handle, historical logo and year. Map scores and recorded commentary remain available in expandable recaps. No future opponents are generated.
- Power, event ratings, team strength, opponent bands and calculated probability stay behind the existing debug toggle. Removed redundant gameplay instructions, decorative captions and empty visible sections; retained detailed help, errors and essential controls.
- Empty commentary, series-status and clipboard-status live regions remain mounted and visually hidden until content arrives, preserving announcement behavior without placeholder copy.

## Verification

Commands used Node **24.23.0** from the existing cached executable at `/Users/duongha/.npm/_npx/387698761821791d/node_modules/node/bin`. Its directory was prepended to `PATH`. Browser runs used `PLAYWRIGHT_CHANNEL=chrome`; localhost/Chrome execution required sandbox escalation.

| Command | Exit | Observed result |
| --- | --- | --- |
| `npm run lint` | 0 | ESLint passed |
| `npm run typecheck` | 0 | Strict TypeScript passed |
| `npm test` | 0 | 152 unit/engine tests across eight files |
| `npm run build` | 0 | Production static build; 33 modules transformed |
| `npm run qa:data` | 0 | Prepared-data validation passed; details below |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e -- --workers=2` | 0 | 55 passed, one intentional mobile skip of the desktop-only laptop layout test; 39.0 seconds |
| `git diff --check` | 0 | No whitespace errors |

The new layout regressions were run before implementation: four desktop failures exposed changing picker height and missing result sections. The first completed browser pass after label updates was 53 passed / one skip. Independent read-only review then identified announcement regions being mounted with their first message; a dedicated browser regression failed before the accessibility fix. The final 55-pass run includes that fix and persistent clipboard-feedback coverage.

Browser coverage uses the prepared dataset and deterministic seeds. It checks one through five eligible cards, centered rows and internal positions, a synthetic long handle used only for DOM layout stress, Flex/slot selection, debug toggles, viewport overflow, keyboard drafting, rerolls, reload, skip, continuous commentary, reduced motion, exact champion/runner-up share text, restart and data errors. Result seeds 10/12 cover champion/runner-up, 32 covers a three-match group qualification followed by quarterfinal elimination, and 89 covers group elimination. Every shown opponent is compared slot by slot with the persisted series; saved run state is checked unchanged after debug toggles and reload.

Independent review found no Critical/Important issue. Its announcement-region finding was fixed and verified. Browser checks verify persistent accessible DOM regions, not speech output from a screen reader.

## Prepared dataset

- `data/champions.json`: schema 1, rating version `v3-decimal`, data version `2aed39626d19534e`, fingerprint `e341ddf36e85c4f2`.
- SHA-256: `7d64823db374e243858e15aee5bb34b31b02abdbf6581ceb92374945b7e14d76`.
- 484 cards, 96 team versions, 473 eligible cards, six editions (2021–2026), 275 distinct stable player IDs.
- Representative low, high and Flex-heavy roster exclusions all support required opponent bands; legal stronger-than-90 witness remains **95.85**.

This UI-only task did not rerun large balance simulations or adjust gameplay. The existing [outcome-first balance evidence](outcome-first.md) and [simulation UX measurements](simulation-ux.md) remain historical evidence for the unchanged engine.

Result captures: [desktop](draft-results-desktop.png), [360px mobile](draft-results-mobile.png). Both include the exercised clipboard fallback.

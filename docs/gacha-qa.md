# Gacha implementation and QA — 2026-12-31

The requested new feature is implemented and tested with both explicitly synthetic fixtures and the prepared game dataset. This request supersedes the older presentation-only limits for the exchange page, its collection integration and its tests. Existing tournament engine, settings, audio, achievements, archive storage and prepared cards were not edited. Nothing was deployed.

## Behavior

- Exchange exactly ten duplicate copies of one tier (Discover, Champions or MVP) for one same-tier card.
- Choose quantities manually or Auto-pick. Both preserve at least one copy per card and tier.
- All 483 eligible historical card editions have equal reward probability. Owned/submitted cards may be rolled again; no rating bias, pity or guarantees.
- Save spent quantities and reward together before revealing the card. Refresh/navigation retain the latest reward and updated inventory.
- Revalidate current ownership and the saved ledger before spending. A storage failure leaves copies untouched; repeated clicks cannot commit the same displayed exchange twice.
- Hall of Fame includes rewards and debits. Tournament history, statistics, champion MVP outcomes and achievements retain their original meaning.

See [Gacha exchange](gacha.md) for persistence and history-deletion behavior. History export/import does not include the separate Gacha ledger.

## Final checks

Final verification used cached Node.js **24.23.0**, selected by prepending its `bin` directory to `PATH`. Earlier exploratory runs used the shell's Node 26.13.1. npm dependencies and lockfile did not change.

| Command | Exit | Observed result |
|---|---:|---|
| `npm run typecheck` | 0 | Strict TypeScript passed, including new tests. |
| `npm run lint` | 0 | ESLint passed. |
| `npm test` | 1 | 269 tests passed across 20 files; the existing portrait suite failed to load because `portrait-reports/2022/portraits.json` is missing. No failing test assertions. |
| `npm test -- tests/gacha.test.ts tests/progression.test.ts` | 0 | 48 tests passed: 22 new Gacha tests and 26 existing progression tests. Reconfirmed under Node 24 after the full-suite run. |
| `npm run test:e2e -- tests/e2e/gacha.spec.ts tests/e2e/pre-release.spec.ts --grep 'auto-pick exchanges\|manual selection\|empty collection\|failed save\|history backfills'` | 0 | 14 Chromium browser checks passed: 12 new Gacha checks plus 2 existing collection/history regressions, across desktop and mobile. Final run: 10.6 seconds. |
| `npm run qa:data` | 0 | Prepared schema 1, `v3-decimal`, version `bd31279af6048627`, fingerprint `653eb071b6c3f1b6`; 483 eligible cards, 96 teams, six editions. The existing feasibility/witness validation passed. |
| `npm run build` | 0 | Production static build passed. Vite emitted its chunk-size advisory. |
| `git diff --check` | 0 | No whitespace errors. |

Synthetic unit checks cover exclusive tier accounting, same-tier rewards, ten-copy limits, singleton protection, split-card Auto-pick, malformed inputs and saves, every reward-pool index, repeat rewards, modulo-tail rejection, unchanged historical statistics, history deletion/reimport, compressed archives, write failure, concurrent transactions and latest-history validation.

Browser checks use fixed seeds to generate actual completed tournaments with prepared cards, and deterministic test entropy for reward assertions. They cover all tiers, manual keyboard selection, Auto-pick, quantity limits, tier switching, persisted rewards, updated album editions, empty collections, invalid saved ledgers, storage failure and repeated clicks. Widths 360/768/1024/1440 passed overflow checks. Desktop and mobile screenshots were inspected; artifacts are under ignored `test-results/gacha-manual-selection-*/`.

## Broader-check limits

- The missing portrait report prevents a clean full unit run. Portrait report files/tests were not changed or fabricated.
- An additional run of `npm run test:e2e -- tests/e2e/pre-release.spec.ts --grep 'history backfills\|import merges'` exited 1: both collection/history checks passed, while the two legacy import/share checks timed out looking for **Download Image**. The unchanged current `Sharing.tsx` instead exposes **Copy image**; that mismatch also exists in `HEAD`. The Gacha change did not edit sharing or those tests.
- Firefox/WebKit, the full release browser matrix and large-sample balance simulations were not rerun. This feature does not change tournament generation, simulation constants, results or MVP scoring.
- No deployment was performed.

## Files changed

- `src/App.tsx`
- `src/features/Progression.tsx`
- `src/features/Gacha.tsx`
- `src/features/gacha.ts`
- `src/features/gacha.css`
- `src/features/useGacha.ts`
- `tests/gacha.test.ts`
- `tests/e2e/gacha.spec.ts`
- `docs/README.md`
- `docs/gacha.md`
- `docs/gacha-qa.md`

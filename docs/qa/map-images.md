# Map image integration — 2026-12-07

Implemented `note.md` using the existing local `public/maps/maps.json`. The mapping is imported once by `src/components/Maps.tsx` and shared by the banner and score-card components, which both accept a map ID. The fixed presentation sequence is Ascent, Bind, Haven, Split, Icebox. It consumes no randomness and does not change engine, save, commentary, MVP or progression logic.

The left preview uses the banner with cover cropping, a dark gradient and the map name. Current and completed right-side cards use thumbnails with dark overlays and retain their scores and status indicators. Existing dimensions and responsive layout are preserved. Missing mappings render a neutral background and generic map label; failed images are hidden over that same background. Changing maps creates a fresh image, so failure on one map does not hide the next map's artwork. No dependencies or external requests were added; no deployment was performed. Existing unrelated workspace changes were preserved.

## Verification

Commands used the existing Node 24 executable by prefixing `PATH=/Users/duongha/.npm/_npx/387698761821791d/node_modules/node/bin:$PATH`. Browser commands additionally used `PLAYWRIGHT_CHANNEL=chrome`; localhost and Chrome required sandbox escalation.

| Command / check | Exit | Result |
| --- | --- | --- |
| `npm run lint` | 0 | ESLint passed |
| `npm run typecheck` | 0 | Strict TypeScript passed |
| `npm test` | 0 | 153 tests across nine files passed |
| `npm run build` | 0 | Static production build, 35 modules transformed |
| `npm run qa:data` | 0 | Prepared dataset passed validation |
| `npm run test:e2e -- --workers=2` | 0 | 65 passed, one intentional mobile skip of the desktop-only laptop layout test; 41.4 seconds |
| Local mapping/file check using Node `readFileSync` and `statSync` | 0 | All 13 map entries reference 26 nonempty local image files |
| `git diff --check` | 0 | No whitespace errors |

The two new browser regressions were first run against the old UI and failed on the generic `Map 1` placeholder. After implementation, they passed in both projects. Coverage checks banner and thumbnail loading, cover cropping, banner width matching the roster, no duplicate score in the banner, map changes during playback, persistent completed artwork/final scores/status, consistent completed-card heights, unchanged saves after reload, unchanged series and RNG after Skip, image-failure fallback, recovery on the next map and 360px viewport overflow. Desktop and mobile screenshots were inspected from the Playwright output. Existing integrated tests also passed for laptop heights, commentary, MVP visibility, reduced motion, keyboard controls and exact share text.

Independent read-only review found no issues in the scoped integration.

Prepared-data checks used schema 1, rating version `v3-decimal`, data version `2aed39626d19534e`, fingerprint `e341ddf36e85c4f2`: 484 cards, 96 teams, 473 eligible cards and 275 stable player IDs across 2021–2026. This task did not rerun large balance simulations because it changes only presentation. Test results describe the current workspace, which already included unrelated gameplay changes when this task began.

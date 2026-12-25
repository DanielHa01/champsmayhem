Player card redesign — implementation and visual evidence

All vertical cards now share a role/status header, full-width portrait viewport and two-row historical identity footer. Draft selection uses the large density; Your Team, review and champion results use standard; live opponents, live Your Team and expanded journey entries use compact. Historical team previews retain horizontal lists with a 76px portrait viewport and no repeated team/year. Five equally sized cards share each desktop roster row. Tablet uses three columns and phone uses two.

Implementation files (relative to the state at the start of this task):

| File | Responsibility |
| --- | --- |
| [Players.tsx](../../../src/components/Players.tsx) | Shared `PlayerCardHeader`, `PlayerCardContent`, `PlayerPortrait`, `PlayerCardFooter`; thin selection, slot, review, broadcast, journey and list wrappers. Central historical asset resolution, missing-image recovery, decorative watermark, Flex and MVP presentation. `PlayerPortrait` is memoized. |
| [Players.css](../../../src/components/Players.css) | Three-row geometry, density variables, responsive grids, common bottom crop, watermark layers and interaction states. Review's adjacent controls move below the five-card roster. |
| [portrait-presentation.ts](../../../src/components/portrait-presentation.ts) | Pure subject-aware camera calculation; normalized per-card override interface; explicit treatments for a few visually inspected dark logos. |
| [portrait-framing.json](../../../src/components/portrait-framing.json) | Generated measurements for all 81 available processed photographs, keyed by exact historical card ID. Separate from gameplay data. |
| [player-card-placeholder.svg](../../../public/portraits/player-card-placeholder.svg) | New neutral head-and-shoulders silhouette with comparable face scale and a body reaching the stage boundary. The prior placeholder and all original photographs remain untouched. |
| [presentation_metadata.py](../../../scripts/portraits/presentation_metadata.py) | Offline, read-only measurement utility. |
| [portrait-presentation.test.ts](../../../tests/portrait-presentation.test.ts) | Camera bounds, face/eye consistency, aspect ratio, head clearance, short torso, overrides and photograph integrity. |
| [test_presentation_metadata.py](../../../tests/portraits/test_presentation_metadata.py) | Synthetic-fixture checks of alpha bounds, hash verification, fallback reporting, empty cutouts and unchanged image bytes. |
| [game.spec.ts](../../../tests/e2e/game.spec.ts) | Updated UI assertions, geometry/layer checks, stable live image nodes, failed-image/logo recovery and multi-viewport before/after capture. |

The existing App bindings, stylesheet import and original role icons were reused. The pre-existing uncommitted changes in App.tsx, main.tsx, styles.css and portrait preparation files were preserved. No engine, save, statistics, outcomes, commentary generation or playback timing changed. No dependency or UI framework was added. Powers and ratings remain debug-only. Opponent headings remain “Opponent”.

Portrait normalization

The original issue is reproduced in `portrait-before/`: full-canvas contain/bottom alignment leaves portraits at different visible scales and leaves transparent gaps below some bodies. The new viewport disregards transparent canvas padding when framing the subject.

The offline utility reads alpha bounds from each existing WebP and reuses the portrait pipeline's face size, eye center and head-top measurements only when the recorded SHA256 matches the actual file. All 81 available portraits used verified pipeline measurements. For future files without matching diagnostics it can use the already cached local YuNet detector. Missing/ambiguous detection records an explicit `alpha-fallback` measurement and warning. No model, detector or image-processing library enters the browser bundle, and no photograph is rewritten.

The pure camera function targets face height at 42% of stage height (40% for flagged soft sources), eyes at 36%, horizontal eye center at 50%, and at least approximately 4–5.5% head clearance. Tall hair/headsets take priority over exact face scale. Slight enlargement of at most 8% can bridge a short source edge when head clearance allows it. More limited content uses a six-percent-stage bottom fade rather than inventing body pixels. Uniform scaling preserves facial proportions; excess torso, crossed arms and equipment are clipped by the stage. CSS container-height units reuse the same camera in all densities without ResizeObservers or round-by-round measurements.

No exceptional per-player overrides were necessary. `portraitPresentation` is deliberately empty; optional scale and normalized offsets are applied after the automatic camera calculation and anchored around the eyes. Explicit alternative portrait paths never inherit measurements belonging to another image. Missing/failed photographs use the same opaque silhouette, retaining the real team's watermark behind it. Empty slots show an OPEN label and restrained plus sign, with no silhouette, team or invented player metadata.

Historical team watermarks

The existing historical `team_version_id` → local asset mapping supplies the watermark. It sits behind the player (`z-index:0` versus `1`), toward the upper-right at 64% width / 82% height / 23% opacity. Its proportions and original colors are preserved. Only inspected dark assets receive an explicit treatment: monochrome Envy/Secret/Vikings and early ZETA/Paper Rex use restrained inversion; early OpTic and G2 use brightness adjustment. Failed or missing logos are omitted. Watermarks have empty alt text, `aria-hidden` and disabled pointer events; historical team identity is readable in the footer. There are no footer logos. List rows omit watermarks to retain clarity at small sizes.

Before-and-after screenshots

Open [the comparison viewer](comparison.html) to switch between all ten scenarios and all five viewports. The viewer uses only local screenshot files. Each pair below is 1440×900; complete full-page captures also exist at 1920×1080, 1280×720, 768×1024 and 360×800.

| Screen / scenario | Before | After |
| --- | --- | --- |
| Historical team overview | [Before](portrait-before/team-overview-1440.png) | [After](portrait-after/team-overview-1440.png) |
| Gambit Esports 2021 selection: Redgar, sheydos, d3ffo, nAts, Chronicle | [Before](portrait-before/draft-selection-1440.png) | [After](portrait-after/draft-selection-1440.png) |
| Partially drafted Your Team | [Before](portrait-before/partial-roster-1440.png) | [After](portrait-after/partial-roster-1440.png) |
| Completed Your Team / review | [Before](portrait-before/review-mixed-1440.png) | [After](portrait-after/review-mixed-1440.png) |
| Live semifinal | [Before](portrait-before/live-semifinal-1440.png) | [After](portrait-after/live-semifinal-1440.png) |
| Live BO5 Grand Final | [Before](portrait-before/live-final-1440.png) | [After](portrait-after/live-final-1440.png) |
| Expanded tournament journey | [Before](portrait-before/journey-1440.png) | [After](portrait-after/journey-1440.png) |
| Champion result / MVP | [Before](portrait-before/champion-1440.png) | [After](portrait-after/champion-1440.png) |
| Five missing portraits | [Before](portrait-before/review-placeholders-1440.png) | [After](portrait-after/review-placeholders-1440.png) |
| leaf / crashies / nAts + two missing portraits | [Before](portrait-before/representative-roster-1440.png) | [After](portrait-after/representative-roster-1440.png) |

The representative roster is a labeled presentation fixture composed of real historical cards in legal assigned slots: leaf (Duelist), crashies (Initiator), nAts (Controller), ZmjjKK (Sentinel) and Haodong (Flex). nAts's actual 2021 primary role in the prepared dataset is Controller. No player role or statistic was altered to construct this comparison. Its save passes the existing save validator. Other captures use deterministic real seeded drafts and simulated tournaments. The clock is paused only inside browser tests. Existing `before/` and `after/` directories are evidence from the preceding implementation; `portrait-before/` and `portrait-after/` are this task's comparisons.

Responsive and interaction verification

The visual capture checks for page-level horizontal overflow at all five viewport sizes. In final screenshots it additionally verifies adjoining header/stage/footer boundaries, full-width stage, equal desktop roster dimensions, normalized face/eye measurements and decorative watermark layer order. The compact laptop stage drops from 100px to 78px before text sizes decrease. The existing broadcast-fit test checks both rosters, map, scores and commentary above the controls at 1280×720, 1366×768 and 1440×900. At narrow widths the page scrolls vertically; the existing fixed Skip control remains usable.

Keyboard selection, focus, selected dimensions, role/Flex locking, unavailable rows, empty slots, rerolls, restart, refresh, skip, commentary gating, exact share text and champion-only MVP retain browser coverage. The new live-image test checks that all ten portrait DOM nodes survive score updates and missing logos disappear cleanly. Placeholder and failed-image tests preserve card dimensions. Screenshot capture explicitly loads offscreen browsing images so lazy loading cannot leave incomplete visual evidence.

Reproduce (Node.js 24 LTS and the existing Python environment):

```sh
.venv/bin/python scripts/portraits/presentation_metadata.py
npm run lint
npm run typecheck
npm test
.venv/bin/python -m unittest discover -s tests/portraits -v
npm run build
CARD_VISUAL_PHASE=portrait-after npm run test:e2e
```

Regenerate presentation metadata after adding/replacing portraits. The normal local asset resolver will discover newly added historical paths at the next build; unmatched portraits still receive a fallback camera without component edits. The utility does not require a network request. The game remains static Vite output with local assets only.

Final verification (2026-12-13; Node.js 24.23.0, existing Chromium; every command below exited 0):

| Command / check | Result |
| --- | --- |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed |
| `npm test` | 11 files, 190 tests passed, including seven camera/integrity tests |
| `.venv/bin/python -m unittest discover -s tests/portraits -v` | 41 tests passed, including three new measurement tests; processing integration cases use temporary synthetic images |
| `npm run build` | Passed; static Vite `dist`; 39 modules transformed |
| `CARD_VISUAL_PHASE=portrait-before npm run test:e2e -- --project=desktop -g 'player card visual evidence'` | One baseline capture test passed; 50 screenshots |
| `CARD_VISUAL_PHASE=portrait-after npm run test:e2e` | 82 passed, 2 expected skips, 56.5 seconds; 50 final screenshots with geometry checks |
| Regenerate metadata to `/tmp` and compare with the committed presentation JSON | Exact byte-for-byte match; 81 pipeline entries, zero detector/fallback entries |
| Existing photograph integrity | All 81 WebPs match the pipeline-recorded SHA256 values |
| Screenshot integrity | All 100 new PNGs decode correctly; ten scenarios at each of five viewport sizes, before and after |
| `git diff --check` | Passed |
| Diff of engine, prepared dataset and dependency manifests | Empty |

The two expected browser skips are desktop-only laptop coverage and the one-time multi-viewport capture in the mobile project. That capture runs in the desktop project and explicitly visits all five target viewport sizes. The mobile project independently runs the interaction, save/replay and portrait tests.

Visual review opened the actual source cutouts for all 81 available players, the logo survey, complete Gambit selection, representative three-photo/two-placeholder roster, historical overview, partial/complete rosters, live semifinal/final, champion/MVP, missing-only roster and expanded journey. Final narrow screenshots for every affected context were also opened, with tablet and large-screen/laptop samples checked separately. Faces in the representative roster align around the same eye level and size; Gambit poses retain headroom; all viewport/footer boundaries line up. The phone uses readable two-column cards and vertical scrolling without page-level horizontal overflow. The laptop broadcast retains both rosters and controls within its viewport.

Earlier iteration checks exposed legacy mobile grid-row placement, centered review-header alignment, outdated footer-logo assertions, the Node JSON import attribute and screenshot-harness timing/loading assumptions. These were corrected before the passing final run. Full-page captures of the live phone screen show the existing fixed Skip bar at the viewport boundary; that bar remains fixed while the user scrolls.

Remaining source limitations: portraits are currently available only for 2021; later cards use silhouettes. Redgar, d3ffo and Chronicle include soft/upscaled source pixels. nAts retains equipment already present in the source, and sheydos retains his raised-hand pose. These details are not reconstructed or retouched. No deployment performed; balance simulations were not rerun for this UI-only change.

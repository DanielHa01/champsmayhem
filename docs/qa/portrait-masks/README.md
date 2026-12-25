# Non-destructive portrait/mask verification

Implementation: 2026-12-16. Existing public portraits were retained; no full year/all batch, asset acceptance or deployment was performed.

The processor keeps BiRefNet Portrait, alpha preservation, cleanup and the previous face camera. Crop-specific inference remains the reference for existing crop exceptions. Full-source inference extends retained pixels outside that crop; only zero-alpha padding is trimmed. The original virtual camera maps the complete export into the existing card viewport. Original player/object relationships are retained, and additional object bounds never determine face scale.

The existing local editor now exposes Automatic, Include Objects and Manual Mask, with original-pixel restore/erase, polygons/lasso, category-independent box GrabCut, brush controls, zoom/pan, undo/redo/reset, original/green-red-overlay/cutout views, staged comparison and explicit replacement. Source-hash-bound immutable correction documents are shared by editor and batch processing. Existing manual PNGs remain an editing baseline unless explicitly reset; undo restores that baseline. Automatic masks, legacy baselines, correction documents, exports and card alignment stay separate.

## Real-photo evidence

Run `.venv/bin/python scripts/portraits/qa_nondestructive.py`. Exit status: **0**. Results: [evidence.json](evidence.json), [original / automatic / corrected contact sheet](representative-cutouts.jpg). Full cutouts, masks and candidate manifests are under `.cache/portrait-qa/non-destructive/`.

| Scenario | Historical card | Checks |
| --- | --- | --- |
| Long-body source extending beyond the card | Chronicle 2021 (`champions-2021:682:458`) | All available body pixels retained; automatic reference unchanged |
| Existing studio portrait | SicK 2021 (`champions-2021:2:45`) | 441 × 683 complete export; previous face camera retained |
| Large held trophy | pANcada 2022 (`champions-2022:6961:683`) | Box-selected pixels merged without changing face camera |
| Player behind monitor | Victor 2021 (`champions-2021:427:261`) | Box plus edge polygons preserve monitor/source overlap; no hidden torso reconstruction |
| Incomplete monitor mask edges | SUYGETSU 2022 (`champions-2022:628:2858`) | Box, deliberately erased QA stripe, original-pixel restore and boundary polygons; 1600 × 1102 export |
| Complex trophy outline | Boaster 2023 (`champions-2023:2593:438`) | Selective object restoration, same camera and deterministic replay |

For each example, forced individual regeneration produced the same output hash and object restoration left the automatic reference camera exactly equal. The script verified **242 public WebP hashes** and **6 source hashes** unchanged, plus unchanged production processing settings. All object selections are staged QA examples for owner review, not approved portrait replacements. The long-body photograph itself ends at the legs; nothing extends beyond the authentic source. A synthetic 1000px body fixture additionally checks out-of-card pixels and faint alpha retention.

Visual inspection: full cutouts keep available limbs and objects. GrabCut can retain nearby background or miss blurred boundaries; the Victor and SUYGETSU examples demonstrate manual correction after the box pass. Soft/ambiguous monitor boundaries and low-resolution trophy detail still need individual visual review. No claim of perfect segmentation or automated category recognition is made.

## Automated checks

All commands below completed with exit status **0**. JavaScript final checks used the available cached **Node v24.23.0** runtime; the shell's default Node is v26.13.1. Python used the existing `.venv` and installed local models. No dependency/model was added.

| Command | Result |
| --- | --- |
| `npm test` | 206 tests passed in 14 files |
| `.venv/bin/python -m unittest discover -s tests/portraits -v` | 63 tests passed |
| `npm run test:portraits` | Full desktop/mobile editor suite: 26 passed |
| `npm run test:portraits -- tests/editor/masking.spec.ts` | Final mask regressions on desktop/mobile, including one-pixel keyboard painting and legacy PNG preservation/reset/undo: 6 passed |
| `npm run test:e2e` | Production game: 89 passed, 3 existing conditional skips |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed |
| `npm run build` | Passed; static `dist` |
| `git diff --check` | Passed |

The production skips are the desktop-layout check on mobile and the opt-in visual-evidence capture on both projects. Browser tests also verify the editor/write API is absent from production. The editor suite exercises real draft/standard/compact/list cards, source refresh, saving/undo, mobile width, keyboard controls and staged processing. Mask tests check actual canvas pixels against the original source, undo/redo/reset/discard, saved source identity, raw/public hashes, legacy PNG preservation, and candidate comparison without acceptance.

Python fixtures cover full-source masks, cropping without lost export pixels, the exact old crop-reference segmentation input, fractional alpha, brush opacity/hardness/interpolation, object-mask merging in original coordinates, source/identity/control rejection, force/replay, and a saved correction passed through the manual batch command. TypeScript tests verify full-cutout mapping through the old camera and unchanged scale per source pixel for larger object extents. Existing presentation overrides remain compatible, including legacy anchors.

Initial red regression runs correctly failed on fixed-canvas cropping, absent corrections and stale-source acceptance. An initial browser run used an exact implicit-label selector that included dropdown option text; it was corrected to the combobox accessible role and rerun successfully. An intermediate mobile run was interrupted by editing a module during the run; the unchanged full suite was rerun and passed all 26 checks. A final 1px keyboard-brush regression exposed a cursor between pixels, which was corrected to source pixel centers; all six mask regressions then passed. Fixed-size assertions in older tests were updated to the new complete-cutout/reference-camera contract. OpenCV emits a detector-backend warning and Playwright emits the environment's color-variable warning; neither caused failures.

## Scope remaining with the owner

Review and refine individual edges, accept the desired staged candidates, then run individual/year/all batch commands when ready. Older public portraits remain their previous fixed-canvas assets until explicitly reprocessed. Preserve `overrides.json` and its referenced immutable correction documents when moving or versioning the project. Changed-source masks require explicit review/reset; forced processing never silently applies an incompatible mask.

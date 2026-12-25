# Local portrait correction workflow

Use Node.js 24 and the existing Python portrait environment:

```sh
npm ci
npm run portraits:edit
```

Open **http://127.0.0.1:4174/__portrait-editor**. `?card=champions-2022:624:7378` opens a historical card; `?year=2021` selects an edition. The same editor supports 2021–2026. It and its file-writing API exist only in the explicit `portrait-editor` Vite development mode. Production remains a static game with no editor route or processing API.

The editor uses `.venv/bin/python`; set `PORTRAIT_PYTHON` for another prepared interpreter. See [pipeline setup and batch commands](../README.md#manual-portrait-processing). No new dependencies or models are required: box segmentation uses the existing OpenCV package. Missing local models produce a visible error; nothing downloads automatically.

## Review and non-destructive framing

1. Filter by edition, historical team, handle, review status or overrides. Previous/Next follows the filtered list. Selecting a player/year never replaces an asset.
2. Inspect the complete original photo, current transparent cutout and actual game card. All processed pixels remain available in new exports, including body/object pixels outside the card. Only fully transparent padding is trimmed; resolution and proportions remain unchanged.
3. Switch the actual card among Draft, Standard, Compact and Historical list. These use the application's existing components, dimensions, watermark, header and footer. Their overflow clips the cutout rather than destroying pixels.
4. The original automatic head/shoulder camera is recorded as a virtual reference in framing metadata. Selected objects do not determine face size or alignment. Adjust uniform scale, offsets, face anchor and fade with sliders, or drag inside the real card. **Save alignment** writes only presentation settings. **Reset to automatic framing**, **Reset to saved** and **Undo adjustment** retain their existing purposes.

Existing public WebPs stay unchanged until explicitly replaced or processed by your batch command. Old 512 × 640 portraits still work with their existing metadata. New processing removes the fixed-size export constraint, while retaining the old virtual framing.

## Processing modes and masks

**Automatic (default)** uses the existing BiRefNet Portrait/meaningful-alpha pipeline and cleanup. Most portraits need only alignment. Existing source-crop exceptions keep their old cropped inference and camera; full-source inference extends foreground outside the crop. Crop settings no longer remove retained export pixels.

**Include Objects** and **Manual Mask** reveal the dedicated mask editor below the presentation/processing/review controls:

1. Click **Load original mask**. This prepares original-coordinate masks in a separate staging workspace and leaves the current asset/candidate intact. Existing source-bound corrections reload with the card. It can take a few seconds the first time.
2. Choose **Mask view**: Original photograph, Mask overlay, or Transparent cutout. Green indicates retained pixels and red removed pixels. The overlay blends these colors over the original image.
3. Use **Segment object in box** for any object category: drag a tight rectangle around the monitor, trophy, chair, flag, desk or other object. Segmentation occurs when you apply the mask; pending boxes are outlined. It retains estimated foreground within that box, then merges it into the player mask. It does not retain the entire background. Tight boxes and manual edge refinement improve difficult results.
4. **Restore brush** recovers actual RGB pixels from the original photograph; **Erase brush** removes pixels. Set brush diameter in original pixels, hardness and opacity. Feathering and opacity apply once per stroke, with interpolation between pointer samples.
5. Use **Restore polygon / lasso** or **Erase polygon / lasso** for irregular areas. Click vertices or drag a lasso, then **Finish polygon**. This is direct mask editing rather than automatic object inference.
6. Zoom up to 12× and pan with the Pan tool or scrollbars. Coordinates stay tied to the full oriented photograph. Keyboard users can focus the canvas, move the cursor with arrows (Shift for 10 pixels), paint/add vertices with Space, finish with Enter and cancel with Escape.
7. **Undo mask** / **Redo mask** include strokes, selections and resets. **Reset to original automatic mask** removes manual corrections and switches an existing manual PNG back to the automatic baseline. **Discard mask edits** reloads the current processing settings without saving changes.
8. Click **Apply mask and preview candidate**. This stages an immutable correction document, resolves object boxes and generates a complete transparent cutout. Further edits invalidate that candidate until applied again. Save controls are disabled while mask changes remain unapplied.
9. Compare the updated cutout beside the existing portrait and toggle it in the actual card. Refine complex edges as needed; then **Replace asset with candidate** explicitly replaces the WebP and saves matching processing/framing metadata with a dated backup. Candidate/source/output hashes protect against stale replacement. **Restore previous asset** restores the last backup and its associated records.
10. **Save processing settings** retains the correction reference for future batches without replacing the current WebP. **Save corrections** retains processing, presentation and review together. Review and save the resulting card after replacement.

The two manual modes share the same mask tools. Neither changes the default automatic player model. All selections preserve source relationships and overlap: hidden limbs/jersey pixels remain hidden. No generative fill or reconstructed pixels are used. GrabCut can require manual refinement for similarly colored backgrounds, hair, fingers and blurred/partial monitor edges.

## Persistence and source changes

Files are separate and keyed/referenced by complete historical card IDs:

| Data | Location |
| --- | --- |
| Original photos, never overwritten | `portrait-originals/<year>/<team>/` |
| Automatic model masks | `.cache/portrait-masks/` |
| Full-source automatic/current masks used for an export | Report directory's `masks/<card-ID>/` |
| Immutable original-coordinate corrections | `scripts/portraits/masks/corrections/<card-ID>/<content-hash>.json` |
| Legacy manually supplied source-size PNGs | `scripts/portraits/masks/` |
| Mode and correction references | `scripts/portraits/overrides.json` |
| Final transparent WebPs | `public/portraits/<year>/<team-ID>/<player-ID>.webp` |
| Separate card alignment overrides | `src/components/portrait-presentation.json` |
| Automatic measurements/reference camera | `src/components/portrait-framing.json` |
| Review and dated replacement backups | `portrait-reports/quality-review.json`, `portrait-reports/correction-backups/` |

Correction documents bind schema version, historical card ID, source SHA256, EXIF-oriented source size and normalized full-source operations. They do not depend on card size, zoom or presentation alignment. Retain immutable correction documents with `overrides.json`; undo and asset backups may reference older documents.

Batch processing, including `--force` and `--refresh-masks`, reapplies saved corrections and never writes presentation overrides. Automatic remains the default for cards without individual overrides. Per-card reprocessing uses exactly the same mask rasterizer and processor as batches.

When replacing a source photo, keep its matching filename stem or set `source` explicitly, then click **Refresh source**. Extension changes are rediscovered; ambiguous filenames require an explicit choice. Same-name replacements invalidate automatic mask caches. Incompatible saved masks are flagged/blocked even when dimensions match. **Reset incompatible mask for new photograph** explicitly discards old corrections for the new source; then regenerate and review. Legacy PNGs with prior provenance/source binding are also checked. Originals are never edited.

## Existing review and advanced controls

Review statuses/issues/notes, **Undo last save**, actual-card contact sheets and quality reports remain available. Replacing a WebP invalidates its prior acceptance instead of promoting a review to Fixed. Missing source/model and segmentation errors stay visible.

Advanced processing JSON supports existing `crop`, `subject_point`, `face_box`, `model`, `mask`, `exclude_polygons`, `scale`, `offset_x/y`, `resegment`, `alpha_floor`, `source` and notes. New fields are `mode`, `mask_corrections` and `mask_source_sha256`. Crop uses full-source fractions; face boxes/subject points/legacy exclusions use crop-relative fractions. New correction operations always use full-source coordinates. The old `disable_auto_crop` fitting flag is obsolete; retaining more foreground never reduces face size. Source/mask paths, model names, controls and historical IDs are validated. Writes require a same-origin local token and loopback host; stale revisions are rejected.

```sh
npm run portraits:capture -- portrait-reports/correction-audit/after 2022
npm run portraits:report -- 2022
npm run test:portraits
npm run test:e2e
npm run lint
npm run typecheck
npm test
npm run build
.venv/bin/python -m unittest discover -s tests/portraits -v
.venv/bin/python scripts/portraits/qa_nondestructive.py
```

The last command stages six representative real-photo cases without accepting them or running full batches. See [verification evidence and limitations](qa/portrait-masks/README.md). Earlier [restoration evidence](../portrait-reports/restoration/README.md) documents the previous fixed-canvas pipeline and remains historical evidence, not the current export contract.

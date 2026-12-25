# Non-destructive portrait masks implementation plan

**Goal:** Retain complete authentic cutouts and extend the existing local editor with selective object preservation and original-photo mask corrections.

**Architecture:** Keep the existing portrait model, cleanup and face camera as the automatic reference. Export unscaled original-coordinate pixels, trimming only zero alpha. Store the previous camera as presentation metadata, independently of the combined mask. Store immutable, source-hash-bound correction documents by historical card ID. Share their rasterization between individual and batch processing. Use existing OpenCV GrabCut for optional box object segmentation, with polygons/brushes for boundaries and difficult objects.

**Tech stack:** Existing React/Vite/TypeScript and Python/Pillow/NumPy/OpenCV; no new dependency or model.

**Spec:** Owner's “Portrait Processing and Editor Improvements” request, 2026-12-16.

## Constraints and review focus

- Preserve existing card geometry, watermarks, footer, automatic model and alignment overrides; no bulk regeneration or deployment.
- Never edit originals or reconstruct obscured pixels. Source changes block incompatible masks even under force.
- Full-body, trophy, obstructing/damaged monitor, complex object and studio examples need coverage.
- Object bounds must never determine face scale. Crop settings select detection/framing rather than destroying export pixels.
- Persist auto masks, correction operations, WebP and alignment separately. Staged candidates require explicit replacement and retain backups.

## Tasks

- [x] Add failing Python/TypeScript regressions for complete export, face camera equivalence, corrections, source incompatibility and variable dimensions.
- [x] Implement full-source export, automatic reference camera metadata, original-coordinate mask rasterizer and box segmentation.
- [x] Extend local API with mask inspection/staging and immutable correction files; preserve save/backup and batch behavior.
- [x] Extend existing editor with modes, restore/erase/polygon/box tools, brush controls, zoom/pan, undo/redo/reset, three display views and staged comparison.
- [x] Run Python, unit, browser, lint, typecheck and build checks. Stage representative real-photo candidates without replacing public assets; record evidence and limits.
- [x] Update editor/pipeline documentation and complete status/evidence.

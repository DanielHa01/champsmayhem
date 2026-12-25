# Local portrait pipeline

See [setup and individual/year/all batch commands](../../README.md#manual-portrait-processing) and [the existing editor workflow](../../docs/portrait-editor.md).

The default remains BiRefNet Portrait, meaningful source alpha, existing cleanup and YuNet face/eye detection. The previous head/shoulder transform is retained as a virtual 512 × 640 presentation reference. New WebPs retain all segmented pixels at their original resolution, trimming only exactly zero alpha. Cards keep their existing geometry, watermark, footer and overflow clipping. No full-body/object fitting reduces the face size.

For existing `crop` exceptions, the old cropped segmentation input and reference camera remain unchanged. Full-source inference extends the cutout outside that rectangle. Face boxes, subject points and legacy exclusions remain crop-relative; new mask operations always use full EXIF-oriented original coordinates. Processing scale/offset controls now affect the virtual camera rather than export pixels. `disable_auto_crop` fitting is obsolete.

Automatic segmentation caches are separate from full-source automatic/current mask PNGs in each report directory. Immutable correction documents under `scripts/portraits/masks/corrections/<card-ID>/` store original-coordinate operations, source dimensions and SHA256. `overrides.json` references them; retain both when moving the project. Existing full-source manual PNG masks are also supported. Editor-created references bind them to the source hash; previous report provenance detects changes for legacy masks. A changed source blocks incompatible masks, including during `--force` and `--refresh-masks`, until reviewed/reset.

Include Objects uses bounding-box GrabCut from the existing OpenCV dependency. It merges only selected foreground with the player mask, preserving source positions and overlap. Restore/erase brushes and polygons/lasso provide manual correction and recover only authentic raw-photo pixels. No generative fill or reconstruction. Box results can need edge refinement; no model or package was added.

`--force` regenerates selected outputs while retaining corrections and alignment. `--refresh-masks` refreshes automatic inference and reapplies the same saved corrections. Reports commit per card; unselected manifest entries stay intact. `--missing-only` preserves valid existing exports, including legacy ones. Changing settings normally requires regular processing or `--force` to regenerate.

For safe representative QA without replacing production assets/settings:

```sh
.venv/bin/python -m unittest discover -s tests/portraits -v
.venv/bin/python scripts/portraits/qa_nondestructive.py
```

The second command stages six real-photo examples and QA-only corrections under `.cache/portrait-qa/`, verifies output replay, reference-camera equality and source/public-asset hashes, and writes evidence/contact sheets under `docs/qa/portrait-masks/`. It never accepts a candidate or runs a full batch. The synthetic monitor-edge damage in that check is explicitly labeled.

Use the existing explicit `download_models.py` command only when installing local models. Processing never downloads them. Model notices: BiRefNet (MIT), U²-Net (Apache-2.0), YuNet/OpenCV Zoo (MIT), OpenCV (Apache-2.0). See [REMBG-LICENSE.txt](REMBG-LICENSE.txt). Photograph rights remain with their owners.

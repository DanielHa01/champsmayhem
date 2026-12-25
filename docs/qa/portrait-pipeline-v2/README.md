# Portrait pipeline v2 verification — 2026-12-16

Implemented full-source transparent WebP exports, face-based framing metadata, Person Only / Keep Foreground selection, persistent mask strokes, independent alignment saves and the manual batch entry point. The card component and its design were not changed in this task. Existing unrelated workspace edits were preserved.

## Checks actually run

| Command | Exit | Evidence |
| --- | --- | --- |
| `.venv/bin/python -m unittest discover -s tests/portraits -q` | 0 | 54 Python tests: synthetic processing, EXIF, masks, cache, modes, force preservation, missing-only, manifest dimensions, source replacement, staging and year isolation |
| `npm test` | 0 | 203 tests in 13 files, including independent processing/alignment persistence and validation |
| `npm run test:portraits` | 0 | 14 Playwright tests across Chromium desktop and mobile 360px, including real-source candidate staging, mask brush drawing, save/reload, independent alignment, refresh, actual-card variants and local endpoint restrictions |
| `npm run lint` | 0 | ESLint |
| `npm run typecheck` | 0 | TypeScript |
| `npm run build` | 0 | TypeScript and Vite production build |
| `.venv/bin/python scripts/process_portraits.py --help` | 0 | Manual CLI exposes year lists, all, missing-only, force and processing modes |
| `.venv/bin/python scripts/portraits/validate_samples.py --directory /tmp/champs-portrait-v2-samples` | 0 | Eight isolated real-photo exports; exact oriented source dimensions and unchanged raw hash asserted for each |

The first runs found legacy fixed-size test assertions, a native-image-drag conflict with mask painting, and inspection locking candidate generation immediately after reload. These were corrected and the final checks above passed. Browser test selectors were corrected to distinguish the mode combobox and editor save status from other labeled controls/outputs. Existing Vite warnings about public JSON imports remain; they did not fail checks.

## Real-photo samples

The gallery columns are original, Person Only, Keep Foreground. See [sample gallery](samples.jpg) and [measurements and hashes](samples.json). All outputs used CPU inference, quality 90 WebP, full source dimensions and no resampling or affine transformation. Each output's alpha was checked for both foreground and transparent background. Export success indicates file integrity, not perfect semantic segmentation.

| Composition | Historical card | Dimensions | Person Only bytes / seconds | Keep Foreground bytes / seconds |
| --- | --- | --- | --- | --- |
| Studio — SicK | champions-2021:2:45 | 534 × 800 | 46,294 / 3.045 | 41,036 / 8.647 |
| Seated full body — Marved | champions-2021:427:263 | 365 × 547 | 43,090 / 2.332 | 44,990 / 8.651 |
| Behind monitor — Melser | champions-2022:2359:1311 | 768 × 1024 | 146,472 / 2.671 | 139,290 / 7.533 |
| Holding trophy — pANcada | champions-2022:6961:683 | 654 × 469 | 102,686 / 2.211 | 77,554 / 6.578 |

Visual inspection found:

- Studio: both modes retain the visible head, torso and arms and remove the studio background.
- Seated full body: human segmentation drops the detached foreground shoe and general segmentation retains unrelated peripheral people. Restore the shoe and erase unrelated people using the editor before accepting. Existing legacy exclusions remain subject to visual review.
- Monitor: Person Only removes the chair/equipment, while Keep Foreground retains the chair but omits much of the monitor/desk/keyboard. Restore desired equipment from the original with the mask brush.
- Trophy: Keep Foreground retains the trophy; Person Only leaves partial trophy opacity and needs manual erasing around the hands. No hidden anatomy is reconstructed.

These are automatic-mask limitations, not canvas cropping. Every original pixel remains available for restore; all eight files retain their full original canvas. Full-source erase/restore pixel replay and persistence under forced inference are tested with synthetic masks; browser drawing/save/reload/reprocessing is tested with a real photo. The eight sample exports are validation artifacts, not accepted production replacements.

The general model was downloaded explicitly using the existing checksummed downloader: SHA256 `5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333`, 224,005,088 bytes. No processing command accesses the network.

No full portrait batch, deployment, game-data preparation or game-balance simulation was run. Existing production portrait assets were not replaced. Complete-pool mask quality remains an owner-run batch and visual-review task.

# Pre-release Features Implementation Plan

**Goal:** Implement the owner's eight pre-release features without changing engine v1.7 gameplay or existing cards.
**Architecture:** Separate versioned settings and progression stores; archive validated frozen terminal runs. Derive achievements and collection from deduplicated archive entries. Presentation-only speed/audio/tutorial, shared card UI, native Canvas image export, configurable feedback destination.
**Spec:** Owner's pre-release brief plus champsmayhem-spec.md (latest owner requirements override older deferred scope).
**Constraints:** Existing dirty checkout preserved. No backend, deployment, gameplay changes or dependencies. Ratings debug-only. Region is absent: omit regional achievements/filter, document. Historical timestamps cannot be recovered: record import/backfill date explicitly.

- [x] Phase 1: preferences, speed timing, deduplicated original Web Audio cues, contextual optional tutorial, compact settings. Test preferences migration, invalid values, speed and audio lifecycle; browser-test active speed switching and tutorial.
- [x] Phase 2: separate definitions/evaluation, terminal archive with validation/import/export/delete, collection rebuild, achievement feasibility audit against prepared data. Test duplicate/identity handling, backfill, streaks and all predicates. Reuse PlayerCard in paginated Hall of Fame with details and related runs.
- [x] Phase 3: dedicated canvas renderer using existing portrait framing/logo geometry; await fonts/images, fallback assets. Structured text, downloads/native file fallback, history exports. Feedback preview with explicit diagnostic opt-in, configurable HTTPS destination/copy fallback. Test exact text/privacy and PNG dimensions.
- [x] Phase 4: responsive navigation, mobile draft/roster access, score-first match layout, safe-area/touch/dialog/focus support. Run lint/typecheck/unit/E2E/build/data and complete tournament regression/balance QA. Capture desktop/mobile screenshots and document evidence/limitations.

Review focus: storage failures keep previous data; same terminal run processing never duplicates; imported/deleted runs rebuild derived statistics; native share rejection never claims success; mobile modal focus and no overflow. No changes to existing engine/save version needed: additive stores have independent schema versions. Preserve legacy incompatible save keys; avoid broad key deletion on restart.

Final evidence: docs/qa/pre-release.md. 221 unit tests, 137 Chromium checks and 45 Firefox/WebKit checks passed; Node 24 lint/typecheck/build/data/achievement/progression/balance/commentary checks exit 0. Eight context-specific/optional browser cases skipped. No deployment. Regional metadata remains unavailable; feedback copy fallback is active until configured.

# Champs Mayhem

A static, browser-only VALORANT fantasy draft and tournament game implementing [specification v1.3](champsmayhem-spec.md) with outcome-first engine v1.7 and [performance-driven commentary](docs/performance-commentary.md). Draft five historical Champions cards into Duelist, Initiator, Controller, Sentinel and Flex, then play through groups and the knockout ladder. No accounts, runtime server, live statistics requests or external services.

## Run locally

Use **Node.js 24 LTS** and npm. `.nvmrc` and `.node-version` pin the required major.

```sh
nvm use
npm ci
npm run dev
```

Vite prints the local URL, normally `http://127.0.0.1:5173`. Production preview:

```sh
npm run build
npm run preview
```

## Prepared dataset

Supply `data/champions.json` **before building**. The supplied release is `bd31279af6048627`, schema `1`, rating version `v3-decimal`, Champions 2021–2026. The game loads the bundled JSON once and validates its structure, memberships, cent ratings, role shares, distinct-ID composition, above-90 witness and representative opponent bands. A missing or incompatible file produces a data error; there is no synthetic runtime fallback. Dataset preparation scripts and the historical database are a separate workflow and are not imported by the application.

```sh
npm run qa:data
npm run qa:data -- path/to/another/champions.json
```

Replacing the dataset requires rebuilding. Saves bind the engine version, dataset version and normalized content fingerprint. Incompatible saves are explained and kept until the player confirms a new run.

The extraction tool retains the global 80% ACS coverage requirement. Its only documented map exception is Champions 2023 Bind (match `247096`, map `137389`, 28 rounds): unavailable ACS, rating, ADR, KAST and first-duel fields are excluded separately from their metric denominators. Valid KDA, agents, roles, played rounds and results remain included. Other missing maps receive no exception. [The extraction report](data/quality-report.json) records original/adjusted coverage, affected cards, the excluded map and its lobby-remake reason. First-duel totals on these cards cover the reported available rounds, rather than pretending to include Bind.

Reproduce the eligible-only export from the unchanged local source database and run its independent synthetic regression tests:

```sh
.venv/bin/python extract_champions_v2.py --db data/source/vct-0f1d3a7b.duckdb --out data
python3 -m unittest discover -s tests -p test_extraction.py -v
```

The exporter requires the Python `duckdb` package and opens the database read-only. The regression tests need only Python's standard library. Ratings retain the existing role/year percentile normalization and `v3-decimal` power formula; restoring the ten cards recalculates the 2023 peer population. One-map Lakia (2021) remains excluded. See [recovery verification and measurements](docs/qa/bind-2023-recovery.md).

## Checks

```sh
npm run lint
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
npm run build
npm run qa:mvp
npm run --silent qa:commentary > docs/qa/performance-commentary.json
npm run --silent qa:balance > docs/qa/fair-mvp-balance.json
```

Playwright runs the production build on desktop and at a 360px mobile viewport. An installed Google Chrome can be selected with `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`. Browser installation is needed only once. CI uses Node 24, `npm ci` and Chromium.

Balance QA defaults to 10,000 seeds for each of six user strengths in both the prepared pool and labeled synthetic fixtures, plus seven 100,000-seed fixed-power BO5 cohorts and a 100,000-seed 90.00 vs 84.00 QF cohort. It also exercises missed opponent stages after early elimination. `npm run qa:balance -- 30 data/champions.json 30` is a quick smoke check; it does not meet the full QA sample requirement. Reports distinguish tournament, conditional stage, map and series win rates.

## Implementation

- `src/engine/data.ts`: typed validation and dataset binding.
- `src/engine/draft.ts`: canonical core/Flex eligibility, distinct-identity matching and offers.
- `src/engine/power.ts`, `random.ts`, `opponent.ts`: exact integer power, Mulberry32 and bounded stage-band drafting.
- `src/engine/balance.ts`, `scores.ts`, `simulation.ts`: base-power series calibration, uniform round contributions and champion-only MVP.
- `src/engine/commentary.ts`, `commentary-templates.ts`: performance-weighted five-call selection, frozen text and tier-specific wording.
- `src/engine/state.ts`, `save.ts`, `share.ts`: pure reducer, frozen-series validation and result text.
- `src/App.tsx`, `styles.css`: original React/Tailwind interface and native CSS graphics.
- `tests/`: engine and production-browser tests. Synthetic fixtures are explicitly labeled and never shipped as historical data.

Each series starts with a saved opponent preview. Play freezes its RNG states, forms, entire round ledger and tactical broadcast before animation. Completed series are recorded once, shown for 1.5 seconds, then automatically open the next preview or tournament results. Restore validates those frozen records without redrafting or simulating. Skip, reduced motion and normal playback consume no gameplay randomness. Saves use browser LocalStorage; copying has a selectable-text fallback when the Clipboard API is unavailable.

Selecting a Flex-qualified draft card defaults to its main role when that slot is legal. Flex remains selectable before locking; if the main role is filled or would prevent completing the roster, Flex is selected when it is the only legal option.

Draft reveals use skeletons shaped from the already committed team offers, including their actual player-row counts, for the existing 1.2-second suspense delay. Reduced motion reveals offers immediately. After drafting, choose **Auto play** beside **Start Champions** on roster review to start the tournament and every series automatically after a 1.5-second opponent preview, through to tournament results. **Start Champions** starts manual play. The mode is selected at review, with no autoplay checkbox during simulation. The preference survives refresh and resets on a new run. Autoplay uses the same saved results, round timing, commentary and MVP as manual play.

## Outcome-first simulation (engine v1.7)

At or below stage minimum power (76 / 80 / 84 / 88), series odds are `max(0, 0.10 - max(0, opponentPower - userPower) * 0.02)`. A five-point deficit guarantees defeat. Above the minimum, a configurable two-point transition blends the threshold probability into `sigmoid((userPower - opponentPower + 1.2 * Math.log(19)) / stageScale)`, preserving scales 0.9 / 1.0 / 1.1 / 1.2. Exactly one seeded draw selects the series winner before any map or round is generated. Standard odds retain the existing smaller-tail comparison for extreme gaps; finite 32-bit RNG resolution still applies. Probabilities are never converted into round or map odds.

`SCORE_DISTRIBUTIONS` in `src/engine/scores.ts` contains the configurable conditional BO3/BO5 and map-category tables in the outcome-first engine. Linear interpolation uses the selected winner’s base-power advantage, excluding the hidden user advantage. The final map is reserved for the series winner; earlier map results are shuffled. Regulation ends at 13–0 through 13–11. Overtime reaches 12–12, then plays split pairs and a decisive pair, ending between 14–12 and 17–15.

Each series forks domain-separated outcome, score and contribution streams from the saved parent RNG state, then advances that parent exactly once. Score tuning cannot change the selected winner or shift future gameplay RNG. Ten stored player forms per map have no effect on contributions, MVP credit or outcomes. Each winning-side player has an equal 20% contributor chance; independent tiers remain 70% / 25% / 5%. Commentary and final MVP ties use separate seeded domains. Complete results are saved before animation.

Map selection uses another independent stream keyed by run seed and stage. The eligible pool comes from the existing local map asset mapping, shuffled with Fisher–Yates. Its saved cursor advances only for played maps; all group series share one pool, and a new stage resets it. Configuration requires nine unique maps for groups, three for QF/SF and five for the final. No map selection draw changes gameplay or MVP randomness.

See [threshold and map-pool verification](docs/qa/threshold-maps.md) for current boundary trials, prepared/synthetic tournament rates, map uniqueness and save compatibility. Earlier [outcome-first measurements](docs/qa/outcome-first.md) describe the previous odds and remain historical evidence.

## Contributions, commentary and portraits

All played stages feed the impact ledger with stage units 4 / 4 / 5 / 6. Only champions receive MVP: total units, final units, semifinal units and credited rounds rank performance; a separate run-seeded uniform draw resolves full ties. Stable identities canonicalize random contributor populations so reassignment cannot change individual credit. Canonical IDs in a tied candidate list establish enumeration only, never a priority or winning tie-break.

Semifinals and finals have exactly five commentary messages per map, including overtime. Positive calls follow `round(5 * userRounds / totalRounds)`, clamped to 1–4 when both sides score; shutouts use 5–0 or 0–5. Weighted sampling without replacement meets these quotas on distinct recorded rounds, minimizes adjacent calls and favors five evenly spaced targets. Positive individual calls use the actual credited contributor, with routine/impact/decisive selection weights 1 / 3 / 6 and matching severity-specific wording. Losing calls describe independently sampled user mistakes without changing the ledger. Wording never invents weapons, agents, kills or clutches; the event model does not record those facts.

`DEFAULT_COMMENTARY` controls positive/negative individual proportions (80% / 40%) and `selectionWeights` (`{ routine: 1, impact: 3, decisive: 6 }`). Individual/team choices are drawn before round selection, preserving the long-run ratios even when higher tiers receive more weight. Overrides through `prepareSeriesAction(state, data, options)` cannot change outcomes, contributions, gameplay RNG or MVP. Broadcast v3 persists weights, selection and wording before playback; validation uses saved configuration and checksum, so template/default edits never rewrite Tournament Journey. Frozen v2 broadcasts retain their original selection and text. Group/QF commentary remains hidden.

`npm run qa:commentary` checks 10,000 prepared-pool tournaments at each power 82 / 86 / 88 / 90 / 92 / 95. Its assertions cover impact/mention correlation centered within each tournament, severity selection rates, contributor fairness, 80%/40% proportions, five-call chronology, MVP independence and sampled full save replay. `npm run qa:commentary -- 100` is a quick smoke run; it does not satisfy the large-sample checks.

`ROUND_ANIMATION_MS` uses 150 ms for groups/QF and 600 ms for SF/final. Calls append chronologically, display only round and message, and clear on the next map or series. They never pause playback. Skip and reduced motion reveal the same recorded simulation. The map placeholder remains between the two roster rows.

Every player-card variant uses `PlayerPortrait` with a fixed 4:5 frame and one transparent local SVG (`public/portraits/player-placeholder.svg`). Optional `portrait_path` accepts bundled assets under `/portraits/`; missing, remote or failed images fall back to that silhouette. Historical team logos remain. Picker sizes stay fixed. The game has no debug checkbox or toolbar, and diagnostic power/rating overlays remain hidden.

Saves use `champs-mayhem:v1.7`. Valid v1.6 runs upgrade while preserving frozen results, RNG states, map IDs, commentary and MVP. New series use the threshold rules. A resumed stage excludes all known previously assigned eligible maps; unknown or missing historical artwork stays neutral. The old save key is retired only after the upgraded copy is written successfully. Versions v1.3–v1.5 remain incompatible and require confirmed restart.

## Verification evidence

See [current commentary verification](docs/qa/performance-commentary.md), [commentary measurements](docs/qa/performance-commentary.json) and [balance regression](docs/qa/performance-commentary-balance.json). Earlier [threshold/map verification](docs/qa/threshold-maps.md), [fair MVP verification](docs/qa/fair-mvp.md) and [implementation status](docs/qa/status.md) preserve historical evidence. This revision changes commentary selection and wording; simulation, power, map assignment, contribution/MVP scoring, opponent bands and UI timing are preserved.

## Hosting

`vercel.json` configures a Vite static build with output `dist`. There are no server functions. The built site uses only its own static HTML, JavaScript, CSS, JSON chunk and icon. No deployment has been performed; publication requires the owner’s approval.

Champs Mayhem is an independent fan game, unaffiliated with Riot Games or participating teams and players. Historical names identify provenance; simulated results and impact highlights are fictional.

## Manual portrait processing

The portrait processor uses **BiRefNet Portrait** and the existing alpha preservation, cleanup, face detection and head/shoulder camera. New exports retain the complete cutout at its original resolution and aspect ratio, trimming only fully transparent padding. The former 512 × 640 framing is a virtual presentation reference; cards clip the oversized image with their existing overflow and retain their watermark, role header, dimensions and footer.

Existing public portraits are unchanged by this implementation. Reprocess individual examples and review candidates before running a selected-year or full batch yourself. See [mask/editor verification](docs/qa/portrait-masks/README.md).

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r scripts/portraits/requirements.txt
.venv/bin/python scripts/portraits/download_models.py --models yunet birefnet-portrait u2net_human_seg
source .venv/bin/activate
```

Place raw photographs at `portrait-originals/YEAR/Team/Handle.<extension>`. Pillow reads the actual encoding and applies EXIF orientation. Use dataset team/handle labels, or an explicit card-ID `source` override to resolve a different filename. Ambiguous sources are reported rather than guessed. Originals are never edited. No download occurs during processing.

```sh
# One historical card, or a named player within a year
python scripts/process_portraits.py --card champions-2022:5448:1395
python scripts/process_portraits.py --year 2023 --player Jinggg

# One year, multiple years, or all years with an originals folder
python scripts/process_portraits.py --year 2023
python scripts/process_portraits.py --year 2021 2022
python scripts/process_portraits.py --all

# Existing compatible exports are reused when source/settings/code/model hashes match
python scripts/process_portraits.py --all --missing-only
python scripts/process_portraits.py --year 2021 2022 2023 --force

# Refresh automatic segmentation masks as well as normalized exports
python scripts/process_portraits.py --year 2023 --refresh-masks

# Audit only: no image processing or replacement
python scripts/process_portraits.py --year 2023 --audit-only
```

Normal runs process new or changed sources/settings and repair invalid outputs. `--missing-only` skips valid WebPs (including legacy 512 × 640 images) regardless of changed settings. `--force` retains saved corrections and separate alignment settings; `--refresh-masks` refreshes automatic segmentation without removing manual corrections. Source-bound incompatible masks fail with a review message, even under force. Use `--provider cpu` for repeatable local QA.

`crop` now selects the previous segmentation/detection and framing reference, retaining that pipeline's behavior inside the selected area. Full-source inference extends available foreground outside it. It does not permanently crop the export. Legacy face/subject/exclusion coordinates remain crop-relative. `scale` and `offset_x/y` adjust the reference camera; they no longer resample or discard portrait pixels. The old `disable_auto_crop` fit exception is obsolete: full-body or object boundaries never force a face-size reduction.

Files stay separate:

- `portrait-originals/YEAR/Team/Handle.*`: immutable source photographs.
- `.cache/portrait-masks/`: original automatic segmentation cache; report `masks/<card-ID>/automatic.png` also records the full-source automatic mask used for an export.
- `scripts/portraits/masks/corrections/<card-ID>/<content-hash>.json`: immutable manual operations in original-photo coordinates, bound to card ID, oriented source size and source SHA256. Retain these files with `overrides.json`.
- `public/portraits/YEAR/TEAM_ID/PLAYER_ID.webp`: complete transparent cutout; actual dimensions are in reports/manifests.
- `scripts/portraits/overrides.json`: selected card's processing mode and correction reference; absent overrides use Automatic.
- `src/components/portrait-presentation.json`: independent manual card alignment; batch processing never writes it.
- `src/components/portrait-framing.json`: face measurements and the virtual reference camera for each processed cutout.
- `portrait-reports/`: reports, source hashes, masks, review information and per-card replacement backups.

`npm run portraits:edit` opens **http://127.0.0.1:4174/__portrait-editor**. Choose Automatic, Include Objects or Manual Mask. Object boxes use existing OpenCV GrabCut without predefined categories; use restore/erase brushes or polygons/lasso to refine boundaries. Restore samples authentic raw-photo pixels. Mask overlay uses green for retained areas and red for removed areas. Adjust brush size/hardness/opacity, zoom/pan, undo/redo and reset to the automatic mask. **Apply mask and preview candidate** stages the cutout; compare it with the existing portrait and actual card before **Replace asset with candidate**. Save processing settings or all corrections to retain the override for batch processing. See [the complete workflow](docs/portrait-editor.md).

No dependencies or models were added. GrabCut uses the existing pinned OpenCV package. Nothing generates pixels or reconstructs obscured body parts. Box segmentation can need manual edge refinement around hair, fingers, trophies and blurred monitors.

```sh
.venv/bin/python -m unittest discover -s tests/portraits -v
.venv/bin/python scripts/portraits/qa_nondestructive.py
npm run test:portraits
npm run lint
npm run typecheck
npm test
npm run build
```

For arbitrary isolated samples, use the regular processor with all three destinations: `--output /tmp/portrait-test/output --reports /tmp/portrait-test/reports --framing /tmp/portrait-test/framing.json`, plus `--card` or a narrow year/player filter. Choosing only a report directory does not isolate output images or application framing metadata.

## Pre-release features

The game now includes optional onboarding, presentation speeds, original sound cues, achievements, Hall of Fame, a completed-run archive, client-side result images/text/native sharing and a feedback report builder. Open **Menu** on compact screens for secondary navigation and Settings. Sound defaults off; ratings and powers remain debug-only.

Settings (`cm:settings`, schema 2) and progression (`cm:progress`, schema 2) are separate from the unchanged v1.7 active run save. Previous schema 1 preferences/history upgrade on load/import. Full frozen run ledgers are stored with lossless native gzip where supported; portable **History → Export history** remains ordinary JSON. Import validates all entries before merging and deduplicates them. Deleting a run removes its collection/achievement credit; deleting the current completed run also removes its active-save copy. Export your history before clearing browser storage. Storage can still fill after extensive play; failed writes preserve the last stored archive and report the problem.

Hall of Fame counts your cards only after completed runs. The same player's historical editions are separate cards. It tracks discoveries, championships and champion MVPs, with filters, lazy-loaded card batches, statistics and related runs. Eighteen achievements are available. The prepared dataset has no VCT regions, so the two regional achievements and region filter are omitted. All 483 eligible cards pass the obtainability audit. Backfill covers retained completed saves and imported runs; runs that older versions never stored cannot be recovered. Unknown old dates are labeled **Recorded**.

Sharing generates a dedicated 1200×675 PNG locally from persisted results, with existing portrait framing, historical logos and fallback silhouettes. Copy Result includes roles, historical organizations/years, the champion-only MVP and completed journey. Clipboard denial exposes selectable text. Native file-sharing failures download the image instead.

Optional public build configuration (no credentials):

```sh
# Set these in the build environment, or in an untracked .env.local.
VITE_SITE_URL=https://your-public-site.example
VITE_FEEDBACK_URL=https://github.com/your-organization/your-repository/issues/new
```

Without `VITE_SITE_URL`, exports use the current origin. Without `VITE_FEEDBACK_URL`, Feedback provides **Copy Feedback Report** and makes no submission claim. A configured HTTPS external form opens separately; copy the previewed report into it. A GitHub Issues URL opens a prefilled issue for the user to review and submit. Diagnostics are opt-in and visible before sharing; no LocalStorage contents are included.

Additional checks:

```sh
npm run qa:achievements
node --experimental-strip-types scripts/progression-audit.ts
npx playwright install firefox webkit
npm run test:e2e:release
RELEASE_SCREENSHOTS=1 npm run test:e2e -- tests/e2e/pre-release.spec.ts
```

The browser suite covers tutorial persistence/replay, speed changes and frozen outcomes, audio preferences/failure, backfill/import/deletion, export dimensions/fallbacks, feedback privacy and viewport layouts. [Release verification and limitations](docs/qa/pre-release.md) includes measured balance and [desktop/mobile screenshots](docs/qa/pre-release/).

Sound effects are original synthesized Web Audio oscillator cues in `src/features/audio.ts`; no third-party audio files, Riot music, voices or game effects are used. Historical portrait/team/map provenance and existing fan-game credits continue to apply. The development portrait editor remains excluded from public production routes and write APIs.

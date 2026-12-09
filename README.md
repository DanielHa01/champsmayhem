# Champs Mayhem

A static, browser-only VALORANT fantasy draft and tournament game implementing [specification v1.3](champsmayhem-spec.md) with outcome-first engine v1.7 and [performance-driven commentary](note.md). Draft five historical Champions cards into Duelist, Initiator, Controller, Sentinel and Flex, then play through groups and the knockout ladder. No accounts, runtime server, live statistics requests or external services.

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

Supply `data/champions.json` **before building**. The supplied release is `2aed39626d19534e`, schema `1`, rating version `v3-decimal`, Champions 2021–2026. The game loads the bundled JSON once and validates its structure, memberships, cent ratings, role shares, distinct-ID composition, above-90 witness and representative opponent bands. A missing or incompatible file produces a data error; there is no synthetic runtime fallback. Dataset preparation scripts and the historical database are a separate workflow and are not imported by the application.

```sh
npm run qa:data
npm run qa:data -- path/to/another/champions.json
```

Replacing the dataset requires rebuilding. Saves bind the engine version, dataset version and normalized content fingerprint. Incompatible saves are explained and kept until the player confirms a new run.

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

Every player-card variant uses `PlayerPortrait` with a fixed 4:5 frame and one transparent local SVG (`public/portraits/player-placeholder.svg`). Optional `portrait_path` accepts bundled assets under `/portraits/`; missing, remote or failed images fall back to that silhouette. Historical team logos remain. Picker sizes stay fixed and powers remain debug-only.

Saves use `champs-mayhem:v1.7`. Valid v1.6 runs upgrade while preserving frozen results, RNG states, map IDs, commentary and MVP. New series use the threshold rules. A resumed stage excludes all known previously assigned eligible maps; unknown or missing historical artwork stays neutral. The old save key is retired only after the upgraded copy is written successfully. Versions v1.3–v1.5 remain incompatible and require confirmed restart.

## Verification evidence

See [current commentary verification](docs/qa/performance-commentary.md), [commentary measurements](docs/qa/performance-commentary.json) and [balance regression](docs/qa/performance-commentary-balance.json). Earlier [threshold/map verification](docs/qa/threshold-maps.md), [fair MVP verification](docs/qa/fair-mvp.md) and [implementation status](docs/qa/status.md) preserve historical evidence. This revision changes commentary selection and wording; simulation, power, map assignment, contribution/MVP scoring, opponent bands and UI timing are preserved.

## Hosting

`vercel.json` configures a Vite static build with output `dist`. There are no server functions. The built site uses only its own static HTML, JavaScript, CSS, JSON chunk and icon. No deployment has been performed; publication requires the owner’s approval.

Champs Mayhem is an independent fan game, unaffiliated with Riot Games or participating teams and players. Historical names identify provenance; simulated results and impact highlights are fictional.

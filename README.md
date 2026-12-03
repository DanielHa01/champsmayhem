# Champs Mayhem

A static, browser-only VALORANT fantasy draft and tournament game implementing [specification v1.3](champsmayhem-spec.md). Draft five historical Champions cards into Duelist, Initiator, Controller, Sentinel and Flex, then play through groups and the knockout ladder. No accounts, runtime server, live statistics requests or external services.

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
npm run --silent qa:balance > docs/qa/balance.json
```

Playwright runs the production build on desktop and at a 360px mobile viewport. An installed Google Chrome can be selected with `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`. Browser installation is needed only once. CI uses Node 24, `npm ci` and Chromium.

Balance QA defaults to 10,000 seeds for each of six user strengths in both the prepared pool and labeled synthetic fixtures, plus seven 10,000-seed fixed-power BO5 cohorts. It also exercises missed opponent stages after early elimination. `npm run qa:balance -- 30` is a quick smoke check; it does not meet the full QA sample requirement. Reports distinguish tournament, conditional stage, map and series win rates.

## Implementation

- `src/engine/data.ts`: typed validation and dataset binding.
- `src/engine/draft.ts`: canonical core/Flex eligibility, distinct-identity matching and offers.
- `src/engine/power.ts`, `random.ts`, `opponent.ts`: exact integer power, Mulberry32 and bounded stage-band drafting.
- `src/engine/simulation.ts`: per-map form, round events, commentary projection and champion-only MVP.
- `src/engine/state.ts`, `save.ts`, `share.ts`: pure reducer, frozen-series validation and result text.
- `src/App.tsx`, `styles.css`: original React/Tailwind interface and native CSS graphics.
- `tests/`: engine and production-browser tests. Synthetic fixtures are explicitly labeled and never shipped as historical data.

Each new series commits its opponent, RNG states, forms and entire round ledger before animation. Restore validates those frozen records without redrafting or simulating. Skip, reduced motion and normal playback consume no gameplay randomness. Saves use browser LocalStorage; copying has a selectable-text fallback when the Clipboard API is unavailable.

## Verification evidence

See [dataset validation](docs/qa/dataset.md), [balance measurements](docs/qa/balance.md), and [implementation status](docs/qa/status.md). Reports record the exact commands and observed limits; no historical ratings were recalculated or balance constants changed.

## Hosting

`vercel.json` configures a Vite static build with output `dist`. There are no server functions. The built site uses only its own static HTML, JavaScript, CSS, JSON chunk and icon. No deployment has been performed; publication requires the owner’s approval.

Champs Mayhem is an independent fan game, unaffiliated with Riot Games or participating teams and players. Historical names identify provenance; simulated results and impact highlights are fictional.

# AGENTS.md — Champs Mayhem game implementation contract

**Baseline:** `docs/champsmayhem-spec.md` v1.3. **Mission:** deliver the playable, tested game using the prepared `champions.json`. The data preparation tooling is a separate workflow and is not part of the website implementation.

## 1. Authority and boundaries

- Read the game specification in full. Apply the owner's latest instructions before older artifacts. If requirements conflict, identify the conflict and do not silently change gameplay.
- Inspect existing code before scaffolding. Preserve unrelated changes. Organize files as appropriate for the existing project; the handoff archive layout is not a mandatory repository structure.
- Keep the locked stack, game mechanics, role rules, tournament ladder, difficulty bands, simulation constants and MVP rules. No additional framework, backend, external data integration or new feature without owner approval.
- The game consumes prepared JSON only. Do not make the application responsible for acquiring or preparing historical statistics. Do not fabricate player cards or claim validation without running checks. Clearly label synthetic fixtures.
- Do not deploy without explicit owner approval. Report blockers and distinguish unit/reference tests, integrated application tests, and checks against the prepared game dataset.

## 2. Locked game choices and numerical contract

| Item | Required behavior |
|---|---|
| Runtime input | Versioned `champions.json`, schema version 1, rating version `v3-decimal`, Champions 2021–2026 |
| Player power | Read numeric `overall_rating`; never substitute `stats.rating` or recalculate historical ratings |
| Roster | Duelist, Initiator, Controller, Sentinel, Flex; distinct stable player IDs; three shared rerolls |
| Opponents | Fresh fantasy roster per series; group 76–80, QF 80–84, SF 84–87, final 88–90; hard underlying ceiling 90 |
| Simulation | Independent per-map form ±8, logistic scale 32 without cap, per-round impact ledger, late commentary and champion-only MVP |
| Web | React, Vite, strict TypeScript, Tailwind CSS, Node.js 24 LTS, npm |
| State | Pure TypeScript engine, React useReducer, versioned LocalStorage |
| Tests | Vitest, Playwright, ESLint, typecheck, production build |
| Hosting | Vercel static `dist`, no server functions |

### Numerical implementation (not a product-spec concern)

- All player ratings and game power outputs use two decimal places. Show powers and ratings using `toFixed(2)`, including trailing zeros on UI and share text. JSON uses numbers, so trailing zeros need not be present in the serialized data. The separate preparation tool now produces rating version `v3-decimal`; old exports must be refreshed before game validation.
- The player power formula is unchanged except for the final Python `round(value, 2)`; `s = 0.845` at sufficient sample size gives `93.73`. The original event rating `stats.rating` is also stored to two decimal places. Preserve the distinct meaning of each. Non-rating statistics and role shares retain their existing precision.
- Team power: preserve mean minus weak-link penalty. Convert each valid card power to integer cents `t[i] = round(100 * OVR[i])`, `S = sum(t)`, `m = min(t)`. The underlying adjusted power in units of 1/2000 is `u = 4*S - max(0, S - 5*m - 4000)`. For the final team power, round once to cents via `floor((u + 10) / 20) / 100` (nearest cent, ties upward for this positive quantity). Do not independently round intermediate mean or penalty before calculating adjusted power. If displayed separately, format mean and penalty to two decimals.
- Use the exact underlying units for inclusive opponent-band acceptance and conservative search pruning. Compare `u` to `2000*bandMin` and `2000*bandMax`. This preserves the already locked hard ceiling: a roster slightly above 90 is rejected even if its rounded power displays as `90.00`. Store and simulate with the final two-decimal team power. The same function applies to both sides.
- Round sampled player form, effective player power and effective map team power to two decimals. Sample form from the same uniform draw then round (thus both -8.00 and +8.00 can be represented). Round signed form symmetrically. Do not round logistic probabilities, normalized weights, or randomness; they are not power/rating values. Keep integer MVP units and exact scoring rules.
- Preserve role-share precision: use integer ten-thousandths from the prepared `role_shares` fields, at least two roles each >=2,000 and known role total >=8,000. Do not reduce shares to two decimal places. Flex eligibility and ratings are unchanged by assigned slot.
- Use engine/save version v1.3; reject earlier incompatible saves, including one-decimal dataset versions. Dataset fingerprint, version and engine version must be bound to saved runs. Do not migrate by making up outcomes.
- Reference modules supplied with the handoff illustrate the implementation and its tests. Integrate or adapt them; they are not a required directory layout or an already integrated application.

## 3. Implementation work packages

### A. Runtime dataset integration

Implement a typed loader using the spec's data contract. Validate expected schema/rating versions, six years, numeric powers on the required cent grid and in range, card and team IDs, membership references, stable identities, known roles, role shares, draft eligibility and null handling. Ignore legacy historical-opponent fields. Check at least one distinct-ID complete roster exists and a legal roster with underlying power above 90 exists. Check band feasibility with the user's identities excluded for representative high/low power and Flex-heavy rosters. Treat missing, incompatible or insufficient prepared data as a blocker; use labeled fixtures for independent development. Do not invent historical ratings. Deliver loader, validation tests and clear runtime error states.

### B. Game engine

Implement pure shared slot eligibility and completion matching over distinct stable player IDs. All role locks, Flex choice, team previews, filtered picker, legal offers and reducer checks must agree. Reroll costs exactly one only when an offer set changes; no duplicate picks or invalid roster start. Test late Flex and cross-year identity collisions.

Implement the shared power function, seeded PRNG, stage bands, and opponent draft per series. Exclude user's stable IDs, permit reuse of earlier opponent identities but no repeated five-ID signature. Use 2,048 randomized attempts then at most 250,000 fallback candidate visits; never widen bands or use historical lineups. Typed failure on impossible pool or exhausted search budget. Preserve the hard ceiling and the stronger-than-90 witness. Save opponent and simulated series before animation; do not redraft or reroll on refresh, skip or repeated clicks.

Implement all group paths, BO3 playoffs and BO5 final. Use independent map form for ten players in canonical order, unclamped logistic round probability, legal round/overtime and map/series completion, one contributor and tier event per played round. Maintain deterministic event order and ledger. No named commentary in groups/QF; max three non-routine highlights per map in semifinal/final, selected by points/round then shown chronologically. Champion-only MVP: stage weight units 4/4/5/6; deterministic tie-breaks per spec; never award on active/loss/runner-up state. Preserve the exact same events, results and MVP across reload, reduced motion and skip. No `Math.random`, UI randomization or simulation during render.

Deliver engine, reducer, save validation and unit tests for all D/R/T/P criteria. Test two-decimal values, exact endpoint acceptance, underlying power just above the ceiling that displays as 90.00, 90.005 rounding and rejection, fallback and search exhaustion. Test form bounds, symmetry and probability monotonicity, replay, all group paths, overtime, ledger accounting including round wins in lost maps, lower-power MVP, tie-breaks, malformed saves, and loss-state MVP omission.

### C. Frontend

Build the home, draft, player picker, review, tournament, results and help/credits screens from the spec. Use original visual components. Show exactly five slots. Keep unavailable players visible, greyed and labeled in team previews; omit them from player picker. Hide ratings until review by default. Show all power values to two decimal places. Generated opponent label, historical provenance, both powers and stage band must be accurate. Show the correct match scores and late-stage commentary only at recorded moments; no future event spoilers. No provisional MVP. Champion result and share text identify the one champion MVP; omit the entire award on losses. Handle generation/data errors without awarding a loss. Accessible keyboard flow, focus, reduced motion, mobile 360px and clipboard fallback.

Deliver functional screens using canonical engine functions. Playwright coverage for role locks, Flex choices, reroll, progress, refresh, skip, restart, mobile and keyboard; test commentary gating, chronological reveal, MVP visibility and exact share text. Use deterministic fixtures/seeds rather than flaky random assertions.

### D. Integration and QA

- Provide reproducible project setup, lockfile and commands for dev, lint, typecheck, unit tests, E2E and build. Choose the file layout after inspecting the project; no fixed paths are mandated. Document how to supply the prepared JSON to the game.
- Test the game with synthetic fixtures and with the prepared dataset when available. Verify static hosting without runtime backend or external data requests. All applicable acceptance criteria must be checked.
- Run at least 10,000 seeded full tournaments per representative strength scenario (82/86/88/90/92/95). Exercise every opponent band even when a run loses early. Report observed power bounds, diversity, generation failures, latency, stage and championship win rates. Run 10,000 fixed-power BO5 trials at each of 75/80/85/88/90/92/95 vs 90. Report map/series vs full tournament rates separately, and MVP distribution. Do not silently adjust balance constants. The real game pool must support required bands.
- Keep implementation status and evidence: changes, commands, exit status, test counts, data validation results, balance findings and remaining blockers. No claims about tests not actually run. If the prepared JSON is unavailable, report that constraint and what is still untested.

## 4. Definition of done

A playable MVP requires valid prepared data, all game acceptance criteria passing, deterministic save/replay, five locked roles, randomized stage-band opponents, legal match progression, late-round highlights, champion-only MVP, responsive UI, passing clean build and tests, and measured gameplay balance. If only fixture-based checks have passed, mark the implementation as fixture-tested, not fully validated. No new product scope or deployment without owner approval.

## UI overhaul rules
Read docs/DESIGN_SYSTEM.md and docs/UI_MAP.md before editing.

Presentation only. You may change CSS, classNames, wrapper markup and SVG/canvas styling.
Do not change: useReducer, dispatch calls or payloads, useState, effects, timers, refs,
callbacks, props, types, conditional logic, persistence, audio or storage keys.

Never edit: src/engine/, src/dev/, tests, src/main.tsx,
src/features/{settings,audio,progression,achievements,storage,feedback}.ts,
src/components/portrait-presentation.ts, portrait-framing.json, portrait-presentation.json.

Keep: ARIA attributes, roles, tabIndex, ids, data-* attributes, DOM order of focusable
elements, and class names that code or tests query.
Edit only the files and App.tsx components named in the task.
If a change needs logic, stop and report it instead of making it.

When done: run the typecheck, tests and build scripts from package.json, list the files
changed, and list anything you could not verify.

# Match simulation UX verification — 2026-12-06

Implemented the current `note.md` on the existing outcome-first **engine v1.5**. Its latest preservation requirements take precedence over the original v1.3 round-driven specification. Ratings, team powers, drafting, score distributions, commentary frequency/templates, contributions and MVP selection are unchanged. Existing uncommitted work was preserved; no deployment or dependency change was made.

## Behavior

- Every series begins with an opponent preview. Opponent generation is saved before Play; simulation runs only on Play and reuses that opponent and saved RNG position.
- A completed series enters history once before a saved recap. The score stays visible for 1,500 ms, then the next preview or terminal results open automatically. Reload during preview, playback or recap cannot reroll or double-record a series. Group losses continue until the original elimination rules apply.
- Stage tabs contain individual W/L scores, including every group series, with active/upcoming stages distinguished. The old tournament record and match progress bar are removed.
- The left column contains opponent roster, a full-width map placeholder, and user roster. The right contains series score, completed maps, live round/score, and current-map commentary. The preview has only stage/format, rosters, VS and Play.
- Powers use the existing debug context. Commentary accumulates in chronological order with recorded round/score and positive/negative styling, resets on map change, and scrolls internally. Group/QF commentary remains disabled. Every round uses 175 ms, with no commentary pause.
- Animation/transition timers stop when leaving the game and resume from saved state on return. Reduced motion and Skip preserve the same outcomes. Existing v1.5 saves remain valid through additive optional preview/recap fields.

## Verification

Final checks used **Node v24.23.0**, installed locally at `/Users/duongha/.npm/_npx/387698761821791d/node_modules/node/bin/node`. The shell default was Node 26; the initial passing checks were repeated under required Node 24 by prepending that directory to `PATH`. Browser checks used installed Chrome because bundled Playwright Chromium was unavailable; sandboxed server startup was denied, so browser checks ran with approved escalation.

| Command | Result |
| --- | --- |
| `npm run lint` | Exit 0 |
| `npm run typecheck` | Exit 0 |
| `npm test` | Exit 0; 152 tests across 8 files |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` | Exit 0; 43 passed, 1 intentional laptop-only check skipped on mobile |
| `npm run build` | Exit 0; static `dist` output |
| `npm run --silent qa:data` | Exit 0; prepared data, all slots, above-90 witness, representative exclusion/band checks |
| `npm run --silent qa:balance -- 10000 data/champions.json 100000` | Exit 0; full audit below |

Browser coverage includes keyboard Play/focus, preview reload, double Play/Skip, a real seeded group loss, recap reload, late-stage chronological feed/reset and continuous timing, refresh mid-animation, automatic final/elimination results, reduced motion, exact champion/runner-up share text, restart, old-save confirmation, local-only requests and 360px mobile. Laptop tests verify both rosters, map, scores, commentary and controls fit without page scrolling at 1280×720, 1366×768 and 1440×900. An independent reviewer reported no material findings and separately ran 45 relevant state/commentary tests successfully.

Prepared dataset: release `2aed39626d19534e`, fingerprint `e341ddf36e85c4f2`, schema 1 / `v3-decimal`; 484 cards, 473 eligible, 96 teams, 275 stable identities and six editions. Validation uses the real prepared data; synthetic fixtures remain labeled and separate.

## Balance regression audit

[Raw rerun report](simulation-ux-balance.json). Elapsed 28.18 seconds. 120,000 full tournaments (60,000 prepared and 60,000 synthetic), 800,000 fixed series (seven 100,000-trial BO5 cohorts and one 100,000-trial QF cohort), and 720,000 played/audit opponent generations. All gameplay counts, seeded outcomes, distributions, MVP records, bounds and diversity match [the previous outcome-first raw report](outcome-first-balance.json) exactly after removing only `elapsedMs`, `latencyMsPercentiles` and `environment` fields recursively.

Full-tournament championship rates (10,000 seeds per row and data source):

| User power | Prepared | Synthetic fixture |
| --- | --- | --- |
| 82.00 | 3.840% | 3.570% |
| 86.00 | 64.010% | 61.970% |
| 88.00 | 90.410% | 88.840% |
| 90.00 | 98.030% | 97.710% |
| 92.00 | 99.670% | 99.690% |
| 95.00 | 99.980% | 99.950% |

Fixed-power BO5 rates against 90.00 (100,000 complete series per row; separate from full tournaments):

| User power | Series win | Map win |
| --- | --- | --- |
| 75.00 | 0.007% | 11.025% |
| 80.00 | 0.423% | 16.515% |
| 85.00 | 22.654% | 34.231% |
| 88.00 | 78.313% | 60.868% |
| 90.00 | 95.018% | 67.839% |
| 92.00 | 99.010% | 72.163% |
| 95.00 | 99.919% | 77.260% |

Opponent audit across both data sources and all strengths, including bands after early elimination:

| Stage | Underlying power range | Generation failures | Max cohort p95 latency (ms) |
| --- | --- | --- | --- |
| group | 76.0000–80.0000 | 0 | 0.0145 |
| qf | 80.0000–84.0000 | 0 | 0.0100 |
| sf | 84.0000–87.0000 | 0 | 0.0138 |
| final | 88.0000–90.0000 | 0 | 0.1073 |

Every cohort had zero interrupted runs and zero non-champion MVP awards. MVP distributions by slot, lower-power MVP counts/examples, stage pass rates, map rates, opponent diversity and search-attempt percentiles are retained in the raw report. No balance constants were adjusted.

No outstanding blocker was observed for this revision. Native mobile hardware and browsers other than installed Chrome were not tested.

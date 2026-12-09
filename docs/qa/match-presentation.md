# Current note.md verification — 2026-12-04

This update implements the ten instructions in the current `note.md`, building on the earlier uncommitted UI work. The older report in [note-fixes.md](note-fixes.md) describes a previous version of that note. No deployment was performed.

## Behavior

| Request | Implementation |
| --- | --- |
| Five commentaries | Five actual round contributions per semifinal/final map. Groups and QF keep their existing commentary gate. |
| Clear team attribution | Explicit YOUR TEAM / OPPONENT labels, green/coral borders, backgrounds and markers; handle, year, round and recorded score remain visible. |
| Favored side matches result | A majority favors the **map winner**: normally 3–2, or more for the winner if fewer opposing rounds are available. Outcomes are never rewritten to match commentary. |
| Better spacing | Selection targets early, middle and late portions of the map. The last comment is two or three rounds before the finish, including overtime. |
| Debug switch | Off by default. Shows exported card Power, separate event rating, adjusted team power, mean and penalty to two decimals. Null values remain unavailable. Share text stays unchanged. |
| Automatic results | A completed terminal series advances to results after a 1.4-second result pause. Reduced motion advances immediately. Reloading an already revealed terminal series also advances. |
| Slower animated rolls | Initial offers, subsequent picks and rerolls have a 1.2-second CSS reveal. The offers are committed before animation, interaction is blocked during it, and focus moves to the first revealed card. Reduced motion bypasses it. |
| Play again | Clears the completed run and LocalStorage save, returning to home with the draft button. A new run is created only when that button is pressed. Refresh stays on home. Active-run restart keeps confirmation. |
| Two-column match layout | Desktop: opponent above user on the left; live scores, round progression and a keyboard-scrollable commentary feed fill the combined height on the right. The feed follows the latest revealed round. Mobile: live content first, followed by opponent then user. |
| Portrait placeholders | Local, labeled silhouette placeholders in the draft picker, match rosters, final roster and champion MVP card. No portrait downloads, external requests or fabricated player photos. |

The per-map interpretation was surfaced to the owner before implementation, with no alternative received. To fulfill five truthful comments even on sweeps or maps with few non-routine events, the projection may include existing routine contributions and uses routine wording. This supersedes the old three-non-routine-event selection rule. It never changes saved events, points, tiers, scores, form, power, RNG state or MVP units. The last-comment timing and winner majority are independently tested.

## Verification

Commands use Node **24.23.0**, with `/Users/duongha/.npm/_npx/387698761821791d/node_modules/node/bin` prepended to `PATH`. Browser tests use installed Chrome via `PLAYWRIGHT_CHANNEL=chrome`. The sandbox blocked localhost:4173 with EPERM, so browser runs used approved execution outside the sandbox.

| Command | Exit | Observed result |
| --- | --- | --- |
| `npm test -- tests/simulation.test.ts` before the projection change | 1 | Two expected failures: old limit of three and no routine-round commentary. |
| Same command after the change | 0 | 44 simulation tests passed, including sweeps, losses, sparse opposing rounds, overtime, chronology and unchanged frozen events. |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e -- --project=desktop --workers=1 --grep 'debug values\|reroll animation'` before the UI change | 1 | Both expected failures: debug switch and rolling status absent. |
| Final `npm test` | 0 | 105 passed across five files. Includes real prepared-data integration and explicitly labeled synthetic edge cases. |
| Final `npm run lint` | 0 | ESLint passed. |
| Final `npm run typecheck` | 0 | Strict TypeScript passed. |
| `npm run qa:data` | 0 | Release `2aed39626d19534e`, fingerprint `e341ddf36e85c4f2`; 484 cards, 96 teams, 473 eligible cards, all six years and representative excluded-user band checks passed. |
| Final `npm run build` | 0 | Static build: JavaScript 282.79 kB / 88.76 kB gzip; prepared JSON remains a separate local asset. |

The final `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e -- --workers=2` exited **0**: **30/30 scenarios passed** in 27.7 seconds, using the production build on 1440px desktop and 360px mobile. Coverage includes role/Flex locks, team commitment, saved-offer rolls and keyboard focus, opt-in debug layouts, both rosters and portraits, all four reveal delays, refresh/Skip determinism, chronological commentary gating, terminal navigation, champion-only MVP, exact sharing, home reset surviving reload, reduced motion, confirmed active-run restart and malformed data recovery. Covered flows have no horizontal page overflow; the asset-request check observed no remote requests.

[Desktop match](match-desktop.png) · [Mobile match](match-mobile.png)

Screenshots were visually inspected after the layout fixes. The commentary feed is scrollable on desktop and stays within the height of the two rosters; mobile puts live content first. Intermediate failures were resolved: a paused-clock test needed to advance through the new draft reveal; keyboard focus needed restoration after rolls; screenshot review found a stretched desktop roster gap and mobile live content following all ten players. Regression checks now pin the roll lock/focus and match layout.

An independent read-only code review found no additional important issues in commentary purity, persistence, terminal detection, debug formatting, portraits or completed-save reset. The visual layout findings were fixed and verified with targeted browser regressions. Existing balance evidence remains in [balance.md](balance.md); large-sample balance was not rerun because gameplay simulation and RNG consumption are unchanged. No historical ratings or data preparation tools were modified.

`git diff --check` exited 0 after the final documentation and screenshot updates.

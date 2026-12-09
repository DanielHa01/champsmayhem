# note.md verification — 2026-12-03

Historical report for an earlier version of the note. The current changes and verification are in [match-presentation.md](match-presentation.md).

All seven requested changes are implemented against the supplied prepared dataset, with these latest owner instructions taking precedence over the original UI requirements.

| Request | Result and coverage |
| --- | --- |
| Hide power/rating | Removed player ratings, team power, mean, penalty and opponent bands from draft/review/match/history/results/share. Help no longer promises a rating reveal or exposes strength formulas/bands. Internal power calculations, data and opponent bands remain unchanged. Browser checks cover hidden numbers and exact champion/runner-up share text. |
| Both full rosters during matches | Both five-player rosters are expanded side by side with assigned role, handle, historical team/year, primary role and Flex qualification. Browser checks verify all ten rows without opening a disclosure, including after refresh. |
| Slower simulation | Recorded rounds reveal at 350/650/800/1000 ms for group/QF/SF/final. Virtual-clock browser tests verify the first round is withheld until the stage delay; Skip/reduced motion preserve the frozen series and RNG state. |
| Click team card | Entire card accepts click, Enter and Space; the separate View eligible players button is removed. Keyboard and heading-click flows pass. |
| No team takeback | `CHOOSE_TEAM` saves `selectedTeamId`; changing teams, off-team picks and rerolls are blocked until the player pick commits. Choice survives reload and Help navigation. The field clears on the next pick or restart. Valid older v1.3 saves with no selection field remain accepted. Malformed and out-of-draft selections are rejected. |
| Red losses | Completed lost map score and LOSS label, lost series score and SERIES LOST use the existing coral/red accent. Browser checks assert loss styling and computed score color. No future map/series outcome is exposed. |
| Immediate Play again | Result-screen Play again creates a clean draft without confirmation. The active-run Restart and incompatible-save confirmation remain available. Browser checks verify all run state resets and the dialog stays closed on Play again. |

Commands used the cached Node.js **24.23.0**, selected by prepending `/Users/duongha/.npm/_npx/387698761821791d/node_modules/node/bin` to `PATH`. Installed Google Chrome supplied Playwright's Chromium browser via `PLAYWRIGHT_CHANNEL=chrome`.

| Command | Exit | Observed result |
| --- | --- | --- |
| `npm test -- tests/state.test.ts` before fixes | 1 | Two expected regressions: missing committed team choice and power leaking into share text. |
| `npm test -- tests/state.test.ts` after reducer/share fixes | 0 | 21 passed. |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e -- --project=desktop --workers=1 --grep 'group rounds reveal slowly\|keyboard drafting'` before UI fixes | 1 | Two expected regressions: team-choice lock absent and rounds revealed before the requested delay. Initial sandbox attempt separately failed with EPERM on localhost:4173; authorized execution outside the sandbox ran the tests. |
| `npm test` | 0 | 104 tests passed across five files, including real-data integration and explicitly labeled synthetic edge cases. |
| `npm run lint` | 0 | ESLint passed. |
| `npm run typecheck` | 0 | Strict TypeScript passed. |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e -- --workers=2` | 0 | 24 scenarios passed: desktop 1440px and mobile 360px, including keyboard drafting, roster visibility, slower reveal, refresh/Skip, late commentary gating, champion-only MVP, exact sharing, restart and malformed-data recovery. No remote asset requests or horizontal overflow in the covered flows. |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e -- --workers=2 --grep 'final rounds reveal slowly'` | 0 | Two targeted scenarios passed after adding match screenshot capture. Both match layouts visually inspected; screenshots are local artifacts under `test-results/`. |
| `npm run build` | 0 | Static `dist` built; JS 278.21 kB / 87.46 kB gzip, prepared JSON separate. |
| `npm run qa:data` | 0 | Release `2aed39626d19534e`, fingerprint `e341ddf36e85c4f2`; 484 cards, 96 team versions, six years, 473 eligible cards. Legal stronger-than-ceiling witness 95.85; all representative excluded-user opponent-band checks passed. |
| `git diff --check` | 0 | No whitespace errors. |

An independent final code review found no important correctness or regression issues in persistence, team locking, timers, commentary gating, hidden values, sharing, loss styling, restart, keyboard controls or roster CSS. A targeted Chrome accessibility-tree inspection confirmed that the selectable team cards still expose their preview text and unavailable-player reasons.

No dataset preparation, historical ratings, simulation constants, power formula, stage bands or MVP scoring changed. The previous large-sample balance results in [balance.md](balance.md) were not rerun for this UI update. No deployment was performed.

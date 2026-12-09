# Note fixes

Scope: implement the seven owner instructions in `note.md` using the existing React UI and pure engine. These instructions override the older rating-reveal, free team-return and match-power display requirements. Preserve all simulation, rating, band and MVP rules.

1. Extend the existing seeded browser scenarios to check hidden ratings/power in review, matches, results and share text; both five-player rosters visible during a match; whole-card keyboard/click selection; permanent team choice across refresh; slower stage-specific round reveal; red map/series losses; immediate Play again. Run before implementation to reproduce failures.
2. Persist an optional selected team ID in the existing v1.3 run, validate it on restore, and block team changes, off-team picks and rerolls after selection. Clear it after the player pick. Older compatible saves without a team choice remain valid. Add reducer/save regression tests first.
3. Remove numerical strength displays and obsolete instructions; render both match rosters openly; use 350/650/800/1000 ms round delays for group/QF/SF/final; color recorded losses red. Keep confirmation for abandoning active runs; Play again starts immediately.
4. Run unit tests, desktop/mobile Playwright, lint, typecheck, production build and prepared-data validation. Record actual commands, results and any environment limitations in QA evidence. Existing balance results are historical evidence; no balance changes or deployment are included.

Review focus: refresh/navigation cannot unlock a chosen team; keyboard still reaches legal players; no future commentary appears with slower reveal; hidden numbers also stay out of history/share; both rosters fit 360px.

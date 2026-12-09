# Match simulation UX implementation plan

Spec: `note.md` (owner's requested implementation). Preserve the existing outcome-first v1.5 engine and all unrelated working changes.

- [x] Add a persisted pending opponent, generated before Play; freeze simulation only on Play. Validate pending rosters on restore without drafting again. Preserve existing CLI simulation actions and v1.5 saves.
- [x] Record completed series once before a persisted recap; automatically leave the recap after 1,500 ms. Cover duplicate actions, refresh, group losses and terminal states.
- [x] Reorganize the tournament view: scores in stage tabs, opponent/map/user on the left, scoreboard/completed maps/live score/current-map feed on the right. Use the existing debug context for every power value.
- [x] Remove commentary delays and obsolete help text. Preserve templates, selection frequency and frozen outcomes.
- [x] Update deterministic unit and browser tests for preview, continuous commentary, feed resets, auto progression, reload/skip, keyboard, mobile and desktop fit. Run lint, typecheck, unit, browser, data and build checks; document evidence.

Review focus: duplicate Play/skip/transition events; reload during preview and terminal recap; leaving a screen with timers running; group losses that do not eliminate; commentary map boundaries and future-round spoilers.

Implementation proceeds in the existing workspace because the requested changes build on substantial uncommitted work. No deployment, dependency changes or balance changes.

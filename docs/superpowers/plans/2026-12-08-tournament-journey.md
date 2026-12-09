# Tournament Journey presentation plan

Authority: `note.md` (the requested notes file). Reuse existing React, CSS,
portrait/logo/map components and recorded commentary. Work in place because
the requested UI and its dependencies include extensive uncommitted owner work.

1. Update browser regression coverage for compact default summaries, the
   Journey/series/map expansion hierarchy, mutual exclusion and reset behavior,
   persisted rosters/commentary, neutral legacy maps, and generated-name cleanup.
   Run targeted tests before implementation and confirm the missing behavior.
2. Replace MatchHistory with presentation-only React state and accessible
   buttons. Reuse BroadcastRoster with compact Journey styles. Reuse local map
   artwork for optional persisted map IDs; absent assignments stay neutral.
   Use series opponent IDs and series-local map indices for stable panel IDs.
3. Remove generated labels from UI and accessibility text; retain all engine
   labels and IDs for save compatibility. Keep share text and gameplay unchanged.
4. Verify dynamic full-width equal map columns for 2/3/4/5 played maps, matching
   heights, mobile wrapping, keyboard operation and debug visibility. Run lint,
   typecheck, unit tests, all E2E tests, prepared-data validation and build.
   Record actual results in `docs/qa/tournament-journey.md`.

Review focus: collapsing a parent clears descendants; a commentary-free map
cannot open a panel; only recorded commentary is shown in round order; legacy
maps never receive invented assignments; expansion and debug toggles leave the
save unchanged. Balance simulations need no rerun for this presentation change.

Review correction: current playback's fixed display assignments were never
persisted. Store that same sequence on newly prepared series only, with no RNG
draws or simulation changes; read it in both playback and history. Older saves
remain unassigned and accepted unchanged. Add an actual final-play-through E2E
and a simulation/RNG parity plus legacy-restore unit check (both observed RED).

# Compact broadcast dashboard implementation plan

**Goal:** Implement the current `note.md` in the existing dirty workspace.

**Architecture:** Reuse saved rounds, tactical calls, logos and canonical team power. Project four non-routine highlights per semifinal map and five per final map, ranked by impact then round and shown chronologically. Keep saved broadcast validation and gameplay untouched. Replace the match presentation in React and scoped CSS; no new dependencies.

**Authority:** Current note supersedes the older three-highlight cap, dense broadcast feed, slow round timers and automatic terminal navigation. Preserve the existing draft-first formula and v1.4 saves.

- [x] Add regression tests for highlight caps, meaningful events, concise wording, chronological projection, 175/3500 ms timing and outcome/ledger independence. Observe failures, then implement the pure projection and delay helper.
- [x] Replace the match layout with a compact heading/progress strip, 55/45 desktop columns, opponent/user five-card rows, always-visible powers/band, scoreboard, completed maps, generic current-map placeholder, fixed commentary card and compact tournament record. Keep explicit Advance disabled during animation and enabled on all completed series; Skip Simulation reveals immediately.
- [x] Update browser expectations and add 1440×900 fit, mobile sticky actions, highlight hold/refresh/skip, map persistence and keyboard Advance checks. Preserve exact seeded share assertions and champion-only MVP.
- [x] Run unit tests, lint, typecheck, production build, prepared-data validation and production browser tests. Inspect desktop/mobile screenshots; record evidence and limitations. No balance rerun is needed if outcomes/RNG are unchanged; verify that invariant in tests.

Review focus: old broadcasts remain loadable; no future map/score spoilers; long handles and team provenance; mobile bottom safe area; terminal series wait for explicit Advance.

Implementation record: 143 unit tests passed. Initial projection regressions failed before implementation. Review prompted two browser regressions: short desktop content overflow and mobile handle truncation; both reproduced before CSS fixes and now pass. Full playback verifies every shown score, highlight order, map persistence and frozen series/RNG. See `docs/qa/broadcast-dashboard.md` for final command evidence.

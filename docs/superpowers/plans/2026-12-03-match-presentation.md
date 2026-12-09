# Match presentation implementation plan

**Goal:** Implement the current `note.md` within the existing React/Vite game, preserving uncommitted work.

**Architecture:** Keep simulation, RNG consumption, saves, scores and MVP rules intact. Derive commentary from frozen round events; use local React state and CSS for presentation. No dependencies or external portrait requests.

**Authority:** Current `note.md` overrides the older three-highlight cap and immediate new draft on Play again. Default interpretation: five commentaries per late-stage map, with a majority for that map's winner. Use recorded routine contributions when needed to provide five truthful comments; do not fabricate non-routine events. Last comment occurs two or three rounds before the map finishes. Groups/QF retain their commentary gate.

- [x] Add deterministic commentary tests for five events, winner majority, spacing, sweeps, overtime, chronology, no mutation or RNG changes. Implement a pure constrained chronological selection over recorded rounds.
- [x] Add browser regressions for debug switch, portrait placeholders, timed reroll lock, two-column match layout, automatic terminal navigation, reload/Skip/reduced motion and home reset. Keep seeded score/share assertions.
- [x] Add shared local portrait and debug strength components; render debug values to two decimals, off by default. Animate initial/new offers and rerolls for 1.2 seconds (reduced motion immediate); disable interaction during the reveal. Keep committed offers on reload.
- [x] Stack opponent then user roster in the left match column; put score, current-round progress and commentary in the taller right column. Stack at mobile sizes. Label and style both commentary sides explicitly.
- [x] Auto-advance only completed terminal series after a short result pause; reduced motion navigates immediately; normal playback and Skip retain a 1.4-second series result pause. Play again clears the completed run/save and returns to home; explicit Play starts a new seed.
- [x] Run full unit/E2E suites, lint, typecheck, build and prepared-data validation; visually inspect desktop/mobile match and result views; record evidence in QA docs. Existing measured balance remains applicable because simulation is unchanged.

Review focus: no future spoilers, commentary quotas on lopsided maps, repeated clicks during rolls, home reset surviving refresh, null ratings, 360px overflow, keyboard focus and live reduced-motion changes.

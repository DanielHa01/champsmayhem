# Codex prompts: UI overhaul in four phases

## Before Phase 1
1. Work on a new branch.
2. Copy the new `styles.css` to `src/styles.css`. If yours has changed since you shared it, merge instead of overwriting.
3. Put `DESIGN_SYSTEM.md` and `UI_MAP.md` in the repo root.
4. Add the block below to `AGENTS.md`, then commit.

Run one phase per Codex task. Review and commit before starting the next.

## Standing rules (for AGENTS.md)

```
## UI overhaul rules
Read DESIGN_SYSTEM.md and UI_MAP.md before editing.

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
```

## Phase 1: Theme and layout shell

```
Phase 1 of 4: theme and layout shell.
Files: src/styles.css, src/components/Players.css, src/features/features.css,
and in src/App.tsx only the header, navigation, footer, Home, Mark and Trophy markup.

1. src/styles.css already holds the new @theme tokens. Treat it as the source of truth.
2. In Players.css and features.css, replace hard-coded colors and font families with those
   tokens. Keep layout and portrait camera/fade variables unchanged.
3. Find rules in those two files that override the new styles.css (cascade or specificity)
   and resolve them in favor of DESIGN_SYSTEM.md.
4. Restyle the shell and home screen, including the mobile menu.
5. Recolor the Mark and Trophy SVGs with the tokens. Keep their geometry.

Check at 390px, 768px and 1440px wide: no horizontal scroll, menu opens and closes,
keyboard focus is visible.
```

## Phase 2: Draft and roster

```
Phase 2 of 4: draft board and roster.
Files: src/components/Players.tsx, src/components/Players.css, src/styles.css,
and in src/App.tsx only Draft, TeamOffer, TeamOfferSkeleton, RosterStrip,
RosterTable and Review.

1. Apply the design system to team cards, player rows, the picker, slot choices,
   roster slots and the review screen.
2. Cover every state: loading skeleton, hover, focus, selected, unavailable, empty,
   locked, MVP and Flex.
3. Make draft cards more compact so the roster is visible sooner on a 1440x900 screen.
   Do not change portrait framing data.
4. Keep role="button" on team offers: focus logic depends on it.

Check: draft five players with mouse and with keyboard only, use a reroll, start a run.
```

## Phase 3: Match HUD and results

```
Phase 3 of 4: match screen and results.
Files: src/components/Maps.tsx, src/features/Sharing.tsx, src/features/ResultExport.tsx,
src/styles.css, src/features/features.css, and in src/App.tsx only Tournament,
TournamentProgress, BroadcastRoster, MatchRoster, Results and MatchHistory.

1. Style the stage ladder, scoreboard, map cards, commentary, speed/skip controls,
   result screen and tournament journey.
2. Mint means your team and wins, violet means opponent and losses, coral means actions.
   Keep text labels alongside color.
3. In ResultExport.tsx change only canvas colors and fonts. Keep 1200x675, the camera
   geometry and the data drawn. Canvas cannot read CSS variables directly, so use the hex
   values from DESIGN_SYSTEM.md. Make sure web fonts are loaded before drawing, with
   fallbacks if loading fails. This font wait is the only async change allowed.
4. Do not change playback timing.

Check: play one series manually, one with auto play, one with Skip; test reduced motion;
open the journey; copy a result and download the PNG.
```

## Phase 4: Menus, dialogs and polish

```
Phase 4 of 4: secondary screens, dialogs and consistency pass.
Files: src/features/Experience.tsx, Progression.tsx, Feedback.tsx, features.css,
src/styles.css, and in src/App.tsx only Help, Credits, the restart dialog, notices,
unlock notices and save-error markup.

1. Apply the design system to settings, tutorial, achievements, Hall of Fame,
   history import/export/delete, feedback, help, credits, dialogs and notices.
2. Then audit all CSS: leftover hex values or old fonts, text under 0.625rem,
   touch targets under 44px, clipped focus rings, unused duplicate rules.
   Delete a rule only after searching the source confirms nothing uses it.

Check: each screen at 390px and 1440px, dialogs by keyboard (Tab, Escape),
and that existing saved history still loads.
```

## After each phase
Run `git diff --stat`. Nothing in the “Never edit” list should appear. In `App.tsx`, scan the diff for changes to `dispatch`, `use…` hooks or conditions.

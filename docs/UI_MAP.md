# UI map

Scope: the 21 files in `src/` outside `engine/` and `dev/`, inspected as currently written. Tests and engine implementations were not inspected. For non-components, “inputs” lists function arguments, context values or data shape instead of props. Reducer connections below describe UI call sites, not verified engine transitions.

## State ownership

`App.tsx` contains the only `useReducer` in this scope:

```ts
const [run, baseDispatch] = useReducer(commitRun, initial);
// UI RunAction -> reduceRun(run, action, data) -> baseDispatch({ base: run, next })
```

`run` is the active `RunState | null`. Pages, settings, tutorial/menu/dialog visibility, archive, viewed historical run, notices and errors use separate `useState`. Picker selection, loading animations, collection filters and journey disclosures are also local state. Viewing archived results does not replace the active reducer run.

## File inventory

All paths below are relative to `src/`. “Read” means props or helper inputs derived from a run; only `App.tsx` dispatches reducer actions.

| File | Role | Main props / inputs | Reducer state / actions touched |
|---|---|---|---|
| `App.tsx` | App shell, navigation, home, draft/picker, review, tournament broadcast, results, help/credits; persistence and feature wiring. | `data`, `initial`, `initialSaveError`, `initialStorageWarning`, optional `initialProgress`, `initialProgressError`. Internal screen props below. | Owns `run`; reads draft, tournament, result and replay identity fields. Dispatches draft/start/playback actions, prepared opponent/series actions and `{ base, next }` commits; see action map. |
| `main.tsx` | Loads prepared JSON, restores saved run, decodes history, mounts App or startup error UI; contains the editor-mode entry branch. | No props; supplies App’s bootstrap props. | Supplies restored `initial`; checks old save keys and persists no reducer actions. Engine loader/validator calls are treated as external interfaces. |
| `styles.css` | Tailwind import, theme, base controls, app/screens, draft skeletons, broadcast/map/journey layouts, responsive and reduced-motion rules. | None; DOM classes/attributes. | None. Styles rendered states only. |
| `components/Maps.tsx` | `MapPreview`, `MapScoreCard`, `JourneyMapCard`; map artwork, live/final scores and commentary disclosure control. | `mapId`, `index`; score card: `score`, `status`, `round`, `seriesComplete`; journey: `map`, `expanded`, `commentaryPanelId`, `onToggle`. | Reads supplied map/score projections from current series or history. `onToggle` changes local disclosure state in App; no actions. |
| `components/Players.tsx` | Shared portraits, role symbols, draft/list/slot/roster cards, Flex/MVP badges and debug strengths. | Cards: `card`, `slot`, `variant`, `mvp`; draft: `selected`, `onSelect`; list: `unavailable`; portrait: `loading`, `watermark`; team strength: `roster`, `data`. | Reads supplied roster/card/MVP projections. `onSelect` changes Draft’s local selection only; locking is in App. Uses `DebugContext` and `PortraitPreviewContext`; no dispatch. |
| `components/Players.css` | Card densities, portrait camera/fade/watermarks, empty/locked/selected/MVP states and responsive roster grids. | None; card classes, `data-density`, portrait CSS variables. | None. |
| `components/portrait-presentation.ts` | Portrait camera geometry, reference transforms, fallback framing and team-watermark treatments; shared by cards and export. | `framePortrait(metadata?, override?)`; exports framing/presentation dictionaries and types. | None. |
| `components/portrait-framing.json` | Per-card image dimensions, subject/face/eye measurements and optional reference camera transforms. | Dictionary keyed by historical card ID. | None; presentation metadata. |
| `components/portrait-presentation.json` | Per-card visual corrections such as scale, offsets, anchors and fade height. | Dictionary keyed by historical card ID. | None; presentation overrides. |
| `features/Experience.tsx` | Speed selector, settings panel and four-step tutorial dialog. | `SpeedControl`: context only; settings: `onTutorial`, `onFeedback`; tutorial: `onDone`. | No direct run reads/actions. Updates settings through context and tutorial step locally; App’s Tournament uses speed to time `REVEAL` or dispatch `SKIP`. |
| `features/settings.ts` | Versioned settings parsing/defaults, speed delay helper and `ExperienceContext`. | `parseSettings(raw)`, `speedDelay(delay, speed)`; context `{ settings, update }`. | None; settings live separately from reducer state under `cm:settings`. |
| `features/audio.ts` | Existing Web Audio cue manager; configuration, interaction unlock, event deduplication and stop. | `configure(enabled, volume)`, `play(event, key)`, `unlock()`, `stop()`; optional context factory. | No run access or dispatch. App supplies keys from seed/RNG/ordinal and triggers cues after actions or result/achievement effects. |
| `features/Progression.tsx` | Achievements, filtered Hall of Fame/card details and history import/export/delete UI. | Achievements: `progress`; collection: `data`, `progress`, `runs`, `onRun`; archive: `store`, `onRun`, `onImport`, `onDelete`. | Reads archived `status`, `seed`, `history` and derived collection/unlocks. No dispatch; deleting a matching completed active save invokes an App callback that clears `run`. Filters/dialogs/busy state are local. |
| `features/progression.ts` | Archive types, deterministic run IDs, completed-run collection/achievement reduction and validated history merging. | `runId(run)`, `addCompletedRun(store, run, data, completedAt, dateEstimated?)`, `rebuildProgress(entries, data)`, `importProgress(raw, current, data)`. | Reads `fingerprint`, `seed`, `rngState`, `roster`, `status`, `history`, `error`, `mvpCardId`, `rerolls`, `groupLosses`. Creates archived copies with `screen: 'results'`, `recap: false`; never mutates or dispatches active run. Archive key: `cm:progress`. |
| `features/achievements.ts` | Eighteen achievement definitions and category/condition types. | Definition fields: ID, name, description, icon, category, condition, optional target. | None; `progression.ts` evaluates conditions and App/results display unlocks. |
| `features/storage.ts` | Native gzip/base64 history encoding, plain JSON fallback and decoding. | `encodeProgress(raw)`, `decodeProgress(raw)`. | None; serializes archive strings, not active reducer updates. |
| `features/Sharing.tsx` | Copy result, clipboard fallback, PNG download/native sharing and Play Again control. | `run`, `data`, `onRestart`. | Reads `seed` for filenames; passes run to `shareText` and export. No dispatch; `onRestart` delegates to App’s clear/return-home or archived-result restart handling. Status/busy/cache/fallback are local. |
| `features/ResultExport.tsx` | Hidden 1200×675 canvas and PNG renderer using local portraits/logos and shared camera geometry. | `ResultExport`: `run`, `data`, `ref` exposing `image()`; renderer: `canvas`, `run`, `data`. | Reads `status`, `roster`, `mvpCardId`, `history`, `groupWins`, `groupLosses`. Rejects active runs and displays MVP only for champions. No actions. |
| `features/Feedback.tsx` | Feedback form, optional diagnostics preview, report copy and configured issue/form link. | `data`, nullable `run`, `screen`. | Reads `seed` and run identity through `runId`; screen comes from App. No actions; fields and messages are local state. |
| `features/feedback.ts` | Feedback categories, text report formatting and HTTPS destination normalization. | `feedbackReport(input)` with category/description/contact/player ID/optional diagnostics; `feedbackDestination(raw)`. | None. |
| `features/features.css` | Settings/tutorial, achievements, collection/history, feedback, notifications, mobile navigation, sticky controls and touch/focus layouts. | None; feature classes/attributes. | None. |

## App screen and action map

These components are defined inside `App.tsx`, rather than in separate screen files.

| Component / flow | Main props | Run reads and dispatched actions |
|---|---|---|
| `Home` | `data`, `run`, `onPlay`, `onHelp` | Run presence selects Play/Resume. Resume changes local page; fresh Play commits `createRun(...)` through `baseDispatch`. |
| `Draft` / `TeamOffer` | Draft: `run`, `data`, `dispatch`; offer: `id`, `data`, `run`, `onOpen`. | Reads `roster`, `offers`, `selectedTeamId`, `rerolls`. Sends `CHOOSE_TEAM { teamId }`, `REROLL { offersKey }`, `PICK { cardId, slot, pick }`. Card and slot selections remain local until Lock. |
| `Review` | `run`, `data`, `dispatch` | Reads `roster`, `rerolls`; sends `START_TOURNAMENT { autoPlay: false/true }`. |
| Opponent preparation effect | App’s `run`, `data`, local `page` | Checks `screen`, `status`, `currentSeries`, `pendingOpponent`, `recap`, `error`; dispatches `prepareOpponentAction(run, data)` once per eligible run reference. |
| `Tournament` / `TournamentProgress` | Tournament: `run`, `data`, `dispatch`, `onSimulate`; progress: `run`, `stage`. | Reads `roster`, `stage`, group W/L, `ordinal`, `history`, `pendingOpponent`, `currentSeries`, `revealed`, `recap`, `autoPlay`, `status`, `error`. Play/auto-play invokes `prepareSeriesAction(run, data)` via App. Timers send `REVEAL { ordinal }`, `COMPLETE_SERIES { ordinal }`, `ADVANCE { ordinal }`; Skip/instant/reduced motion sends `SKIP`. |
| `Results` / `MatchHistory` | Results: `run`, `data`, `onRestart`, `progress`; history: `history`, `data`. | Reads `status`, `roster`, `rerolls`, `history`, champion `mvpCardId` and run identity for awards. Journey expansion is local; sharing delegates to `Sharing`. No direct actions. |
| Restart / Play Again / archive deletion | App callbacks | Confirmed start commits `{ base: run, next: createRun(...) }`. Play Again clears save and commits `{ base: run, next: null }`; deleting the archived run matching the completed active run also commits `next: null`. |
| `Help` / `Credits` | Help: `onBack`, `onReplay`; credits: `data`, `onBack`. | No run reads/actions; callbacks change local navigation/tutorial state. |

Prepared action builders are documented by their UI-visible names because their engine implementations are outside this inspection. `COMMIT_SERIES` is also explicitly observed by App’s dispatch wrapper for match-start audio. App writes non-null committed runs to `SAVE_KEY`; completed runs feed the separate archive, and `viewedRun.run` feeds historical results without replacing `run`.

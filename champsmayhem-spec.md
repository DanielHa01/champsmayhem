# Champs Mayhem — Product & Technical Specification

**Version:** 1.3  
**Date:** 2026-12-03  
**Status:** Playable implementation with the authorized pre-release extension; automated verification recorded in `docs/qa/pre-release.md`.

**Agent contract:** `AGENTS.md` is the execution and verification contract for this specification. Do not expand scope or change locked decisions without owner approval.

## 1. Product goal

Champs Mayhem is an independent, free-to-play browser game inspired by the draft-and-tournament loop of LoLdle Worlds Mayhem. Draft five historical professional VALORANT players into four unique core role slots and one Flex slot from Champions main events, then guide the roster through a simulated championship run. It is a short replayable game, not a full esports manager, prediction service, fantasy league with prizes, or FPS simulator.

- Audience: VCT fans who know players, teams and past Champions tournaments.
- Target session: 2–5 minutes; no login, install or tutorial required.
- Victory: win the Grand Final. A loss in a knockout round ends the run.
- Primary design principle: player knowledge and composition should matter, but even strong teams can lose.

### MVP scope

| In | Out (later or never) |
|---|---|
| Champions 2021–2026 player and team cards | Masters, regional leagues, qualifiers and regular-season stats |
| Unlimited five-pick locked-role drafts, three shared rerolls | Daily challenge, accounts, leaderboard, multiplayer |
| Four locked core roles + one Flex slot, historical player ratings | Manual agent assignments, IGL scoring, chemistry from nationality |
| Group qualification, quarters, semis, BO5 final; freshly drafted fantasy opponents | Full 16-team bracket and double-elimination playoffs |
| Simulated map scores, temporary player form, round impact, semifinal/final highlights and champion-only tournament MVP | Full round economy, player KDA simulation, manual map vetoes |
| Local progress, text sharing, restart | Backend, database server, live data requests, monetization |

## 2. Core flow

```mermaid
flowchart TD
  A[Start run] --> B[Roll three historical teams]
  B --> C[Choose eligible player and lock slot]
  B -->|Reroll available| B
  C --> D{All five slots filled?}
  D -->|No| B
  D -->|Yes| E[Review roster]
  E --> F[Group stage BO3: two wins to qualify]
  F -->|Two losses| X[Eliminated]
  F -->|Two wins| G[Quarterfinal BO3]
  G -->|Win| H[Semifinal BO3]
  H -->|Win| I[Grand Final BO5]
  G -->|Loss| X
  H -->|Loss| X
  I -->|Loss| X
  I -->|Win| Y[Champions]
  X --> Z[Results / Share / Play again]
  Y --> Z
```

## 3. Draft mechanics — locked roles

### 3.1 Roster slots

A complete roster must contain exactly five distinct players, assigned to exactly one of each of these slots:

| Slot | Eligibility |
|---|---|
| Duelist | Historical primary role is Duelist |
| Initiator | Historical primary role is Initiator |
| Controller | Historical primary role is Controller |
| Sentinel | Historical primary role is Sentinel |
| Flex | Historical agent usage qualifies as multi-role under section 4.2 |

A player's primary role is fixed for that historical card. Flex is a game-specific roster slot, not a fifth VALORANT agent class. A Flex-qualified player can fill their primary role OR the Flex slot, but never both. A non-Flex player cannot fill Flex. Core slots cannot be filled using a secondary role in the MVP. Each slot locks immediately when the user confirms a pick; no swapping, releasing or reassigning players afterward. Picks may be made in any slot order.

### 3.2 Pick and reroll flow

1. Start a new run with a fresh seed, five empty slots and three shared rerolls.
2. Reveal three distinct historical **team versions** sampled uniformly from eligible versions. A team version is a team at one Champions edition. An offered team must have at least one legal pick that preserves a path to filling all remaining slots.
3. Each team card shows its entire participating roster, event year, player handles, primary roles and Flex badges. Grey out every unavailable player name/role (do not remove their row from the team preview). Include a lock icon and a short reason: role filled, Flex filled, already drafted, insufficient data or would block completion. Show an eligible-player count. Greyed rows are non-interactive; use a text label as well as color.
4. Clicking a team opens its player selection screen. Show only players with at least one legal slot, and only legal slot options. Unavailable players do not appear on this screen. Returning to team selection before confirmation is free. Ratings are hidden until roster review by default.
5. If one slot is legal, auto-select that slot and show it before confirmation. If both primary and Flex are legal, auto-select the primary role while allowing the user to choose Flex before confirmation (owner update, 2026-12-17). A primary role that would block roster completion is not legal; select Flex when it is the only legal slot. Confirming locks that slot and player, advances exactly one round and regenerates offers. The same stable `player_id` cannot be selected again from any year or team.
6. Reroll replaces all current offers, costs one shared reroll, and never changes locked slots. If at least three alternative eligible versions exist, exclude all current offers; otherwise prefer alternatives and allow overlap to fill the remaining offers. Disable reroll if no different offer set is possible. No reroll after the fifth pick.
7. When all five slots are filled, reveal historical ratings and overall power. Start tournament only from a valid complete roster.

A team version may reappear later. Choosing multiple historical teammates is legal. A historical team with fewer than five participating cards may still be a draft offer. Historical teams are only draft-offer containers and sources of card metadata; they are never tournament opponent lineups.

### 3.3 Role-lock example

Illustrative roster after locking a Duelist; names and roles below are fictional.

| Team preview row | Primary role | Flex qualified? | Status if Duelist locked, Flex open |
|---|---|---|---|
| Player A | Duelist | No | Greyed out — Duelist filled |
| Player B | Duelist | Yes | Available — Flex only |
| Player C | Initiator | No | Available — Initiator |
| Player D | Controller | No | Available — Controller |
| Player E | Sentinel | No | Available — Sentinel |

The player selection screen contains B, C, D and E only. If Player B is chosen for Flex, their original historical role remains Duelist, but their assigned roster slot is Flex. Once Flex is locked, any other Flex-qualified Duelist is unavailable as well. A Flex-qualified Controller can still fill an open Controller slot. If a different card for Player A exists in a later year, it is also unavailable because the stable player ID has already been picked.

### 3.4 Eligibility and dead-end prevention

Use a single pure eligibility function for team previews, player selection, offer generation and reducer validation. A slot is legal if it is empty, the card is data-eligible, its stable player ID has not been used, it qualifies for the slot, and confirming it leaves a feasible completion. For feasibility, build a bipartite graph of remaining empty slots versus unused stable player IDs across the entire eligible dataset (an edge exists if any card for that ID qualifies). Check that a distinct ID can be assigned to every remaining slot via a small backtracking or matching search. This is necessary because one player may have several historical versions and may be both core- and Flex-eligible. A player must not count twice.

```ts
type DraftSlot = Role | 'flex';
type Roster = Record<DraftSlot, string | null>; // card IDs
// derive legal slots from card, roster, and dataset
getLegalSlots(card, roster, dataset): DraftSlot[]
// validate completion over distinct stable player IDs
canCompleteRoster(roster, dataset): boolean
// generate offers from teams with at least one legal card/slot pair
getEligibleTeams(roster, dataset): TeamVersion[]
```

Use one eligibility result for both UI surfaces: a player with no legal slot is grey on the team card and absent from the picker. All accepted picks must be validated again in the reducer. If only one or two eligible team versions remain, show that many instead of padding with unavailable teams; if zero remain, report a data/state error and offer restart. Never charge a reroll for a no-op. Validate that a complete five-slot assignment exists before enabling Play, and test edge cases where the last Flex candidate shares a stable ID with a core candidate.

## 4. Game dataset

The game consumes a versioned static `champions.json` containing historical player cards and team versions from Champions main events 2021–2026. Treat this prepared JSON as the runtime input. A player card represents one player, team and event year; the stable `player_id` identifies the same person across cards. No live requests are needed.

### 4.1 Runtime data contract

The following interfaces describe the fields used by the game. Additional metadata in the JSON can be ignored. Null values remain null; do not treat missing power or statistics as zero. Use the exported `overall_rating` as player Power, not `stats.rating`. Do not recompute historical ratings. Use `draft_eligible` and known primary roles to restrict candidates. Legacy historical lineup metadata is not used to generate opponents.

```ts
type Role = 'duelist' | 'initiator' | 'controller' | 'sentinel';
type Stat = 'rating' | 'acs' | 'adr' | 'kast' | 'kills' | 'deaths' |
  'assists' | 'first_kills' | 'first_deaths';
type Rate = 'kpr' | 'dpr' | 'apr' | 'fkpr' | 'fdpr';
interface PlayerCard {
  id: string;                 // champions-YEAR:TEAM_ID:PLAYER_ID
  player_id: string;          // stable across tournaments
  handle: string;
  team_version_id: string;
  team_id: string;
  team_name: string;
  year: number;
  maps_played: number;
  rounds_played: number;
  agents: Record<string, number>; // agent name -> rounds played
  role_shares: Partial<Record<Role, number>>;
  primary_role: Role | 'unknown';
  stats: Record<Stat | Rate, number | null>;
  coverage_rounds: Record<Stat, number>;
  overall_rating: number | null; // calculated game player Power
  draft_eligible: boolean;
}
interface TeamVersion {
  id: string;
  team_id: string;
  name: string;
  year: number;
  player_card_ids: string[];
  lineup_ids: string[];       // legacy historical-lineup metadata; NOT used in tournament
  opponent_eligible: boolean; // legacy export field; ignored by opponent generator
}
interface Dataset {
  schema_version: 1;
  rating_version: string;
  data_version: string;
  years: number[];
  cards: PlayerCard[];
  team_versions: TeamVersion[];
}
```

### 4.2 Role and Flex eligibility

The four core roles use the existing `primary_role` derived from the Champions event's round-weighted agent usage. For a card to qualify for the Flex slot, at least two different core roles must each account for >=20% of **all** played rounds, and >=80% of all rounds must be mapped to known agent roles. The card must also meet the ordinary draft eligibility criteria. Use the exported `role_shares` values consistently across the game. This is an initial game-design threshold, not a factual label or an official VCT designation. Unknown agent usage must not be counted as a second role. Playing two different agents in the same class does not qualify as Flex.

Examples: 70% Duelist / 30% Initiator qualifies as Duelist + Flex; 90% Duelist / 10% Initiator qualifies as Duelist only; 50% Controller / 50% unknown does not qualify for Flex. Historical roles can differ by year; preserve primary role on the card even when a card is drafted into Flex. Keep the same OVR for either slot in MVP. Derive `flexEligible` and `eligibleSlots` via a pure TypeScript function shared by all draft components. Inspect the number of candidates and full-roster feasibility for every dataset release; adjust thresholds only in a versioned balance change if the pool is too narrow. No manual per-player overrides initially.

### 4.3 Runtime validation

Validate dataset and rating versions, unique card/team IDs, valid team references, player IDs, years, finite eligible power values in the 65–99 range, role shares, and sufficient distinct eligible identities for all five slots. Confirm each supported edition is represented. Reject invalid or incompatible data with a clear error; do not silently invent cards. Verify a legal roster above the final opponent ceiling and test opponent-band feasibility for representative completed user drafts. Use deterministic test fixtures for edge cases.

## 5. Composition and team strength

Composition is a hard drafting rule, not a post-draft bonus or penalty. A user roster cannot proceed unless Duelist, Initiator, Controller, Sentinel and Flex each have one legal, distinct locked player. Flex uses the same OVR as the card's historical primary role; do not add artificial bonus points for filling a required slot.

Calculate the same numerical power function for the user and randomly drafted opponents:

1. `base = mean(OVR of five cards)`.
2. `weak_link_penalty = 0.25 * max(0, base - minOVR - 8)`.
3. `power = base - weak_link_penalty`.

Use the shared team-power function for both user and opponents. Preserve exact stage-band boundaries; validate the underlying adjusted power before accepting an opponent. Identical input cards must yield identical power for both sides.

No additional chemistry, IGL, role-coverage or region modifiers in MVP. Opponents obey the same five-slot eligibility and unique stable-player rules as the user. Their cards are drawn from the eligible Champions pool, not historical starting lineups. Show mean OVR and adjusted power separately; review shows all five assigned slots and historical roles.

## 6. Tournament progression

### 6.1 Format

This is intentionally a short Champions-inspired ladder with single-elimination playoffs, designed to retain the quick Worlds Mayhem loop.

| Stage | Format | Pass | Fail |
|---|---|---|---|
| Group opener | BO3 | Group record +1 win | Group record +1 loss |
| Group second match | BO3 | Qualify if 2 wins | Eliminated if 2 losses |
| Group decider (only at 1–1) | BO3 | Qualify 2–1 | Eliminated 1–2 |
| Quarterfinal | BO3 | Semifinal | Eliminated |
| Semifinal | BO3 | Grand Final | Eliminated |
| Grand Final | BO5 | Champions | Runner-up |

Five to six series on a winning run. A progress ladder shows the user's path, not a fictional full bracket. Each series is explicitly started with a button, with a skip-animation option. No roster changes or rerolls after the draft.

### 6.2 Random fantasy opponent drafting

Each **series** (not each map or in-game round) has one freshly generated opponent roster. Opponents are fantasy teams with players from any Champions year or historical team. Historical team identities are provenance only; never select an existing `team_version` as an opponent or use `lineup_ids` or `opponent_eligible` to construct/filter the pool.

#### Fixed stage power bands (inclusive)

| Stage | Minimum adjusted power | Maximum adjusted power |
|---|---:|---:|
| Group opener | 76.0 | 80.0 |
| Group second match | 76.0 | 80.0 |
| Group decider | 76.0 | 80.0 |
| Quarterfinal | 80.0 | 84.0 |
| Semifinal | 84.0 | 87.0 |
| Grand Final | 88.0 | 90.0 |

These are absolute adjusted team power values, not percentiles, not average OVR targets and not individual player caps. **90.0 is a hard global opponent ceiling**, including the final. Do not choose the strongest possible draft, scale the opponent to the user's rating, or increase the band for a strong user. Verify the full dataset contains at least one legal roster with adjusted power strictly above 90.0: this guarantees every permitted opponent is weaker than the strongest draftable roster. If the witness cannot be found, report a balance/data QA blocker; do not silently redefine the bands or rating formula.

#### Available player pool and composition

- Start from all cards with `draft_eligible = true`, finite `overall_rating` and valid eligible slots (same core/Flex classification as the user). Mixed years and teams are allowed.
- Exclude the user's five stable `player_id`s, including every other historical version of those players. No mirror matches. This is a baseline availability decision; it can be changed only with owner approval.
- Fill Duelist, Initiator, Controller, Sentinel and Flex exactly once. Never repeat a stable player ID within an opponent, even from a different edition. A Flex-qualified player can fill their primary slot or Flex only; do not use a secondary role as a core slot.
- Prior opponents' players may reappear in later matches, but the same set of five stable player IDs may not repeat in a run (different years/slots alone do not make it a new opponent). This avoids exhausting the pool while maintaining variety.
- Assign a synthetic ID from the run and series ordinal and a neutral label such as `Challenger 1`, `Challenger 2`; never misrepresent a fantasy roster as an actual VCT team. Show each card's historical team and year.

#### Opponent generator

Implement a pure TypeScript function called once before each new series begins. It runs locally in the browser from the static JSON; no API or server. Reuse the canonical slot eligibility and team power functions rather than duplicating rating calculations.

1. Obtain the stage's fixed band; prepare stable-sorted eligible candidate lists for each slot after excluding user identities.
2. Use the seeded PRNG to randomly assemble a valid five-slot roster, selecting without replacement by stable identity. Prefer filling constrained slots first. Reject a partial draft when no completion is possible; reject complete rosters outside the inclusive band or with a previously used five-ID signature. Do not bias toward highest-rated cards or require all five individual ratings to be within the team band.
3. Try up to 2,048 randomized attempts; if no match, run a bounded, seeded-order backtracking search (up to 250,000 candidate visits) over the eligible slots. Prune branches using conservative lower/upper bounds on adjusted team power and empty slot pools. Search only valid distinct-player combinations; exact band acceptance uses the shared power function from section 5. A search limit is not proof of infeasibility.
4. Return only a legal in-band roster, or a typed failure (`no_in_band_roster` after exhaustive search or `search_budget_exhausted` if capped). Never widen the band, pick the closest out-of-band team, exceed 90.0, synthesize new cards, use historical lineups or silently turn an error into a loss. Show a recoverable data/generation error and allow confirmed restart; log stage, seed, pool counts and search attempts. QA must demonstrate normal runs do not hit this error. Avoid unbounded loops and keep search off render; profile browser latency and split work/yield only if needed.
5. Commit generated opponent ID, slot-to-card-ID roster, stable-ID signature, power, band, RNG state and already-simulated series result to run state **before** animation. Advance match ordinal exactly once. Refresh, Skip and duplicate clicks must never redraft or reroll a match. Do not generate future opponents before their stage begins.

Engine interface: `draftOpponent(stage, candidates, userIds, facedSignatures, rng): DraftResult`. The candidate adapter must derive `eligibleSlots` using the existing shared eligibility rule (including draft eligibility). The function accepts already-validated cards. Use the shared exact team-power helper for both sides.

#### Opponent QA and difficulty

- Validate every generated roster's five slots, stable-ID uniqueness, user exclusions, signature novelty and underlying adjusted power against its stage band. Test exact boundaries (88.0 and 90.0 accepted for final; any underlying adjusted power above 90.0 rejected).
- Test deterministic replay, RNG consumption, fallback, narrow/empty bands, no-Flex and duplicate-identity pools, exhausted signatures and no-solution/search-budget failures. 
- Test at least 10,000 seeded simulated runs on representative synthetic fixtures and the prepared game dataset; exercise group deciders and all later bands even when a trial loses early. Report diversity, observed min/max power, retry distribution, failure count, latency, stage pass rates and championship rates by user strength. Test high-rated user drafts and prove the final never exceeds 90.0.
- Aim for a forgiving opening and a challenging but winnable final. Good drafts around 88–90 should have a meaningful championship chance; exceptional drafts should be rewarded, not punished with adaptive opponents. Tune only with owner approval. No claimed balance result until measured with the prepared dataset.

## 7. Simulation engine

The game is a fictional historical cross-era simulation. No map-specific statistics, real map pool, economy or KDA simulator is needed. Use generic Map 1, Map 2, etc. Worlds Mayhem is the UX inspiration; the following simulation and MVP mechanics are original to Champs Mayhem.

### 7.1 Base power and temporary map form

Both teams use the base power from §5. Opponent bands and the 90.0 ceiling apply to **base** power only. Never change a card's exported `overall_rating`, base team power, band, or roster in response to a score or the user's power. Temporary effective map power can exceed 90.0 or the card rating range; this is not a band violation.

For every played map, independently sample a form modifier for each of the ten players (canonical order: user D/I/C/S/F, then opponent D/I/C/S/F). Use the seeded PRNG:

```ts
form = sampleForm(rng); // independent uniform draw from -8 to +8
playerEffective = overallRating + form;
mapPower = baseTeamPower + mean(fiveForms);
roundWinProbability = 1 / (1 + Math.exp(-(userMapPower - opponentMapPower) / 32));
```

A larger power deficit lowers probability continuously; no extra upset roll, rubber-banding, pity bonus, automatic wins, or scripted losses. Form applies symmetrically, stays fixed for one map, and is resampled only when a new map is played. No additional momentum or fatigue mechanics in this release. Keep static power displayed as Power; do not confuse it with hidden temporary form.

### 7.2 Round and series outcomes

For each round sample one RNG value; user wins when `rng() < roundWinProbability`, otherwise opponent wins. Increment the winner's score, then record exactly one player impact event (§7.3). Continue until a side has at least 13 rounds and a two-round lead. At 12–12 play overtime until a two-round lead; 13–12 is never final. A BO3 ends at two map wins and the Grand Final BO5 ends at three. Do not simulate extra maps. Winning a series is determined solely by these played map outcomes. A lower-power team can win at every legal base-power gap. Form affects actual outcome; commentary and MVP never retroactively change a score.

### 7.3 Round impact ledger (all stages, both teams)

After each round outcome, select one contributor from the winning side in canonical slot order via seeded weighted sampling. Each player's weight is `exp((overall_rating + form - 82) / 12)`. Sample from normalized weights; all five slots have positive weights, so weaker players can outperform stars and no role gets an automatic point bonus. Then sample one independent event tier using the next RNG value:

| Tier | Probability | Impact points |
|---|---:|---:|
| routine | 70% | 1 |
| impact | 25% | 2 |
| decisive | 5% | 3 |

A single contributor is an abstraction of a team round win, not a complete combat simulation. Record the actor's historical card ID, assigned slot (not primary role), winning side, tier, points, one-based round number, and resulting `[userRounds, opponentRounds]`. Each map stores both five-element form arrays, round probability, ordered events, map winner and final score. Each series stores stage, score, winner and ordered played maps. Higher-rated players and good form improve contributor odds without guaranteeing MVP. All events, including the routine events and those from groups/QF, contribute to the ledger even if not shown. Count user round wins in lost maps/series as well as won ones. No points to an opponent in the user's ledger. No event is generated for an unplayed round. Event tier/credit is selected after the result, so it represents contribution to that result, not a second outcome modifier.

### 7.4 Match commentary — semifinal and Grand Final only

Groups and QF show only stage, rosters, series/map scores and result; do not display named commentary, highlight feeds, MVP badges or impact totals. Still simulate and save all events. SF and final show up to three highlights per played map, selected from non-routine events: sort by descending points then ascending round, take first three, then present in chronological round order. If no eligible events exist, show no highlights; never invent filler. Include round, side/actor handle and historical year, and score at that moment. Show either team's events, including a lost series. Show no text for future rounds/maps. Render in original language from saved structured events, using assigned-role and tier templates; no random UI-generated text or copied LoLdle lines. Example categories:

| Assigned role | Impact | Decisive |
|---|---|---|
| Duelist | Creates an opening for the team | Breaks through in a decisive round |
| Initiator | Sets up teammates with utility | Creates a decisive opening with utility |
| Controller | Controls sightlines to enable the team | Denies space in a decisive round |
| Sentinel | Holds ground and shuts down pressure | Anchors the team through a decisive round |
| Flex | Adapts to the play and makes an impact | Steps up when the team needs it most |

These are explicitly fictional impact events; no numeric kills, aces, 1vX clutches or economy claims unless a future event model explicitly simulates them. Template render uses actual actor/side/score from event. No external AI/API. Reveal selected highlights as animation reaches their stored rounds; Skip reveals the already-recorded played maps and eligible highlights without re-simulation. Reduced motion shows a static chronological recap. No named highlights on draft/review or early-round results.

### 7.5 Tournament MVP — champion only

Award exactly one tournament MVP, selected only after the user wins the entire run (validated terminal champion state and final won 3 maps). Never award or display MVP for active, eliminated, semifinal-losing or runner-up runs. No opponent MVP, map MVP or provisional MVP label. Keep internal ledger across all stages. MVP is not the highest historical rating or a random postgame pick.

For every recorded user-winning round, add `event.points * stageWeight` integer units to the credited user's card ID. Stage weights are group=4, QF=4, SF=5, final=6 (equivalent to 1.0, 1.0, 1.25, 1.5). The final receives a modest additional weight; every played round still counts. At championship completion rank only the five locked user cards by descending total units, then final units, then semifinal units, then credited user-round count, then ascending card ID using code-unit lexicographic order. The first card is the only MVP. Display impact points = units/4 (exact quarter points if shown); retain integer units internally. No power tie-break. Recompute ledger as a pure reduction over frozen completed series; do not award twice if animations are skipped/replayed. Save the terminal MVP card ID and verify it against the ledger on restore. The UI reveals the MVP only after championship result reveal. Champion result and share text include handle/year, MVP badge and optionally impact points; losing result and share text omit the entire MVP field. MVP selection does not affect power, opponent bands, outcomes or future runs.

### 7.6 Determinism, balance and implementation evidence

Use one documented seeded PRNG (e.g. Mulberry32) with stable order; seed from `crypto.getRandomValues`, save generator state, never use `Math.random` in the engine. For each map consume ten form samples in canonical order, then per round consume one outcome sample, one contributor sample and one tier sample. Rendering and ledger derivation consume zero random values. Freeze opponent, every map's forms/outcomes/events, eligible highlight projection (or derive it purely) and the series result before animation. Validate chronological scores, event actor/slot/side ownership, exactly one event per round, points/tier agreement, ten finite bounded form samples, probability consistency, legal map/series completion, stage order and terminal MVP on restore. Version engine and saves; reject incompatible old simulations rather than reconstructing fictional events.

Initial tuning values: form amplitude 8, logistic scale 32, contributor scale 12, tier weights and stage weights above. Keep fixed stage bands and no adaptive difficulty. All constants are the baseline; changes require owner approval. Run at least 10,000 seeded full tournaments per representative power scenario (82/86/88/90/92/95), with generated opponents from the prepared game dataset. Also test fixed 90-power BO5 matchups 75/80/85/88/90/92/95, symmetry, increasing win probability and rare but nonzero upset wins at large gaps. Report map/series and title rates separately; title target for strong 88–90 drafts remains roughly 20–35% for initial review, not a guarantee. Check impact distribution across slots, lower-power MVP cases, and no MVP on losses. Do not silently tune constants.

## 8. UI / UX

Original esports-inspired visual style: charcoal background, off-white typography, coral accent, angular cards, small original role symbols. Mobile-first; keyboard-accessible buttons, focus states, non-color role labels, live announcements of series results, and reduced-motion support.

| Screen | Required elements |
|---|---|
| Home | Project name, one-line premise, Play, How to play, Credits |
| Draft | Pick number, up to 3 team cards with full roster previews and greyed unavailable names, rerolls left, five labeled locked/empty slots; picker shows only legal players and slot choices |
| Review | Five locked slots with year/team/historical role/Flex badge/OVR, power, Start Champions |
| Tournament | Stage ladder, generated opponent label and five role/handle/year/team/Power rows, both team powers, stage band, BO format, series score, map scores, SF/final-only chronological player highlights, Advance/Simulate, Skip animation |
| Result | Champion or elimination stage, complete roster, match history, rerolls used, champion-only tournament MVP card/badge, Copy result, Play again |

Suggested layout at desktop: three team cards in a row; five-slot roster strip below; stage ladder beside match score on tournament screen. Mobile: stacked cards and compact roster strip. No horizontal page scrolling. Text can explain the rating after the draft. Avoid showing large tables during selection. All navigation is local; a full reload resumes an existing game or returns to home if save is invalid.

Example share text (illustrative, not real results):

```
🏆 Champs Mayhem — CHAMPIONS
Roster: Player A '22 / Player B '23 / Player C '24 / Player D '25 / Player E '26
Groups 2–1 | QF 2–0 | SF 2–1 | Final 3–2
Rerolls used: 2/3
MVP: Player C '24
```

Omit the MVP line completely for losses. Copy via browser Clipboard API with a selectable-text fallback. No public URLs or image generation required for MVP.

## 9. Technical design

### Stack — locked implementation choices

| Layer | Required choice |
|---|---|
| Runtime/toolchain | Node.js 24 LTS major; npm; commit `package-lock.json`; use `npm ci` in CI |
| Frontend | React + Vite + TypeScript (strict) |
| Styling | Tailwind CSS, original responsive components; no additional UI kit |
| State | React `useReducer`, pure TypeScript engine; no external state store |
| Persistence | LocalStorage, versioned and validated |
| Data | Static JSON, no runtime database/API |
| Testing | Vitest + Playwright (Chromium desktop and mobile viewport) |
| Quality | ESLint, TypeScript typecheck, production build |
| Hosting | Vercel static deployment (`npm run build`, output `dist`); no server functions |

Resolve compatible stable package versions at implementation time and lock them. Do not upgrade or introduce dependencies without a concrete need. No Next.js, Express, Supabase, Zustand, accounts, server, live esports API, WebSockets, or paid services. Single-page application; no router dependency required. Use native CSS/React for simple animations. The game must operate without network calls after its static assets and dataset load.

Use a single app route and render the current screen from run state. Load the static game dataset once and retain it in memory. Include an accessible credits page and display dataset release information. Keep engine logic separate from presentation.

### Run state and transitions

```
HOME -> DRAFT -> REVIEW -> GROUP -> QF -> SF -> FINAL -> RESULTS
                  GROUP/QF/SF/FINAL -> RESULTS (elimination)
```

Persist one versioned object containing seed/RNG state, engine/data versions, current screen and stage, slot-to-card-ID roster (including empty slots), up to three offered team IDs, rerolls remaining, group record, series ordinal, used opponent stable-ID signatures and completed or pending series with generated opponent ID, five assigned card IDs, power and stage band. Include `currentSeries` and animation status (animation status may reset on refresh). Validate IDs, assigned slot eligibility, distinct stable IDs, completion feasibility, legal offers and dataset/engine version on load. Revalidate frozen opponent composition, user exclusions, signatures, power and band without redrafting; reject invalid saves. Persist every played map form, probability, score and round event in each frozen series; persist champion-only MVP card ID and validate against ledger. Validate round/event consistency, role and side attribution, match chronology, terminal state and MVP per §7.6. Reject incompatible dataset and engine versions; offer a confirmed restart. If a save is incompatible, explain why and start a new run only on confirmation. Write state once per committed action; use a pure reducer to avoid duplicate picks/simulations from double clicks. Keep logic independent of UI; do not recompute results during render.

## 10. Acceptance criteria

| ID | Requirement / test |
|---|---|
| D1 | Start creates up to 3 distinct legal offers and 3 rerolls; each offered team has at least one completion-preserving pick. |
| D2 | Confirming locks exactly one empty slot; a stable player ID cannot be picked twice across versions. |
| D3 | Reroll changes offers when alternatives exist, costs exactly 1, preserves locked slots, cannot go below zero; no-op reroll is disabled. |
| D4 | All five required slots filled transitions to review; no edits; incomplete or invalid roster cannot start tournament. |
| D5 | Once Duelist is locked, non-Flex Duelists are grey in team previews and absent in the player picker. The same rule applies to every core slot. |
| D6 | Flex-qualified Duelist can fill open Flex after Duelist is locked; cannot fill it when Flex is locked. A Flex-qualified card with both slots legal defaults to the primary role and allows a Flex override before locking. |
| D7 | The last usable Flex candidate cannot be consumed by a core pick that makes completion impossible. Matching deduplicates stable IDs across years. |
| D8 | All unavailable names remain visible, greyed and labeled in team cards; none appear in the player picker; keyboard navigation skips unavailable rows. |
| R1 | Flex eligibility uses >=20% on two roles and >=80% known usage; multiple agents within one role do not qualify. OVR is unchanged between eligible slots. |
| R3 | Player power uses `overall_rating` from the prepared dataset; `stats.rating` is separate. Power calculation and display use a shared implementation. |
| R2 | Complete roster has exactly one card per slot; same five OVRs produce identical power for user and opponent. |
| T1 | Group paths WW, WLW, LWW qualify; LL, WLL, LWL eliminate. |
| T2 | Quarter/semifinal loss terminates. Final requires 3 map wins. No post-terminal matches. |
| T3 | Maps finish at legal 13+ scores with 2-round lead. BO3/BO5 stop at 2/3 map wins. |
| T4 | Every opponent is a freshly drafted five-slot fantasy team in the inclusive stage band, not a historical team version. No repeated stable identity within a team, no user's identity, no repeated five-ID signature in a run. |
| T7 | Final power is 88.0–90.0 inclusive; no opponent above 90.0 even if stronger players/rosters exist. Verify a legal stronger-than-90.0 witness in the full data pool. |
| T8 | Bounded randomized generation and search never return an out-of-band roster; exact endpoints pass, impossible pools produce typed errors, no silent widening or historical fallback. |
| T9 | Each new series generates one opponent before animation; saves preserve roster, signature, power and result. Duplicate clicks/refresh/Skip do not redraft. |
| T5 | Equal dataset/engine version, seed and draft actions yield identical outcomes. Reload during animation preserves outcome. |
| T6 | Equal power yields approximately 50% map wins over many simulations; greater power improves win probability. |
| T10 | Per-map form is independently sampled for ten players in canonical order and stays fixed for the map; form affects actual probability, not historical ratings or base band; no clamp or second upset roll. |
| T11 | Fixed-power probability declines continuously with larger deficit; equal powers are symmetric; seeded series tests show rare nonzero upsets at large gaps and report full-run balance separately. |
| P1 | Exactly one event per played round; credited actor belongs to the winning side and assigned slot; event score/tier/points match ledger; all five have positive contributor odds. |
| P2 | Groups/QF never show named commentary. SF/final show at most three stored non-routine events per map, selected by points then round and rendered chronologically for either team; never show unplayed events. |
| P3 | Every played stage contributes user impact units, including round wins in lost maps. Stage weights 4/4/5/6 and deterministic tie-breaks match §7.5. A lower-power player can win MVP. |
| P4 | Only validated champion gets exactly one tournament MVP; active/eliminated/runner-up have none in state, UI or share text. No series/map awards. |
| P5 | Seed replay, refresh, skip and reduced motion preserve events, scores, ledger, MVP and RNG state; no double credit or future reveal. Malformed event saves and inconsistent MVP are rejected. |
| U1 | Game works without login, external API or backend. Layout usable at 360px width and keyboard-only. |
| U2 | Reduced-motion and skip animation work. Copy result includes exact series scores. Restart resets all run state. |
| Q1 | Runtime dataset passes the validation rules in section 4.3. |
| Q2 | Prepared data supports all five roster slots and required opponent bands; invalid datasets produce clear errors. |

## 11. Implementation order

1. Implement the typed game dataset loader and runtime validation.
2. Implement deterministic locked-role drafting and team power with unit tests.
3. Implement random opponent generation, tournament progression, map/series simulation, player form, impact events, commentary and MVP.
4. Build the responsive game screens and local save/restore.
5. Run end-to-end tests, accessibility checks and balance simulations with the prepared dataset.

### Deferred features

Daily seed, full lower bracket, manual map vetoes, player comparison, accounts and leaderboards. Result images and debug-only rating visibility are covered by the authorized pre-release extension below. Do not add these before a playable MVP.

## 12. Pre-release experience extension — 2026-12-23

The owner's pre-release feature brief authorizes this extension and supersedes the older deferred image-sharing scope and default rating visibility. It does **not** change the existing outcome-first v1.7 simulation, calibrated win probabilities, frozen broadcast, drafting, exact power calculations or champion MVP rules. Keep all ratings and powers hidden except through the existing debug context. No authentication, service, database or deployment is added.

### Presentation and settings

- Settings schema 2 (`cm:settings`) stores Normal / Fast / Very Fast / Instant, sound enablement, volume and tutorial dismissal. Schema 1 preferences upgrade with safe defaults. Existing run-save schema and v1.6 migration remain unchanged.
- Normal retains 150 ms group/QF and 600 ms SF/final round reveals. Fast halves and Very Fast quarters these timings. Instant reveals the existing series. Recap/preview transitions retain their existing behavior; only a run explicitly started with Auto play starts subsequent series automatically.
- One centralized audio manager synthesizes original quiet oscillator cues for picks, rerolls, draft completion, match start, maps, series, championship, MVP and achievements. Default sound is off. Audio initializes on interaction, deduplicates event keys, limits overlapping voices and stops on navigation/restart. No round/commentary sounds, copyrighted recordings or external audio requests.
- New users receive an optional four-step contextual draft tutorial: roster, five roles, shared rerolls and tournament ladder. Next/Back/Skip never mutate the draft. Dismissal/completion persists; How to Play and Settings can replay it. Existing saved users skip automatic onboarding.

### Completed runs, achievements and Hall of Fame

- Independent progression schema 2 (`cm:progress`) archives full terminal runs with canonical deterministic IDs, completion/recording timestamps and estimated-date flags. Native gzip reduces LocalStorage use without losing frozen scores, actors or commentary. Plain schema 1/2 JSON archives remain importable/exportable. The active game continues using its existing engine save key.
- Completed runs are processed once. Imported runs are validated against the existing engine/dataset save validator before a whole import is merged. Duplicate imports/refreshes do not count again. Deletion rebuilds collection and achievement credit from retained history; deleting the displayed completed run also retires its active-save copy so refresh cannot resurrect it. Storage failures preserve the previous stored archive and show an error.
- Backfill the recoverable completed active save and imported completed history. Older versions did not retain an archive of previous tournaments, so unavailable runs cannot be reconstructed. Unknown historical dates display as **Recorded**, never invented completion dates.
- Eighteen achievements cover Tournament, Drafting, Player Collection and Special Challenges. Definitions (ID/name/description/icon/category/condition/target) are separate from evaluation. Unlock timestamps and associated run IDs derive from the archived completion entries. Group newly earned awards in one non-blocking notification and show awards earned in that run on results. Never award victory achievements for losses.
- Regional Pride and Global All-Stars are omitted: prepared cards/teams have no VCT region metadata. No region is inferred. The current audit finds 483 obtainable cards and legal, winnable roster witnesses for 2021-only, five-year, five-organization and organization-loyalty challenges. Talent Scout counts unique cards in **completed** runs; Champion Collector counts unique winning cards. Streaks use chronological completed runs, including losses.
- Collection milestones are cumulative by historical card ID: discovery, championship and champion MVP. Editions of one stable identity are separate collectibles. Opponents and abandoned/active drafts earn no credit. Hall of Fame reuses the existing cards with muted undiscovered portraits and subtle champion/MVP indicators. It provides year, organization, role, status and name filters; name/year/drafts/wins/MVP sorts; batched lazy-loaded cards; details and links to retained completed runs. Region filtering is absent until prepared metadata exists.

### Sharing and feedback

- Completed live/archived runs provide Download Image, Copy Result and native Share when supported. The dedicated 1200×675 canvas renderer loads fonts and local portraits/logos, uses existing portrait camera geometry, preserves transparency and falls back to existing silhouettes. Branding, outcome/elimination stage, five roles/handles/teams/years, champion-only MVP, frozen journey scores and the website URL appear. Powers, debug data, commentary and controls never appear.
- Text uses one line per role with historical team/year, champion-only MVP, group W/L, completed playoff series scores and URL. Clipboard failure exposes selected text; unsupported/rejected file sharing downloads the PNG; cancellation never claims success. `VITE_SITE_URL` can set the public URL, otherwise the current origin is used.
- Feedback offers all six requested categories, description, optional contact and historical-card selection. Diagnostics are opt-in, previewed and limited to app/dataset version, browser user agent, screen/viewport size, game screen, selected card and relevant run/seed. No fingerprint, automatic personal information or LocalStorage dump is collected. `VITE_FEEDBACK_URL` accepts a configured HTTPS form or GitHub Issues URL; GitHub opens a prefilled issue for review. Without configuration only Copy Feedback Report appears. No frontend secrets.

### Release layout and QA

Compact touch navigation includes achievements, collection, history, help, settings and feedback. Drafting has a sticky roster summary and accessible lock/reroll controls. Mobile matches put score/map ahead of collapsible rosters and retain visible speed/skip controls. Mobile previews put Play first. Results retain nested journey/map disclosures. Native dialogs, keyboard focus, Escape, safe areas and reduced motion remain supported. Cards reserve geometry during lazy loading.

Validate 320/375/390/430/768/1024/1440 widths and landscape, Chromium desktop/touch, Firefox and WebKit. Run unit, typecheck, lint, production build, prepared-data/achievement/progression audits, existing full tournament regression and large-sample balance/commentary audits. Preserve measured balance; do not retune constants. Evidence and remaining limitations live in `docs/qa/pre-release.md`.

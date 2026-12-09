# Champs Mayhem — Performance-Driven Commentary

Update the commentary selection system so that the displayed individual performances are consistent with the tournament MVP calculation.

The user should be able to identify likely MVP candidates by following the match commentary throughout the tournament.

## Shared performance data

- Generate individual player contributions before selecting commentary.
- Preserve uniform contributor selection, giving every player an equal 20% opportunity to contribute.
- Player power, historical rating and assigned role must not influence contribution probability or MVP scoring.
- Use the same simulated contribution data for both MVP calculation and positive individual commentary.

## Contribution severity

Preserve the existing impact point system:

- Normal: +1 point, 70%.
- Impactful: +2 points, 25%.
- Decisive: +3 points, 5%.

Categorize existing positive individual commentary templates by contribution severity.

Normal contributions should describe opening kills, trades, supporting utility and other ordinary successful plays.

Impactful contributions should describe multikills, crucial utility, successful site holds and difficult individual plays.

Decisive contributions should describe exceptional clutches, aces, round-saving plays and other major highlights.

Never use decisive commentary for a normal contribution. Only use specific tactical details when supported by the simulated event data.

## Commentary event selection

Prioritize individual performances with higher impact scores when selecting positive commentary events.

Use configurable selection weights:

- Normal contribution: 1.
- Impactful contribution: 3.
- Decisive contribution: 6.

Use weighted sampling without replacement from eligible simulated rounds.

Positive individual commentary must reference the actual credited contributor of the selected round.

Do not independently select a random player after selecting a positive commentary event.

Do not artificially favor the eventual tournament MVP or retroactively rewrite commentary to justify the final MVP result.

Players who consistently produce impactful and decisive contributions should naturally appear more often in positive commentary.

## Commentary distribution

Preserve exactly five commentary messages per map during the Semifinals and Grand Final.

Preserve the existing positive-to-negative commentary distribution based on the final map score.

Target the following individual-to-team commentary ratios:

- Positive commentary: 80% individual, 20% team.
- Negative commentary: 40% individual, 60% team.

Treat these as long-run targets rather than mandatory per-map quotas.

Spread commentary across the map while prioritizing meaningful individual performances.

Preserve distinct commentary rounds and chronological ordering.

## Negative commentary

Negative commentary should describe individual or team mistakes.

Do not deduct MVP points because a player appears in negative commentary.

Do not intentionally assign negative commentary to lower-performing or lower-rated players to manufacture a particular MVP narrative.

## MVP calculation

Preserve the existing performance-based MVP calculation and tournament stage multipliers.

Commentary must never award, deduct or modify MVP points.

Commentary frequency, template wording and event selection must not influence the final MVP result.

Award tournament MVP only when the user wins Champions.

Preserve the existing inline MVP highlight within the final roster.

## Implementation constraints

- Preserve the existing outcome-first simulation.
- Preserve series win probabilities and scoreline distributions.
- Preserve player and team power calculations.
- Preserve map selection and tournament progression.
- Preserve commentary count, animation timing and UI layout.
- Use independent seeded random streams for player contributions and commentary selection.
- Persist the selected commentary events.
- Do not regenerate commentary when viewing the Tournament Journey.

## Acceptance criteria

- Every player retains an equal opportunity to become MVP regardless of power.
- Players with stronger simulated performances appear more frequently in positive individual commentary on average.
- Commentary severity matches actual contribution severity.
- Individual positive commentary always references the credited contributor.
- Decisive contribution events receive higher commentary selection priority.
- Changing commentary templates or selection weights does not change MVP results.
- Every eligible map still contains exactly five commentary messages.
- The final MVP feels consistent with the performances witnessed during the tournament.
- No forced or retroactively manufactured MVP narrative is introduced.

Run automated tests to verify contribution fairness, commentary severity consistency, deterministic replay and MVP independence. Across a large sample of tournaments, verify that positive individual commentary frequency is positively correlated with accumulated player impact scores.